"""Tests for scripts/build_matches.py and the data it made.

    python3 -m unittest discover tests
"""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_matches as bm  # noqa: E402


def read(path):
    return json.loads((ROOT / "data" / path).read_text(encoding="utf-8"))


PROGRAMMES = read("processed/programmes.json")["programmes"]
JOBS = {r["job"]: r for r in read("jobs-ai/subjects.json")["rows"]}
COURSES = {r["course"] for r in read("jobs-ai/courses.json")["rows"]}


class Matches(unittest.TestCase):
    def stops(self, **change):
        args = {"programmes": PROGRAMMES, "jobs": JOBS, "courses": COURSES} | change
        with self.assertRaises(bm.Stop):
            bm.build(**args)

    def test_saved_files_are_up_to_date(self):
        families, matches = bm.build(PROGRAMMES, JOBS, COURSES)
        self.assertEqual(read("processed/job_families.json")["families"], families)
        self.assertEqual(read("processed/job_matches.json")["matches"], matches)

    def test_every_certificate_diploma_and_degree_has_a_family(self):
        matches = read("processed/job_matches.json")["matches"]
        want = {p["code"] for p in PROGRAMMES if p["group"] in bm.GROUPS and p["level"] != "foundation"}
        self.assertEqual(set(matches), want)

    def test_exposure_and_level_are_copied_correctly_and_pay_is_left_out(self):
        for family in read("processed/job_families.json")["families"]:
            for job in family["first_jobs"]:
                self.assertEqual(set(job), {"job", "level", "exposure"})
                self.assertEqual((job["level"], job["exposure"]), (JOBS[job["job"]]["zone"], JOBS[job["job"]]["band"]))
                self.assertIn(job["level"], (2, 3))

    def test_degrees_match_the_job_data_and_hold_no_pay(self):
        rows = read("jobs-ai/courses.json")["rows"]
        saved = read("processed/degrees.json")["degrees"]
        self.assertEqual(saved, bm.degrees(rows, {p["group"] for p in PROGRAMMES}))
        for courses in saved.values():
            for course in courses:
                for job in course["jobs"]:
                    self.assertEqual(set(job), {"job", "level", "exposure"})
                    self.assertIn(job["level"], (4, 5))

    def test_a_new_field_code_stops_it(self):
        new = dict(PROGRAMMES[0], code="XX0000001", nec="0799", level="diploma", group=bm.GROUPS[0])
        self.stops(programmes=PROGRAMMES + [new])

    def test_a_wrong_job_or_a_degree_job_stops_it(self):
        for job in ("No Such Job", "Civil Engineers"):
            self.stops(families=bm.FAMILIES | {"Aircraft": ("good", None, [job])})

    def test_a_code_that_left_the_guide_stops_it(self):
        self.stops(programmes=[p for p in PROGRAMMES if p["code"] != "FB4525003"])


if __name__ == "__main__":
    unittest.main()
