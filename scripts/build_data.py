#!/usr/bin/env python3
"""Turn the saved course guide into data: programmes, entry rules, general rules, subjects.

    python3 scripts/build_data.py            # uses the newest finished fetch
    python3 scripts/build_data.py 2026-12-30

No AI is used and nothing is guessed. A rule is read by matching fixed Malay sentences.
Each rule is then written back into Malay and compared with the guide. If one word is left
over or differs, the rule is marked "unparsed" and the app must say "check the guide".

How a rule is stored
    rule      = list of conditions, all needed (the guide's numbered points)
    condition = list of alternatives, one needed (joined by ATAU in the guide)
    alternative = list of clauses, all needed
    clause    = {"n": 2, "min": "C", "from": [["fizik", "kimia"], ["biologi"]]}
                from: one inner list per bullet, "/" inside a bullet separates subjects
                from "any" may have "except": [...]
                "uncounted": the guide says the subject must not be counted already
                "dan": shares the sentence and list of the clause before it
                "single": the guide names one subject, not a list
"""
import gzip
import html
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW, OUT = ROOT / "data" / "raw", ROOT / "data" / "processed"

NUMBERS = {1: "SATU", 2: "DUA", 3: "TIGA", 4: "EMPAT", 5: "LIMA", 6: "ENAM", 7: "TUJUH", 8: "LAPAN"}
GRADE = r"(A\+|A-|A|B\+|B|C\+|C|D|E)"
NUMBER = r"([A-Z]+ \(\d+\))"
START = "Mendapat sekurang-kurangnya Gred "

# Conditions that are not about grades: exact sentence -> key
ALSO = {
    "Berketurunan Melayu, Anak Negeri Sabah, Anak Negeri Sarawak dan Orang Asli sahaja.": "bumiputera",
    "Lulus ujian dan / atau temu duga yang ditetapkan.": "test_or_interview",
    "Calon hendaklah berumur diantara 17 tahun hingga 20 tahun semasa mengemukakan permohonan.": "age_17_to_20",
    "Taraf Perkahwinan : Bujang": "unmarried",
    "Jantina : Lelaki": "male",
}

# The guide cuts this name short in one place.
ALIASES = {"Al-adab Wa": "Al-adab Wa Al-balaghah"}

LEVELS = {"Asasi/ Matrikulasi/ Foundation": "foundation", "Sijil - Kredit Graduat Min 60": "certificate",
          "Diploma": "diploma", "Sarjana Muda": "degree"}


class Unparsed(Exception):
    pass


def clean(text):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", text))).strip()


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower().replace("&", "dan").replace("'", "")).strip("-")


class Subjects:
    """Collects every subject name used in the guide."""

    def __init__(self):
        self.names = {}

    def key(self, name):
        name = ALIASES.get(name, name)
        key = slug(name)
        if self.names.setdefault(key, name) != name:
            raise Unparsed(f"two subjects share the key {key}")
        return key


# ---------- reading one rule ----------

def conditions(page):
    """Split a rule page into numbered conditions, each a list of ATAU alternatives (plain text).

    A bullet list becomes {bullet ; bullet}.
    """
    def bullets(match):
        cells = re.findall(r'width:98%">(.*?)</td>', match[0], re.S)
        return " {" + " ; ".join(clean(c) for c in cells) + "} "

    page = re.sub(r"<!--.*?-->", " ", page, flags=re.S)  # hidden text, never shown to visitors
    page = re.sub(r"<table.*?</table>", bullets, page, flags=re.S)
    page = re.sub(r"</?ol[^>]*>", " ", page)
    page = re.sub(r'<p style="text-align:center;">\s*<b>ATAU</b>\s*</p>', "\x02", page)
    before, *points = re.split(r"<li\b[^>]*>", page)
    if clean(before):
        raise Unparsed(f"text before the first point: {clean(before)}")
    return [[clean(part) for part in point.split("\x02")] for point in points]


def number(text):
    word, digits = re.fullmatch(r"([A-Z]+) \((\d+)\)", text).groups()
    if NUMBERS.get(int(digits)) != word:
        raise Unparsed(f"number and word differ: {text}")
    return int(digits)


