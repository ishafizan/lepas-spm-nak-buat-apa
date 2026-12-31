"""Turns the ministry's Form 6 school list into data/processed/form6_schools.json.

Source: the Ministry of Education's Form 6 system, "Senarai Sekolah / Kolej Tingkatan Enam",
https://sst6.moe.gov.my/form6/sekpusat.cfm, searched by the compulsory subject Pengajian Am, which every
school teaches. Read on 31 December 2026: 3,952 subject packages in 568 schools. The page gives no year.

Input:  data/raw/form6_schools_2026-12-31.txt, one school per line:
        code~state~district~name~address~stream:subjects;stream:subjects
Run:    python3 scripts/build_form6.py
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data/raw/form6_schools_2026-12-31.txt"
OUT = ROOT / "data/processed/form6_schools.json"

STATES = {"PULAU PINANG": "Penang", "W.P KUALA LUMPUR": "Kuala Lumpur", "WP LABUAN": "Labuan", "WP PUTRAJAYA": "Putrajaya"}
STREAMS = {"S": "science", "H": "social", "A": "religious"}
SUBJECTS = {
    "BA": "Arabic", "BC": "Chinese", "BM": "Malay", "BT": "Tamil", "BIO": "Biology", "CHE": "Chemistry",
    "EKO": "Economics", "GEO": "Geography", "ICT": "ICT", "KMK": "Malay Literature", "L.ENG": "Literature in English",
    "MM": "Mathematics (M)", "MT": "Mathematics (T)", "PP": "Business Studies", "PAKN": "Accounting", "PHY": "Physics",
    "SS": "Sports Science", "SEJ": "History", "SV": "Visual Arts", "SYA": "Syariah", "TAH": "Tahfiz Al-Quran", "USUL": "Usuluddin",
}
# Typing slips in the source. "BG" appears once and is not in the ministry's subject list, so it is left out.
SLIPS = {"PYH": "PHY", "FIZ": "PHY", "PSV": "SV", "USU": "USUL", "USL": "USUL", "MT. T": "MT"}
SHORT = [("SEKOLAH MENENGAH KEBANGSAAN AGAMA", "SMKA"), ("SEKOLAH MENENGAH JENIS KEBANGSAAN", "SMJK"),
         ("SEKOLAH MENENGAH KEBANGSAAN", "SMK"), ("SEKOLAH MENENGAH AGAMA", "SMA"), ("SEKOLAH MENENGAH", "SM")]
KEEP = {"SMK", "SMKA", "SMJK", "SMA", "SM", "SAMT", "KTE", "II", "III", "IV", "LKTP", "USJ", "SS", "FELDA", "CF", "TTDI", "DBKL", "RTB", "SMKTAA"}
SMALL = {"DAN", "BIN", "BINTI", "OF"}
TITLES = {"HJ", "DR", "ST", "TG", "KG", "SG"}


def title(text):
    def word(m):
        w = m.group(0)
        if w not in TITLES and (w in KEEP or (len(w) <= 2 and not re.search("[AEIOU]", w))):
            return w
        return w.lower() if w in SMALL else w[0] + w[1:].lower()
    return re.sub(r"[A-Z]+(?:'[A-Z]+)?", word, text)


def name(raw):
    raw = re.sub(r"\s+", " ", raw.upper().replace("`", "'").replace("’", "'")).strip()
    for long, short in SHORT:
        raw = raw.replace(long, short, 1) if raw.startswith(long) else raw
    return title(raw.replace("(PRAUNIVERSITI) ", "").replace("(ATAS)", " ATAS "))


def subjects(codes, unknown):
    found = set()
    for code in re.split(r"[,/]", codes):
        code = SLIPS.get(code.strip(), code.strip())
        if code in SUBJECTS:
            found.add(code)
        elif code:
            unknown.append(code)
    return [c for c in SUBJECTS if c in found]


def build(text):
    schools, unknown = [], []
    for line in text.strip().splitlines():
        code, state, district, school, address, packages = line.split("~")
        parts = [p.strip() for p in address.split(",")]
        town, post = parts[-3], parts[-2]
        assert re.fullmatch(r"\d{4,5}|", post), (code, address)  # a few have no postcode
        streams = {}
        for package in packages.split(";"):
            key, codes = package.split(":")
            streams[STREAMS[key]] = subjects(codes, unknown)
        schools.append({
            "code": code, "name": name(school), "state": STATES.get(state, title(state)), "district": "" if district.startswith("JPN") else title(district),
            "town": title(town.upper()), "post": post.zfill(5) if post else "", "streams": streams,
        })
    schools.sort(key=lambda s: (s["state"], s["district"], s["name"]))
    return schools, unknown


if __name__ == "__main__":
    if not RAW.exists():
        sys.exit(f"Missing {RAW.name}. See the note at the top of this file.")
    schools, unknown = build(RAW.read_text())
    meta = {"source": "https://sst6.moe.gov.my/form6/sekpusat.cfm", "checked": "2026-12-31",
            "note": "The ministry's list gives no year. English subject names are unofficial."}
    rows = ",\n".join(json.dumps(s, ensure_ascii=False) for s in schools)
    OUT.write_text(f'{{"meta": {json.dumps(meta)},\n"subjects": {json.dumps(SUBJECTS)},\n"schools": [\n{rows}\n]}}\n')
    print(len(schools), "schools. Left out:", sorted(set(unknown)))
