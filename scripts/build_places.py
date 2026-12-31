"""Builds data/processed/places.json: where each Form 6 school and matriculation college is, and state outlines.

Inputs
  data/raw/moe_school_points_2020-01-31.txt  code~postcode~longitude~latitude~phone, from the Ministry of Education's
      school list as at 31 January 2020 (secondary schools, plus every school in a postcode we need)
  data/raw/states.geojson                    state outlines, Department of Statistics Malaysia, simplified
A school without a point, and every matriculation college, is placed at the middle of the schools in its postcode
and marked "about": true. Run: python3 scripts/build_places.py
"""
import json
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / "data/raw", ROOT / "data/processed"
SOURCE = ("https://www.moe.gov.my/storage/files/shares/laporan_dan_statistik/senarai_sekolah/"
          "SENARAI%20SEKOLAH%20WEB%20KPM%20-JAN2020.xlsx")
STATES = {"W.P. Kuala Lumpur": "Kuala Lumpur", "W.P. Labuan": "Labuan", "W.P. Putrajaya": "Putrajaya", "Pulau Pinang": "Penang"}

# Official websites: moe.gov.my/senarai-matrikulasi, checked 31 December 2026. Postcodes from the same list.
# MARA colleges are not on that list, so they link to MARA. Sarawak's own postcode (93457) has no school in the
# file, so its neighbour 93050 is used.
MARA = "https://www.mara.gov.my"
COLLEGES = {
    "Kolej Matrikulasi Johor": ("84900", "http://www.kmj.matrik.edu.my"),
    "Kolej Matrikulasi Kejuruteraan Johor": ("82000", "http://www.kmkj.matrik.edu.my"),
    "Kolej MARA Kuala Nerang": ("06300", MARA),
    "Kolej MARA Kulim": ("09000", MARA),
    "Kolej Matrikulasi Kedah": ("06010", "http://www.kmk.matrik.edu.my"),
    "Kolej Matrikulasi Kejuruteraan Kedah": ("06720", "http://www.kmkk.matrik.edu.my"),
    "Kolej Matrikulasi Kelantan": ("16810", "http://www.kmkt.matrik.edu.my"),
    "Kolej Matrikulasi Labuan": ("87027", "http://www.kml.matrik.edu.my"),
    "Kolej Matrikulasi Melaka": ("78300", "http://www.kmm.matrik.edu.my"),
    "Kolej Matrikulasi Negeri Sembilan": ("72000", "http://www.kmns.matrik.edu.my"),
    "Kolej Matrikulasi Kejuruteraan Pahang": ("26400", "http://www.kmkph.matrik.edu.my"),
    "Kolej Matrikulasi Pahang": ("26300", "http://www.kmph.matrik.edu.my"),
    "Kolej Matrikulasi Pulau Pinang": ("13200", "http://www.kmpp.matrik.edu.my"),
    "Kolej Matrikulasi Perak": ("31600", "http://www.kmpk.matrik.edu.my"),
    "Kolej Matrikulasi Perlis": ("02600", "http://www.kmp.matrik.edu.my"),
    "Kolej Matrikulasi Sarawak": ("93050", "http://www.kmsw.matrik.edu.my"),
    "Kolej Matrikulasi Selangor": ("42700", "http://www.kms.matrik.edu.my"),
}


def phone(text):
    """054011341 -> 05-4011341, 082439100 -> 082-439100, 0123456789 -> 012-3456789. Anything odd -> ""."""
    n = "".join(c for c in text if c.isdigit())
    if not n.startswith("0") or not 9 <= len(n) <= 11:
        return ""
    cut = 3 if n[:2] in ("01", "08") else 2
    return f"{n[:cut]}-{n[cut:]}"


def read_points():
    rows = [line.split("~") for line in (RAW / "moe_school_points_2020-01-31.txt").read_text().splitlines()]
    return {code: {"post": post, "at": None if lon == "NaN" else (float(lon), float(lat)), "phone": phone(tel)}
            for code, post, lon, lat, tel in rows}


def middle(points, post):
    here = [p["at"] for p in points.values() if p["post"] == post and p["at"]]
    return [round(statistics.median(p[i] for p in here), 3) for i in (0, 1)]


def main():
    points = read_points()
    schools = {}
    for s in json.loads((OUT / "form6_schools.json").read_text())["schools"]:
        p = points[s["code"]]
        at = [round(v, 4) for v in p["at"]] if p["at"] else middle(points, p["post"])
        schools[s["code"]] = {"at": at, "phone": p["phone"], **({} if p["at"] else {"about": True})}
    names = {c["name"] for c in json.loads((OUT / "school_routes.json").read_text())["matriculation"]["colleges"]}
    assert names == set(COLLEGES), names ^ set(COLLEGES)
    colleges = {name: {"at": middle(points, post), "about": True, "site": site} for name, (post, site) in COLLEGES.items()}
    shapes = {}
    for f in json.loads((RAW / "states.geojson").read_text())["features"]:
        g, name = f["geometry"], f["properties"]["state"]
        parts = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        shapes[STATES.get(name, name)] = [[[round(x, 3), round(y, 3)] for x, y in ring]
                                          for part in parts for ring in part]  # holes too: Kuala Lumpur is inside Selangor
    out = {"meta": {"points_source": SOURCE, "points_date": "2020-01-31", "checked": "2026-12-31",
                    "colleges_source": "https://www.moe.gov.my/senarai-matrikulasi",
                    "outline_source": "https://github.com/dosm-malaysia/data-open",
                    "note": "about: placed by postcode, not by the school's own point. Phone numbers are from 2020."},
           "schools": schools, "colleges": colleges, "states": shapes}
    (OUT / "places.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(len(schools), "schools,", len(colleges), "colleges,", len(shapes), "states")


if __name__ == "__main__":
    main()