def read_bullets(text, subjects):
    return [[subjects.key(name.strip()) for name in bullet.split(" / ")] for bullet in text.split(" ; ")]


UNCOUNTED = r"(?: yang belum diambil kira| selain diatas|\. mata pelajaran yang belum diambil kira)"
SENTENCES = [
    # one named subject
    (re.compile(START + GRADE + r" dalam mata pelajaran ([^.{}]+)\."),
     lambda m, s: [{"n": 1, "min": m[1], "from": [[s.key(m[2].strip())]], "single": True}]),
    # so many from a list
    (re.compile(START + GRADE + f" dalam {NUMBER}" + r" mata pelajaran berikut : \{([^{}]+)\}"),
     lambda m, s: [{"n": number(m[2]), "min": m[1], "from": read_bullets(m[3], s)}]),
    # two grades for one list
    (re.compile(START + GRADE + f" dalam {NUMBER} mata pelajaran DAN Gred " + GRADE
                + f" dalam {NUMBER}" + r" mata pelajaran berikut : \{([^{}]+)\}"),
     lambda m, s: [{"n": number(m[2]), "min": m[1], "from": read_bullets(m[5], s)},
                   {"n": number(m[4]), "min": m[3], "from": read_bullets(m[5], s), "dan": True}]),
    # any, except some
    (re.compile(START + GRADE + f" dalam mana-mana {NUMBER}" + r" mata pelajaran yang belum dikira"
                r" tidak termasuk mata pelajaran berikut : \{([^{}]+)\}"),
     lambda m, s: [{"n": number(m[2]), "min": m[1], "from": "any", "uncounted": True,
                    "except": sum(read_bullets(m[3], s), [])}]),
    # any not counted yet
    (re.compile(START + GRADE + f" dalam mana-mana {NUMBER} mata pelajaran{UNCOUNTED}"),
     lambda m, s: [{"n": number(m[2]), "min": m[1], "from": "any", "uncounted": True}]),
    # any
    (re.compile(START + GRADE + f" dalam mana-mana {NUMBER}" + r" mata pelajaran(?= |$)"),
     lambda m, s: [{"n": number(m[2]), "min": m[1], "from": "any"}]),
]


def read_clauses(text, subjects):
    clauses = []
    while text:
        for pattern, make in SENTENCES:
            match = pattern.match(text)
            if match:
                clauses += make(match, subjects)
                text = text[match.end():].strip()
                break
        else:
            raise Unparsed(f"not understood: {text[:120]}")
    return clauses


def read_rule(page, subjects):
    """Returns the rule and the conditions that are not about grades."""
    rule, also = [], []
    for alternatives in conditions(page):
        if len(alternatives) == 1 and alternatives[0] in ALSO:
            also.append(ALSO[alternatives[0]])
        else:
            rule.append([read_clauses(text, subjects) for text in alternatives])
        if "" in alternatives:
            raise Unparsed("an empty point")
    if not rule:
        raise Unparsed("the guide lists no grade conditions here")
    written = [" ATAU ".join(write_clauses(a, subjects) for a in c) for c in rule]
    official = [" ATAU ".join(same_wording(t) for t in c) for c in conditions(page)
                if not (len(c) == 1 and c[0] in ALSO)]
    if written != official:
        raise Unparsed("written back, it differs from the guide")
    return rule, sorted(also)


# ---------- writing a rule back into Malay ----------

def same_wording(text):
    """The guide says "not counted yet" in three ways. Use one."""
    text = re.sub(r"(mana-mana [A-Z]+ \(\d+\) mata pelajaran)" + UNCOUNTED, r"\1 yang belum dikira", text)
    for short, full in ALIASES.items():
        text = re.sub(re.escape(short) + r"(?=\s*[/;}])", full, text)
    return text


