import dataclasses
import shutil
import tempfile
import unittest
from pathlib import Path

from admission import compare
from cost import estimate
from shadow import (EVIDENCE, PINS, PR1001, ROOT, Identity, Observation, inventory, matches,
                    model, route, sha)


class Replay(unittest.TestCase):
    def setUp(self):
        self.rules = inventory()
        self.id = Identity("Chris0Jeky/Alibi", "1"*40, "2"*40, "3"*40, 19, 2, "4"*64)
        self.cohort = sorted(EVIDENCE)
        self.prep = self.obs("shared", "npm run verify")
        self.proofs = [self.obs(f, s) for f in self.cohort for s in EVIDENCE[f]]
        self.golden = {(o.family,o.step): (o.checks,o.output_hash) for o in self.proofs}
        self.golden.update({(f, "npm run verify"): (self.prep.checks,self.prep.output_hash) for f in self.cohort})

    def compare(self, selected, identity, prep, proofs):
        return model(selected, identity, prep, proofs, legacy=self.golden if selected else {})

    def obs(self, f, s):
        return Observation(self.id, f, s, "success", sha((f+s).encode()), 1)

    def test_historical_changed_paths(self):
        self.assertEqual(route(PR1001, self.rules, complete=True), self.cohort)

    def test_every_workflow_self_path(self):
        for f in PINS:
            self.assertEqual(route([f".github/workflows/{f}.yml"], self.rules, complete=True), [f])

    def test_specialist_filters_not_removed(self):
        result = route(["tests/scene-reducer-guards.test.cjs", "tests/browser_practice_deferred.py",
                        "content/escape-rooms/one.json"], self.rules, complete=True)
        self.assertEqual(set(result), set(PINS))
        result = self.compare(result, self.id, self.prep, self.proofs)
        self.assertEqual(result["existing_only"], ["escape-rehearsal", "practice-deferred", "reducer-guards"])
        self.assertFalse(result["required_checks_changed"])

    def test_docs_and_mobile_only(self):
        for path in ("README.md", "android/app/src/a.java", "test/fake.cjs"):
            self.assertEqual(route([path], self.rules, complete=True), [])
        self.assertEqual(self.compare([], self.id, None, [])["shadow"], [])

    def test_incomplete_scope(self):
        for paths, complete in (([], True), (["src/app.js"], False), (["src/x"]*301, True),
                                (["../tests/a"], True), (["src//x"], True), (["/src"], True)):
            with self.subTest(paths=paths[:2]), self.assertRaises(ValueError):
                route(paths, self.rules, complete=complete)

    def test_globs(self):
        self.assertTrue(matches("tools/**", "tools/a/b/c"))
        self.assertTrue(matches("package*.json", "package-lock.json"))
        self.assertFalse(matches("tests/*practice*.cjs", "tests/sub/practice.cjs"))
        self.assertFalse(matches("package*.json", "sub/package.json"))
        with self.assertRaises(ValueError):
            matches("!src/**", "src/a")

    def test_inventory_drift(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            shutil.copytree(ROOT/".github/workflows", root/".github/workflows")
            path = root/".github/workflows/interlock-controls.yml"
            path.write_bytes(path.read_bytes().replace(b"\n", b"\r\n"))
            self.assertEqual(inventory(root), self.rules)
            path.write_bytes(path.read_bytes() + b"# changed\n")
            with self.assertRaisesRegex(ValueError, "changed"):
                inventory(root)
            (root/".github/workflows/eighth.yml").write_text("run: npm run verify")
            with self.assertRaisesRegex(ValueError, "inventory"):
                inventory(root)

    def test_independent_family_witnesses(self):
        result = self.compare(self.cohort, self.id, self.prep, self.proofs[::-1])
        self.assertEqual(result["shadow"], self.cohort)
        # Every specialist witness is individually necessary, including the second importer browser.
        for i in range(len(self.proofs)):
            with self.subTest(missing=self.proofs[i].step), self.assertRaises(ValueError):
                self.compare(self.cohort, self.id, self.prep, self.proofs[:i]+self.proofs[i+1:])

    def test_wrong_identity(self):
        changes = dict(repository="else/Alibi", pr_base="a"*40, head="b"*40, tree="c"*40,
                       run_id=20, attempt=1, payload="5"*64)
        for k,v in changes.items():
            other = dataclasses.replace(self.id, **{k:v})
            with self.subTest(k=k):
                with self.assertRaises(ValueError):
                    self.compare(self.cohort, self.id, dataclasses.replace(self.prep, identity=other), self.proofs)
                with self.assertRaises(ValueError):
                    self.compare(self.cohort, self.id, self.prep, [dataclasses.replace(self.proofs[0], identity=other)]+self.proofs[1:])

    def test_failures_not_skipped(self):
        for outcome in ("failure","cancelled","skipped","timed_out","neutral","pending"):
            with self.subTest(outcome=outcome):
                with self.assertRaises(ValueError):
                    self.compare(self.cohort, self.id, dataclasses.replace(self.prep,outcome=outcome), self.proofs)
                with self.assertRaises(ValueError):
                    self.compare(self.cohort, self.id, self.prep, [dataclasses.replace(self.proofs[0],outcome=outcome)]+self.proofs[1:])

    def test_invalid_receipts(self):
        for prep, proofs in ((None,self.proofs),(self.prep,self.proofs+self.proofs[:1]),
                             (self.prep,[dataclasses.replace(self.proofs[0],output_hash="")] + self.proofs[1:]),
                             (dataclasses.replace(self.prep,step="npm run build:web"),self.proofs)):
            with self.assertRaises(ValueError):
                self.compare(self.cohort,self.id,prep,proofs)
        with self.assertRaises(ValueError):
            self.compare(self.cohort+["undefined"],self.id,self.prep,self.proofs)
        with self.assertRaises(ValueError):
            self.compare([], self.id, self.prep, [])

    def test_shape_and_counts_must_equal_existing_control(self):
        for change in (dict(checks=0), dict(checks=2), dict(output_hash="f"*64)):
            with self.assertRaisesRegex(ValueError,"control"):
                self.compare(self.cohort, self.id, self.prep, [dataclasses.replace(self.proofs[0],**change)]+self.proofs[1:])
        with self.assertRaisesRegex(ValueError,"control inventory"):
            model(self.cohort, self.id, self.prep, self.proofs, legacy={})

    def test_each_old_preparation_must_match_shared(self):
        for f in self.cohort:
            bad = dict(self.golden)
            bad[(f, "npm run verify")] = (self.prep.checks, "a"*64)
            with self.subTest(f=f), self.assertRaisesRegex(ValueError, "control"):
                model(self.cohort,self.id,self.prep,self.proofs,legacy=bad)

    def test_cost_model_counts_upload_and_four_downloads(self):
        receipt = dict(archive_bytes=1_000_000,pack_digest_s=2,local_copy_restore_validate_s=[1]*4)
        result = estimate(receipt, 1)
        self.assertEqual(result["modeled_transfer_runner_s"], 40)
        self.assertEqual(result["local_pack_restore_s"], 6)
        for mbps in (0, -1, float("nan"), float("inf")):
            with self.assertRaises(ValueError):
                estimate(receipt, mbps)
        with self.assertRaises(ValueError):
            estimate(dict(receipt,local_copy_restore_validate_s=[1]), 1)

    def test_end_to_end_offline_receipt_shape(self):
        active = dataclasses.asdict(self.id)
        baseline = dict(active, run_id=101)
        fixture = dict(event="pull_request", run_outcome="success", complete=True, paths=PR1001,
                       expected=active, prep=dataclasses.asdict(self.prep),
                       specialists=[dataclasses.asdict(o) for o in self.proofs],
                       legacy_controls=[dict(identity=baseline, family=f, step=s, outcome="success",
                                             checks=count, output_hash=h)
                                        for (f,s),(count,h) in self.golden.items()])
        self.assertEqual(compare(fixture)["shadow"], self.cohort)
        with self.assertRaisesRegex(ValueError,"run did not finish"):
            compare(dict(fixture, run_outcome="cancelled"))
        fixture["legacy_controls"][0]["identity"] = dict(baseline,tree="d"*40)
        with self.assertRaisesRegex(ValueError,"source"):
            compare(fixture)
        fixture["legacy_controls"][0]["identity"] = baseline
        fixture["legacy_controls"][0]["outcome"] = "cancelled"
        with self.assertRaisesRegex(ValueError,"unsuccessful"):
            compare(fixture)

    def test_malformed_identity(self):
        for change in (dict(attempt=0),dict(run_id=True),dict(head="refs/heads/main"),dict(payload="")):
            with self.assertRaises(ValueError):
                dataclasses.replace(self.id,**change).validate()


if __name__ == "__main__":
    unittest.main()
