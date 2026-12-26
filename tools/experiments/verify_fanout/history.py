"""First-parent changed-path replay; a merge-parent diff is a proxy, not GitHub PR dispatch history."""
import argparse
import collections
import json
import re
import subprocess
from pathlib import Path

from shadow import ROOT, EVIDENCE, inventory, route


def git(repo, *args):
    return subprocess.check_output(["git", *args], cwd=repo)


def history(repo, revision, limit):
    if not re.fullmatch(r"[a-f0-9]{40}",revision) or not 1 <= limit <= 500:
        raise ValueError("use a commit SHA and window from 1..500")
    rules = inventory(repo)
    heads = git(repo,"rev-list","--first-parent",f"--max-count={limit+1}",revision).decode().splitlines()
    if len(heads) < limit+1:
        raise ValueError("not enough local first-parent history; no partial denominator")
    rows=[]
    for commit,parent in zip(heads,heads[1:]):
        # No rename folding: evaluate old and new path. -z retains spaces and unusual path bytes.
        raw=git(repo,"diff","--no-renames","--name-only","-z",parent,commit)
        paths=[s.decode() for s in raw.split(b"\0") if s]
        try:
            matches=route(paths,rules,complete=True)
        except ValueError as e:
            rows.append(dict(head=commit,paths=len(paths),unmodeled=str(e)))
        else:
            cohort=sorted(set(matches) & EVIDENCE.keys())
            rows.append(dict(head=commit,paths=len(paths),families=matches,cohort=cohort))
    modeled=[row["cohort"] for row in rows if "cohort" in row]
    return {"source":"first-parent deltas replayed against currently inventoried rules, not historical jobs",
            "head":revision,"deltas":len(rows),"modeled":len(modeled),
            "cohort_size_histogram":dict(sorted(collections.Counter(map(len,modeled)).items())),
            "modeled_verify_calls_before":sum(map(len,modeled)),
            "modeled_verify_calls_shared":sum(bool(x) for x in modeled),"rows":rows}


if __name__ == "__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("revision")
    cli.add_argument("--limit",type=int,default=32)
    cli.add_argument("--repo",type=Path,default=ROOT)
    arg=cli.parse_args()
    print(json.dumps(history(arg.repo,arg.revision,arg.limit),indent=2))