def write_clauses(clauses, subjects):
    names, out = subjects.names, []

    def many(n):
        return f"{NUMBERS[n]} ({n})"

    def listed(bullets):
        return "{" + " ; ".join(" / ".join(names[k] for k in b) for b in bullets) + "}"

    for i, c in enumerate(clauses):
        if c.get("dan"):
            continue
        after = clauses[i + 1] if i + 1 < len(clauses) and clauses[i + 1].get("dan") else None
        text = f"{START}{c['min']} dalam "
        if c["from"] == "any":
            text += f"mana-mana {many(c['n'])} mata pelajaran"
            if c.get("uncounted"):
                text += " yang belum dikira"
            if c.get("except"):
                text += " tidak termasuk mata pelajaran berikut : " + listed([[k] for k in c["except"]])
        elif after:
            text += (f"{many(c['n'])} mata pelajaran DAN Gred {after['min']} dalam {many(after['n'])} "
                     f"mata pelajaran berikut : {listed(c['from'])}")
        elif c.get("single"):
            text += f"mata pelajaran {listed(c['from'])[1:-1]}."
        else:
            text += f"{many(c['n'])} mata pelajaran berikut : {listed(c['from'])}"
        out.append(text)
    return " ".join(out)


# ---------- general rules (Syarat Am) ----------

def read_general(text, subjects):
    """Returns (rule, also). Only the sentences below are accepted."""
    text = text.replace("Warganegara Malaysia yang mempunyai No. Kad Pengenalan / My Kad . ", "", 1)
    bm, history = subjects.key("Bahasa Melayu"), subjects.key("Sejarah")

    def one(subject, grade):
        return [[{"n": 1, "min": grade, "from": [[subject]]}]]

    match = re.fullmatch(
        r"Memiliki Sijil Pelajaran Malaysia \(SPM\) dengan mendapat sekurang-kurangnya :- "
        rf"Gred {GRADE} bagi matapelajaran BAHASA MELAYU \. Gred {GRADE} bagi matapelajaran SEJARAH \. "
        rf"{NUMBER} {GRADE} dalam mana-mana matapelajaran yang belum dikira\.", text)
    if match:
        rest = {"n": number(match[3]), "min": match[4], "from": "any", "uncounted": True}
        return [one(bm, match[1]), one(history, match[2]), [[rest]]], ["citizen"]
    if text == ("Calon mestilah memiliki Sijil Pelajaran Malaysia (SPM) dengan mendapat sekurang-kurangnya "
                "lulus dalam mata pelajaran Bahasa Melayu DAN Sejarah ."):
        return [one(bm, "E"), one(history, "E")], ["citizen"]
    if text == ("Pemohon mestilah menduduki Sijil Pelajaran Malaysia (SPM) dan boleh membaca, menulis "
                "dan mengira."):
        return [], ["citizen", "read_write_count"]
    if text == ("Pemohon mestilah menduduki Sijil Pelajaran Malaysia (SPM) dan boleh membaca, menulis "
                "dan mengira dalam Bahasa Melayu ATAU Bahasa Inggeris."):
        return [], ["citizen", "read_write_count_bm_or_english"]
    raise Unparsed(f"new general rule: {text}")


# ---------- list pages ----------

def field(block, label):
    match = re.search(rf"{re.escape(label)}\s*:(.*?)</p>", block, re.S)
    if not match:
        raise Unparsed(f"no field {label}")
    return clean(match[1])


def between(page, start, end):
    i = page.index(start)
    return page[i:page.index(end, i + len(start))]


def read_cards(page, category):
    """Facts for each programme on one list page."""
    parts = page.split('<div class="card shop-list')[1:]
    for part in parts:
        code = re.search(rf"/modalSyarat/{category}/([A-Z0-9]+)", part)[1]
        info = between(part, f'id="maklumatProgram__{code}"', "Penafian")
        head = part[:part.index("executive-data-section")]
        nec, nec_name = field(info, "Bidang NEC").split(" ", 1)
        merit = field(info, "Purata Markah Merit")
        length = re.fullmatch(r"(\d+) (Semester|Tahun)", field(info, "Tempoh Pengajian"))
        campus = between(part, f'id="kampus__{code}"', "</b>")
        campus = campus[campus.index('<b class="text-muted">'):]
        note = field(info, "Catatan")
        general = between(part, f'id="syarat-am-{code}"', "<!--Paparan Syarat khas")
        yield {
            "code": code,
            "name": clean(re.search(r"<a [^>]*h5[^>]*>(.*?)</a>", head, re.S)[1]),
            "institution": clean(re.search(r'<p class="text-muted small[^>]*>(.*?)</p>', head, re.S)[1]),
            "campuses": [clean(c).removeprefix("-").strip() for c in re.split(r"<br\s*/?>", campus) if clean(c)],
            "level": LEVELS[field(info, "Peringkat Pengajian")],
            "length": int(length[1]), "length_unit": {"Semester": "semester", "Tahun": "year"}[length[2]],
            "nec": nec, "nec_name": nec_name,
            "interview": {"Ya": True, "Tidak": False}[field(info, "Bertemu duga / Ujian")],
            "bumiputera": "badge-bumi" in head,
            "badges": sorted(set(re.findall(r"badge-(\w+)", head)) - {"bumi"}),
            "merit": None if merit == "Tiada (Program Baru)" else float(merit.rstrip("%")),
            "note": "" if note == "Tidak Berkenaan" else note,
        }, clean("<div " + general)


