"""Compare app/rules.js with a second checker that works differently.

app/rules.js shares subjects out with maximum flow. This one simply tries every combination.
They must agree on thousands of made-up students. Needs Node; skipped without it.
"""
import itertools
import json
import random
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GRADES = ["G", "E", "D", "C", "C+", "B", "B+", "A-", "A", "A+"]
RUNNER = """
import { readFileSync } from "node:fs";
import { check } from "./app/rules.js";
const { cases, general } = JSON.parse(readFileSync(0, "utf8"));
console.log(JSON.stringify(cases.map(([grades, entry]) => check(grades, entry, general))));
"""


def picks(clause, grades, one_per_bullet):
    """Every set of n subjects that satisfies one clause."""
    good = {s for s, g in grades.items() if GRADES.index(g) >= GRADES.index(clause["min"])}
    if clause["from"] == "any":
        pool = sorted(good - set(clause.get("except", [])))
        return [set(c) for c in itertools.combinations(pool, clause["n"])]
    bullets = clause["from"]
    if one_per_bullet and clause["n"] <= len(bullets):
        found = set()
        for chosen in itertools.combinations(bullets, clause["n"]):
            for subjects in itertools.product(*[[s for s in b if s in good] for b in chosen]):
                if len(set(subjects)) == clause["n"]:
                    found.add(frozenset(subjects))
        return [set(f) for f in found]
    pool = sorted(good & set(itertools.chain(*bullets)))
    return [set(c) for c in itertools.combinations(pool, clause["n"])]


def possible(clauses, grades, strict):
    options = [(picks(c, grades, strict), bool(c.get("uncounted"))) for c in clauses]
    if any(not o for o, _ in options):
        return False
    options.sort(key=lambda o: len(o[0]))

    def go(i, shared, alone):
        if i == len(options):
            return True
        for pick in options[i][0]:
            blocked = shared | alone if strict or options[i][1] else alone
            if pick & blocked:
                continue
            if go(i + 1, shared if options[i][1] else shared | pick, alone | pick if options[i][1] else alone):
                return True
        return False
    return go(0, frozenset(), frozenset())


def answer(rule, grades):
    ways = [sum(way, []) for way in itertools.product(*rule)]
    if any(possible(w, grades, True) for w in ways):
        return "meets"
    return "check" if any(possible(w, grades, False) for w in ways) else "not"


def expected(entry, general, grades):
    first = answer(general[entry["general"]]["rule"], grades)
    if first == "not":
        return "not"
    if entry["status"] != "parsed":
        return "check"
    answers = [answer(r, grades) for r in (entry["rule"], entry.get("other_rule")) if r]
    if set(answers) == {"not"}:
        return "not"
    return "meets" if {first, *answers} == {"meets"} else "check"


def student(entry, dice):
    """About nine subjects, mostly ones the rule mentions, with grades near its minimum."""
    clauses = [c for point in entry["rule"] or [] for c in sum(point, [])]
    named = [s for c in clauses if c["from"] != "any" for b in c["from"] for s in dice.sample(b, min(3, len(b)))]
    grades = {"bahasa-melayu": dice.choice("AABCCE"), "sejarah": dice.choice("ABCCEE")}
    least = {s: c["min"] for c in clauses if c["from"] != "any" for b in c["from"] for s in b}
    for subject in dice.sample(sorted(set(named)), min(7, len(set(named)))):
        near = GRADES.index(least[subject]) + dice.choice([-1, 0, 0, 0, 1, 2])
        grades[subject] = GRADES[max(0, min(9, near))]
    for i in range(dice.randint(0, 3)):
        grades[f"other-{i}"] = dice.choice("BCCD")
    return grades


@unittest.skipUnless(shutil.which("node"), "Node is not installed")
class TwoCheckers(unittest.TestCase):
    def test_they_agree(self):
        rules = json.loads((ROOT / "data/processed/rules.json").read_text(encoding="utf-8"))["rules"]
        general = json.loads((ROOT / "data/processed/general_rules.json").read_text(encoding="utf-8"))["general"]
        dice = random.Random(2026)
        cases = [(code, k, student(e, dice), e) for code, by in rules.items()
                 for k, e in by.items() if e != "A" for _ in range(25)]
        run = subprocess.run(["node", "--input-type=module", "-e", RUNNER], cwd=ROOT, text=True, encoding="utf-8",
                             input=json.dumps({"cases": [(g, e) for _, _, g, e in cases], "general": general}),
                             capture_output=True, check=True)
        seen = {"meets": 0, "check": 0, "not": 0}
        for (code, k, grades, entry), got in zip(cases, json.loads(run.stdout), strict=True):
            self.assertEqual(got, expected(entry, general, grades), (k, code, grades))
            seen[got] += 1
        print(f"\n{len(cases)} students compared: {seen}")
        self.assertGreater(min(seen.values()), 100)


if __name__ == "__main__":
    unittest.main()
