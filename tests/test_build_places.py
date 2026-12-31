"""Tests for the school places.   python3 -m unittest discover tests"""
import json
import math
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import build_places as b  # noqa: E402


@unittest.skipUnless((b.RAW / "moe_school_points_2020-01-31.txt").exists(), "needs data/raw, which is not pushed")
class Places(unittest.TestCase):
    def test_phone(self):
        self.assertEqual(b.phone("054011341"), "05-4011341")
        self.assertEqual(b.phone("082439100"), "082-439100")
        self.assertEqual(b.phone("0355100000"), "03-55100000")
        self.assertEqual(b.phone("TIADA"), "")

    def test_built_file_matches_the_ministry_file(self):
        points, out = b.read_points(), json.loads((b.OUT / "places.json").read_text())
        for code, s in out["schools"].items():
            if points[code]["at"]:
                self.assertAlmostEqual(s["at"][0], points[code]["at"][0], 3)
                self.assertAlmostEqual(s["at"][1], points[code]["at"][1], 3)

    def test_schools_are_near_the_others_in_their_postcode(self):
        points, out = b.read_points(), json.loads((b.OUT / "places.json").read_text())
        far = []
        for code, s in out["schools"].items():
            same = [p["at"] for c, p in points.items() if p["post"] == points[code]["post"] and p["at"] and c != code]
            if same and min(math.dist(s["at"], q) for q in same) * 111 > 60:
                far.append(code)
        self.assertEqual(far, [])


if __name__ == "__main__":
    unittest.main()
