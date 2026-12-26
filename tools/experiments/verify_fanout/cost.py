"""Break-even worksheet; never equates modeled call counts or local timings with hosted outcomes."""
import argparse
import json
import math
from pathlib import Path

OBSERVED_SECONDS = (243.5, 266.7, 368.3, 353.1)


def estimate(receipt, bandwidth_mbps):
    if not math.isfinite(bandwidth_mbps) or bandwidth_mbps <= 0:
        raise ValueError("use a positive finite effective per-transfer throughput (decimal Mb/s)")
    pack = receipt["pack_digest_s"]
    restores = receipt["local_copy_restore_validate_s"]
    n = len(OBSERVED_SECONDS)
    if len(restores) != n or type(receipt["archive_bytes"]) is not int or receipt["archive_bytes"] <= 0 or not all(
            math.isfinite(x) and x >= 0 for x in [pack, *restores]):
        raise ValueError("need measured pack + four restore entries and positive archive size")
    aggregate_bytes = (n+1) * receipt["archive_bytes"]
    transfer = aggregate_bytes * 8 / (1e6 * bandwidth_mbps)
    total = sum(OBSERVED_SECONDS)
    # Not a confidence interval: a single future prepare is only *assumed* within the old observed range.
    room = [total - s - pack - sum(restores) for s in (max(OBSERVED_SECONDS), min(OBSERVED_SECONDS))]
    return {"aggregate_old_verify_segment_s": total, "local_pack_restore_s": pack+sum(restores),
            "historical_component_only_sensitivity_not_a_forecast": True,
            "assumed_future_single_verify_s": [min(OBSERVED_SECONDS),max(OBSERVED_SECONDS)],
            "aggregate_upload_plus_4_download_bytes": aggregate_bytes,
            "assumed_effective_Mbps": bandwidth_mbps, "modeled_transfer_runner_s": transfer,
            "runner_s_margin_before_unmeasured_setup_queue_and_contention": [x-transfer for x in room],
            "break_even_effective_Mbps_before_unmeasured_costs_conservative_single_verify":
                aggregate_bytes * 8 / (1e6 * room[0]) if room[0] > 0 else None}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("transport_json", type=Path)
    parser.add_argument("--mbps", required=True, type=float)
    args = parser.parse_args()
    print(json.dumps(estimate(json.loads(args.transport_json.read_text()), args.mbps),indent=2))
