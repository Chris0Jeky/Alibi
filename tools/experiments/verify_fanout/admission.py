"""Replay normalized LOCAL receipts for a hypothetical single DAG; never issue a CI verdict."""
import argparse
import json
from pathlib import Path

from shadow import Identity, Observation, inventory, model, route


def decode_observation(raw):
    if raw is None:
        return None
    return Observation(identity=Identity(**raw["identity"]), family=raw["family"], step=raw["step"],
                       outcome=raw["outcome"], output_hash=raw["output_hash"], checks=raw["checks"])


def compare(records):
    if records["event"] != "pull_request":
        raise ValueError("only pull_request path fixtures are modeled")
    if records["run_outcome"] != "success":
        raise ValueError("candidate run did not finish successfully")
    selected = route(records["paths"], inventory(), complete=records["complete"])
    controls = {}
    for record in records["legacy_controls"]:
        key = (record["family"], record["step"])
        if key in controls or record["outcome"] != "success":
            raise ValueError("duplicate or unsuccessful legacy control")
        # Independent runs naturally have different run IDs; must still describe the same source and payload.
        for field in ("repository","pr_base","head","tree","payload"):
            if record["identity"][field] != records["expected"][field]:
                raise ValueError("legacy control has different source or content")
        Identity(**record["identity"]).validate()
        if type(record["checks"]) is not int or record["checks"] < 1:
            raise ValueError("invalid legacy control count")
        controls[key] = (record["checks"], record["output_hash"])
    return model(selected,Identity(**records["expected"]), decode_observation(records["prep"]),
                 [decode_observation(o) for o in records["specialists"]], legacy=controls)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receipts_json",type=Path)
    args = parser.parse_args()
    try:
        result = compare(json.loads(args.receipts_json.read_text()))
    except (KeyError, TypeError, ValueError) as error:
        parser.exit(1, f"shadow comparison refused: {error}\n")
    print(json.dumps({"result":"offline comparison only", **result},indent=2))
