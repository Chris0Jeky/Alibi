"""Offline experiment for #1021. Never sets a check, contacts GitHub or trusts remote artifacts."""
import argparse
import hashlib
import json
import re
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
PINS = {
    "afterlight-controls": "1cbfb09b0859781f0990354e2f48ba6a969de048e6b7b12d7dee217f72984ea5",
    "club-level-import": "efc1eebba49a83d3c3f2da6660013622c8892c8f4e48a91c2128837d20952479",
    "escape-rehearsal": "2c013dcad184a0a79f9a4612e1b3043a4d3ea04535eb9adf46cf3cb91af3d2d4",
    "interlock-controls": "c1d15086d5ffa957d11d6cba20db1425ea6bdbc5fcf6fc5b1f20a7d117234581",
    "lattice-controls": "fcf3f3e2788c44ca8868a051733cd825d9039cee7dcefaab21172f7d9dcdb711",
    "practice-deferred": "cc603325389f6a886b87e9d18bc94d2e07ff23892a2062c8133ed9ac2f5cf6d8",
    "reducer-guards": "8bfb03dedd572b2c4075e8ebfac109ea42e98b0662f8d6e98ec8313e9e3ae1b6",
}
# These buckets capture independent job evidence, not just counts of browser scripts.
EVIDENCE = {
    "afterlight-controls": ("source-steps", "browser_afterlight_studies.py", "job-complete"),
    "club-level-import": ("source-steps", "browser_club_level_import.py", "browser_backup_worker.py", "job-complete"),
    "interlock-controls": ("source-steps", "selection-unittests", "build-web", "browser_interlock_studies.py", "job-complete"),
    "lattice-controls": ("source-steps", "browser_lattice_studies.py", "job-complete"),
}
PR1001 = ["docs/state/2026-12-22-table-live-and-rating-row.md", "src/table.css",
          "tests/browser_table.py", "tests/budget.test.cjs"]


def sha(data):
    return hashlib.sha256(data).hexdigest()


def inventory(root=ROOT):
    """Read current tracked workflow shapes; refuse drift rather than extrapolate YAML semantics."""
    candidates = [p for p in (root / ".github/workflows").iterdir()
                  if p.suffix in (".yml", ".yaml") and b"npm run verify" in p.read_bytes()]
    files = {p.stem: p for p in candidates}
    if set(files) != set(PINS) or len(files) != len(candidates):
        raise ValueError("verify workflow inventory changed; audit paths and event semantics first")
    result = {}
    for name, file in sorted(files.items()):
        data = file.read_bytes()
        if sha(data.replace(b"\r\n", b"\n")) != PINS[name]:
            raise ValueError(f"{name}: workflow changed; re-audit inputs, checkouts and commands")
        block = data.decode().replace("\r\n", "\n").split("  pull_request:\n    paths:\n", 1)[1]
        patterns = re.match(r"(?:      - '[^'\n]+'\n)+", block)[0].splitlines()
        result[name] = [line.strip()[3:-1] for line in patterns]
    return result


def matches(pattern, path):
    # Audited current syntax only. * cannot cross '/', trailing /** can.
    if not re.fullmatch(r"[a-zA-Z0-9_./*\-]+", pattern) or ("**" in pattern and not
            (pattern.endswith("/**") and "**" not in pattern[:-3])):
        raise ValueError(f"unmodeled path syntax: {pattern}")
    body = pattern.removesuffix("/**")
    rx = re.escape(body).replace(r"\*", "[^/]*")
    return re.fullmatch(rx + ("/.*" if pattern.endswith("/**") else ""), path) is not None


def route(paths, rules, *, complete):
    # GitHub's native path filtering has separate limits; never infer authoritative skips here.
    if complete is not True or not paths or len(paths) > 300:
        raise ValueError("need a complete 1..300-path PR fixture (old and new names on rename)")
    for p in paths:
        if not isinstance(p, str) or not p or "\\" in p or any(ord(c) < 32 for c in p) or any(
                x in ("", ".", "..") for x in p.split("/")):
            raise ValueError("need repository-relative paths")
    return sorted(k for k, patterns in rules.items() if any(matches(g,p) for g in patterns for p in paths))