# ---------- notes that change a rule ----------

def apply_note(rule, note):
    """Some notes say a subject used in one point must not be counted in another."""
    match = re.match(r"BAGI PILIHAN MATA PELAJARAN PADA SYARAT NO \((\d)\).*?MESTILAH MATA PELAJARAN "
                     r"YANG BELUM DIAMBIL KIRA PADA SYARAT NO \((\d)\)", note)
    if match:
        point = rule[int(match[1]) - 1]
        for alternative in point:
            for clause in alternative:
                clause["uncounted"] = True
    return bool(match)


# Programmes where the page layout and the wording point to different meanings. Both are kept,
# and a student who meets only one is told to check the guide.
# code: (point to move, alternatives of the ATAU point it moves into, why)
SECOND_READING = {
    **{code: (0, [0], "Point 1 asks for C in Matematik, but the second alternative accepts E.")
       for code in ("UJ4521001", "UJ4521002", "UJ4523001", "UJ4524001", "UJ4526001")},
    "UB4545001": (2, [1], "The last point leaves out Matematik and Sains, which only the second "
                          "alternative uses, so it may belong to that alternative."),
}


def second_reading(rule, move, into):
    """Move one point into some alternatives of the ATAU point."""
    where = next(i for i, point in enumerate(rule) if len(point) > 1)
    joined = [a + rule[move][0] if i in into else a for i, a in enumerate(rule[where])]
    return [joined if i == where else point for i, point in enumerate(rule) if i != move]


def pointless_alternative(rule):
    """True if an alternative accepts a lower grade than another point already demands."""
    order = ["E", "D", "C", "C+", "B", "B+", "A-", "A", "A+"]

    def named(alternative):
        return {c["from"][0][0]: order.index(c["min"]) for c in alternative
                if c["from"] != "any" and len(c["from"]) == 1 and len(c["from"][0]) == 1}

    demanded = {}
    for point in rule:
        if len(point) == 1:
            demanded.update(named(point[0]))
    return any(grade < demanded.get(subject, -1) for point in rule if len(point) > 1
               for a in point for subject, grade in named(a).items())


def order_free(rule):
    """The guide lists the same points and bullets in a changing order."""
    def clause(c):
        c = dict(c)
        if c["from"] != "any":
            c["from"] = sorted(sorted(b) for b in c["from"])
        if "except" in c:
            c["except"] = sorted(c["except"])
        return json.dumps(c, sort_keys=True)
    return sorted(json.dumps(sorted(json.dumps([clause(c) for c in a]) for a in p)) for p in rule)


def group_of(nec, groups):
    found = [g["group"] for g in groups if any(nec.startswith(p) for p in g["nec"])
             and not any(nec.startswith(p) for p in g.get("not", []))]
    if len(found) != 1:
        raise SystemExit(f"Field code {nec} fits {len(found)} groups. Update groups.json.")
    return found[0]


def newest():
    for log in sorted(RAW.glob("20*/run.json"), reverse=True):
        state = json.loads(log.read_text())
        if state["finished"] and not state["problems"]:
            return log.parent
    raise SystemExit("No finished fetch without problems was found.")


