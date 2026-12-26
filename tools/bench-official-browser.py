"""Time the two emitted official scripts in fresh, network-isolated Chromium frames.

Use the Node benchmark first: it additionally checks exact data and property-order parity.
Requires the same Python Playwright installation as the browser suites.
"""
import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright


def scripts(folder):
    result = []
    for name in ("content", "deferred"):
        files = list(folder.glob(f"official-{name}.*.js"))
        if len(files) != 1:
            raise ValueError(f"expected exactly one official {name} script in {folder}")
        result.append(files[0].read_text(encoding="utf-8"))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base_assets", type=Path)
    parser.add_argument("candidate_assets", type=Path)
    parser.add_argument("--chromium", help="optional path to an installed Chromium binary")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.chromium)
        try:
            page = browser.new_page()
            page.route("**/*", lambda route: route.abort())
            timings = page.evaluate(
                """
                (bundles) => {
                  const samples = [[], []];
                  for (let i = 0; i < 36; i++) {
                    for (const spec of i % 2 ? [1, 0] : [0, 1]) {
                      const frame = document.createElement('iframe');
                      document.body.append(frame);
                      try {
                        const w = frame.contentWindow,
                          d = frame.contentDocument;
                        const scripts = bundles[spec].map((src) => {
                          const s = d.createElement('script');
                          s.textContent = src;
                          return s;
                        });
                        const a = performance.now();
                        d.head.append(scripts[0]);
                        const m = performance.now();
                        d.head.append(scripts[1]);
                        const z = performance.now();
                        if (!w.ALIBI_DEFERRED.ready || !w.ALIBI_CATALOG.puzzles.length)
                          throw new Error('load failed');
                        if (i >= 6) samples[spec].push([m - a, z - m, z - a]);
                      } finally {
                        frame.remove();
                      }
                    }
                  }
                  return samples.map((s) =>
                    [0, 1, 2].map((i) => {
                      const a = s.map((v) => v[i]).sort((x, y) => x - y);
                      return ((a[14] + a[15]) / 2).toFixed(2);
                    }),
                  );
                };
                """,
                [scripts(args.base_assets), scripts(args.candidate_assets)],
            )
            print(json.dumps({
                "chromium": browser.version, "warmups": 6, "pairs": 30,
                "columns": ["initial", "deferred", "combined"],
                "beforeMedianMs": list(map(float, timings[0])),
                "afterMedianMs": list(map(float, timings[1])),
            }, indent=2))
        finally:
            browser.close()


if __name__ == "__main__":
    main()
