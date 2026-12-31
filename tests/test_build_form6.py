"""Tests for scripts/build_form6.py.   python3 -m unittest discover tests"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_form6 as b


class Form6(unittest.TestCase):
    def test_names(self):
        self.assertEqual(b.name("SEKOLAH MENENGAH KEBANGSAAN DATO' BENTARA LUAR"), "SMK Dato' Bentara Luar")
        self.assertEqual(b.name("ST JOHN'S INSTITUTION"), "St John's Institution")
        self.assertEqual(b.name("SMK KUDAT II"), "SMK Kudat II")

    def test_subjects_and_slips(self):
        left = []
        self.assertEqual(b.subjects("PYH,MT. T,BIO/FIZ,GEO / PSV,BG", left), ["BIO", "GEO", "MT", "PHY", "SV"])
        self.assertEqual(left, ["BG"])

    def test_one_line(self):
        rows, _ = b.build("X1~PERLIS~JPN PERLIS~SMK SYED~JALAN A, B,ARAU,2600,PERLIS~S:BIO,MT;H:BM")
        self.assertEqual(rows, [{"code": "X1", "name": "SMK Syed", "state": "Perlis", "district": "", "town": "Arau",
                                 "post": "02600", "streams": {"science": ["BIO", "MT"], "social": ["BM"]}}])


if __name__ == "__main__":
    unittest.main()