def build(folder, groups):
    log = json.loads((folder / "run.json").read_text())
    meta = {"source": "https://online.mohe.gov.my/epanduan", "session": log["session"],
            "checked": log["finished"][:10]}
    subjects, programmes, rules, generals, bad = Subjects(), {}, {}, {}, []
    for category in log["categories"]:
        for path in sorted((folder / category / "list").glob("*.gz")):
            for facts, general in read_cards(gzip.decompress(path.read_bytes()).decode(), category):
                code = facts["code"]
                known = programmes.setdefault(code, {**facts, "categories": []})
                if {k: v for k, v in known.items() if k != "categories"} != facts:
                    raise SystemExit(f"{code} differs between pages.")
                if category in known["categories"]:
                    continue
                known["categories"].append(category)
                key = next((k for k, g in generals.items() if g["official"] == general), None)
                if key is None:
                    rule, also = read_general(general, subjects)
                    key = f"general-{len(generals) + 1}"
                    generals[key] = {"official": general, "rule": rule, "also": also}
                page = (folder / category / "syarat" / f"{code}.html").read_text(encoding="utf-8")
                entry = {"general": key, "official": [" ATAU ".join(c) for c in conditions(page)]}
                try:
                    entry["rule"], entry["also"] = read_rule(page, subjects)
                    entry["status"] = "parsed"
                    if facts["note"]:
                        apply_note(entry["rule"], facts["note"])
                    if pointless_alternative(entry["rule"]) or code == "UB4545001":
                        if code not in SECOND_READING:
                            raise Unparsed("an alternative asks for less than another point")
                        move, into, why = SECOND_READING[code]
                        entry["other_rule"] = second_reading(entry["rule"], move, into)
                        entry["why_two"] = why
                except Unparsed as problem:
                    entry.update(status="unparsed", problem=str(problem), rule=None, also=[])
                    bad.append(f"{category} {code}: {problem}")
                rules.setdefault(code, {})[category] = entry
    for code, by in rules.items():
        a, b = by.get("A"), by.get("B")
        if a and b and a["rule"] and b["rule"] and a["general"] == b["general"] and a["also"] == b["also"] \
                and all(order_free(a.get(k, [])) == order_free(b.get(k, [])) for k in ("rule", "other_rule")):
            by["B"] = "A"  # same as A
    for p in programmes.values():
        p["group"] = group_of(p["nec"], groups)
    return meta, programmes, rules, generals, subjects, bad


def main():
    folder = RAW / sys.argv[1] if len(sys.argv) > 1 else newest()
    groups = json.loads((OUT / "groups.json").read_text())["groups"]
    meta, programmes, rules, generals, subjects, bad = build(folder, groups)

    def write(name, key, value):
        (OUT / name).write_text(json.dumps({"meta": meta, key: value}, ensure_ascii=False,
                                           separators=(",", ":")) + "\n", encoding="utf-8")

    ordered = dict(sorted(programmes.items()))
    write("programmes.json", "programmes", list(ordered.values()))
    write("rules.json", "rules", {code: rules[code] for code in ordered})
    write("general_rules.json", "general", generals)
    english = OUT / "spm_subjects.json"
    known = {s["key"]: s for s in json.loads(english.read_text())["subjects"]} if english.exists() else {}
    listed = [{"key": k, "ms": v, "en": known.get(k, {}).get("en", "")} for k, v in sorted(subjects.names.items())]
    note = "Unofficial translations made for this app. The Malay names are the guide's."
    english.write_text(json.dumps({"meta": {**meta, "english": note}, "subjects": listed},
                                  ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    print(f"Read {folder.name}: {len(programmes)} programmes, {len(subjects.names)} subjects")
    print("Groups:", dict(Counter(p["group"] for p in programmes.values()).most_common()))
    print("Levels:", dict(Counter(p["level"] for p in programmes.values())))
    print(f"Rules: {sum(len(r) for r in rules.values()) - len(bad)} parsed, {len(bad)} unparsed")
    for line in bad:
        print("  ", line)
    print("B differs from A:", [c for c, r in rules.items() if isinstance(r.get("B"), dict) and "A" in r])
    missing = [k for k, v in subjects.names.items() if not known.get(k, {}).get("en")]
    print(f"Subjects without an English name: {len(missing)}")


if __name__ == "__main__":
    main()
