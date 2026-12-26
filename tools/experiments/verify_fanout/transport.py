"""Measure local-only transfer of a real, clean Alibi build to four disposable exact-head checkouts.
Python 3.12+, Node, tar and git. No network, remote receipts or persistent mutations to the input."""
import argparse
import hashlib
import json
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

ARTIFACTS = ("dist", "dist-android", "build-info.json", "alibi-deluxe-play.html",
             "alibi-deluxe-cloudflare.zip")


def run(args, cwd):
    return subprocess.run(args, cwd=cwd, text=True, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, check=True).stdout.strip()


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def inventory(root):
    manifest = {}
    for name in ARTIFACTS:
        top = root / name
        if not top.exists():
            raise ValueError(f"missing {name}")
        for p in [top] + (sorted(top.rglob("*")) if top.is_dir() else []):
            if p.is_symlink() or not (p.is_dir() or p.is_file()):
                raise ValueError("expected a regular local artifact")
            if p.is_file():
                manifest[p.relative_to(root).as_posix()] = (p.stat().st_size, digest(p))
    return manifest


def bench(root):
    head = run(["git", "rev-parse", "HEAD"],root)
    tree = run(["git", "rev-parse", "HEAD^{tree}"],root)
    run(["node","tools/check-test-build.cjs"],root)
    manifest = inventory(root)
    with tempfile.TemporaryDirectory(prefix="alibi-fanout-") as tmp:
        tmp = Path(tmp)
        archive = tmp / "cabinet.tar.gz"
        start = time.perf_counter()
        run(["tar","-czf",str(archive),*ARTIFACTS],root)
        fingerprint = digest(archive)
        pack = time.perf_counter() - start
        restores = []
        for i in range(4):
            # Checkout time is deliberately excluded: both architectures check out source for every family.
            with tempfile.TemporaryDirectory(dir=tmp) as directory:
                d = Path(directory)
                run(["git","clone","--local","--no-checkout","--shared",str(root),"work"],d)
                checkout = d / "work"
                run(["git","-c","advice.detachedHead=false","checkout","--detach",head],checkout)
                copy = d / "input.tar.gz"
                start = time.perf_counter()
                shutil.copyfile(archive, copy)
                if digest(copy) != fingerprint:
                    raise ValueError("copied archive differs")
                # Only an archive we just created from explicitly checked local regular files. Not a remote intake.
                run(["tar","--no-same-owner","--no-same-permissions","-xzf",str(copy)],checkout)
                run(["node","tools/check-test-build.cjs"],checkout)
                if inventory(checkout) != manifest:
                    raise ValueError("restored bytes differ")
                restores.append(time.perf_counter() - start)
        return {"source": head, "tree": tree, "files": len(manifest),
                "raw_bytes":sum(s for s,_ in manifest.values()),"archive_bytes":archive.stat().st_size,
                "archive_sha256":fingerprint,
                "manifest_sha256":hashlib.sha256(json.dumps(manifest,sort_keys=True).encode()).hexdigest(),
                "pack_digest_s":pack,"local_copy_restore_validate_s":restores,
                "runner_sum_local_s":pack+sum(restores),
                "ideal_parallel_local_path_s":pack+max(restores),
                "specialist_executions_measured":0, "hosted_transport_measured":False}


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("clean_built_checkout",type=Path)
    print(json.dumps(bench(parser.parse_args().clean_built_checkout.resolve()),indent=2))