@dataclass(frozen=True)
class Identity:
    repository: str
    pr_base: str
    head: str
    tree: str
    run_id: int
    attempt: int
    payload: str

    def validate(self):
        if (self.repository != "Chris0Jeky/Alibi" or
                not all(isinstance(x, str) and re.fullmatch("[0-9a-f]{40}", x)
                        for x in (self.pr_base, self.head, self.tree)) or
                not all(type(x) is int and x >= 1 for x in (self.run_id, self.attempt)) or
                not isinstance(self.payload, str) or not re.fullmatch("[0-9a-f]{64}", self.payload)):
            raise ValueError("incomplete exact-head/run/attempt/payload identity")


@dataclass(frozen=True)
class Observation:
    # Offline model input: NOT a signature, authentication scheme or admission credential.
    identity: Identity
    family: str
    step: str
    outcome: str
    output_hash: str
    checks: int


def model(selected, expected, prep, specialists, *, legacy):
    """Simulate a single DAG. No swapping receipts across families, heads, runs, attempts or payloads."""
    expected.validate()
    if len(set(selected)) != len(selected) or not set(selected) <= set(PINS):
        raise ValueError("unexpected/duplicate family")
    keep = sorted(set(selected) - set(EVIDENCE))
    cohort = sorted(set(selected) & set(EVIDENCE))
    if not cohort:
        if prep is not None or specialists or legacy:
            raise ValueError("unsolicited proof")
        return {"shadow": [], "existing_only": keep, "required_checks_changed": False}
    def check(obs):
        if not isinstance(obs, Observation) or obs.identity != expected or obs.outcome != "success" or not (
                isinstance(obs.output_hash,str) and re.fullmatch("[0-9a-f]{64}", obs.output_hash)):
            raise ValueError("absent/unsuccessful/mismatched observation")
    check(prep)
    if (prep.family, prep.step) != ("shared", "npm run verify"):
        raise ValueError("missing complete preparation")
    need = {(f, s) for f in cohort for s in EVIDENCE[f]}
    got = []
    for obs in specialists:
        check(obs)
        got.append((obs.family, obs.step))
    if set(got) != need or len(got) != len(need):
        raise ValueError("missing, extra or duplicate independent family evidence")
    # Each existing-family control is separate: compare normalized outputs *and* case counts.
    # Human-reviewed normalization must exclude clocks only, never failures or content.
    keys = need | {(f, "npm run verify") for f in cohort}
    if set(legacy) != keys:
        raise ValueError("incomplete existing-job control inventory")
    checks = [((f, "npm run verify"), prep) for f in cohort]
    checks.extend(((o.family, o.step), o) for o in specialists)
    for key, obs in checks:
        if type(obs.checks) is not int or obs.checks < 1 or legacy[key] != (obs.checks, obs.output_hash):
            raise ValueError("case count or output differs from existing-job control")
    return {"shadow": cohort, "existing_only": keep, "required_checks_changed": False}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("paths", nargs="*", help="complete changed-path fixture, both names on rename")
    cli.add_argument("--pr1001", action="store_true", help="use four observed PR #1001 paths")
    args = cli.parse_args()
    if args.pr1001 and args.paths:
        cli.error("choose either --pr1001 or explicit paths")
    chosen = route(PR1001 if args.pr1001 else args.paths, inventory(), complete=True)
    print(json.dumps({"event": "pull_request", "scope": "offline replay, not a check",
                      "matched": chosen, "shared_candidates": sorted(set(chosen) & EVIDENCE.keys()),
                      "unchanged_specialists": sorted(set(chosen) - EVIDENCE.keys())}, indent=2))


if __name__ == "__main__":
    main()
