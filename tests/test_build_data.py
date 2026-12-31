"""Tests for scripts/build_data.py and the data it made.

    python3 -m unittest discover tests
"""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_data as bd  # noqa: E402


def li(text):
    return f'<li style="padding-left: .3em;">{text}</li>'


def bullets(*rows):
    return "<table>" + "".join(f'<tr><td>&#8226;</td><td style="vertical-align:top; width:98%">{r}</td></tr>'
                               for r in rows) + "</table>"


GET = "Mendapat sekurang-kurangnya Gred "
ATAU = '<br><p style="text-align:center;"><b>ATAU</b></p>'


class ReadRule(unittest.TestCase):
    def read(self, *points):
        return bd.read_rule("<ol>" + "".join(li(p) for p in points) + "</ol>", bd.Subjects())

    def fails(self, *points):
        with self.assertRaises(bd.Unparsed):
            self.read(*points)

    def test_sentences(self):
        rule, also = self.read(
            f"{GET}<b>B+</b> dalam mata pelajaran <b> Bahasa Inggeris. </b>",
            f"{GET}<b>C</b> dalam <b>DUA (2)</b> mata pelajaran berikut : {bullets('Fizik / Kimia', 'Biologi')}",
            f"{GET}<b>C</b> dalam mana-mana <b>SATU (1)</b> mata pelajaran yang belum diambil kira",
            "Berketurunan Melayu, Anak Negeri Sabah, Anak Negeri Sarawak dan Orang Asli sahaja.")
        self.assertEqual(rule[0], [[{"n": 1, "min": "B+", "from": [["bahasa-inggeris"]], "single": True}]])
        self.assertEqual(rule[1], [[{"n": 2, "min": "C", "from": [["fizik", "kimia"], ["biologi"]]}]])
        self.assertEqual(rule[2], [[{"n": 1, "min": "C", "from": "any", "uncounted": True}]])
        self.assertEqual(also, ["bumiputera"])

    def test_atau_and_exclusions(self):
        rule, _ = self.read(
            f"{GET}C dalam SATU (1) mata pelajaran berikut : {bullets('Sains')}{ATAU}"
            f"{GET}E dalam SATU (1) mata pelajaran berikut : {bullets('Fizik')}",
            f"{GET}C dalam mana-mana TIGA (3) mata pelajaran yang belum dikira tidak termasuk "
            f"mata pelajaran berikut : {bullets('Sejarah', 'Bahasa Melayu')}")
        self.assertEqual(len(rule[0]), 2)
        self.assertEqual(rule[1][0][0]["except"], ["sejarah", "bahasa-melayu"])

    def test_hidden_atau_is_ignored(self):
        rule, _ = self.read(f"{GET}C dalam SATU (1) mata pelajaran berikut : {bullets('Sains')}"
                            f"<!-- p><b>ATAU</b></p --> {GET}C dalam mana-mana DUA (2) mata pelajaran")
        self.assertEqual([len(a) for a in rule[0]], [2])

    def test_refuses_what_it_does_not_know(self):
        self.fails(f"{GET}C dalam mata pelajaran Fizik. Kecuali calon tertentu.")
        self.fails(f"{GET}C dalam DUA (3) mata pelajaran berikut : {bullets('Fizik', 'Kimia')}")
        self.fails(f"{GET}F dalam mata pelajaran Fizik.")
        self.fails("Ayat baharu.")
        self.fails("Jantina : Lelaki")


class Data(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        def load(name):
            return json.loads((ROOT / "data/processed" / name).read_text(encoding="utf-8"))
        cls.programmes = load("programmes.json")["programmes"]
        cls.rules = load("rules.json")["rules"]
        cls.general = load("general_rules.json")["general"]
        cls.subjects = load("spm_subjects.json")["subjects"]
        cls.entries = [e for by in cls.rules.values() for e in by.values() if e != "A"]

    def test_counts(self):
        self.assertEqual(len(self.programmes), 363)
        self.assertEqual(sum("A" in p["categories"] for p in self.programmes), 363)
        self.assertEqual(sum("B" in p["categories"] for p in self.programmes), 335)
        self.assertEqual({p["code"] for p in self.programmes}, set(self.rules))

    def test_only_known_rules_are_unparsed(self):
        bad = {(k, code) for code, by in self.rules.items() for k, e in by.items()
               if e != "A" and e["status"] != "parsed"}
        self.assertEqual(bad, {("B", "UY0000005"), ("B", "UY0000018"), ("B", "UY0000019")})

    def test_two_facts_of_the_guide_agree(self):
        """The badge and interview field match the wording of each rule."""
        for p in self.programmes:
            also = self.rules[p["code"]]["A"]["also"]
            self.assertEqual(p["bumiputera"], "bumiputera" in also, p["code"])
            self.assertEqual(p["interview"], "test_or_interview" in also, p["code"])

    def test_subjects(self):
        keys = {s["key"] for s in self.subjects}
        for e in self.entries:
            for point in (e["rule"] or []) + e.get("other_rule", []):
                for clause in sum(point, []):
                    used = clause.get("except", []) if clause["from"] == "any" else sum(clause["from"], [])
                    self.assertLessEqual(set(used), keys)
        self.assertEqual([s["key"] for s in self.subjects if not s["en"]], [])

    def test_general_rule_fits_the_level(self):
        """Circular for 2026/2027: foundation 5 credits, university diploma 3, both with BM."""
        for p in self.programmes:
            general = self.general[self.rules[p["code"]]["A"]["general"]]["rule"]
            if p["level"] == "foundation":
                self.assertEqual((general[0][0][0]["min"], general[2][0][0]["n"]), ("C", 4), p["code"])
            if p["level"] == "diploma" and p["code"][0] == "U":
                self.assertEqual((general[0][0][0]["min"], general[2][0][0]["n"]), ("C", 2), p["code"])


if __name__ == "__main__":
    unittest.main()
