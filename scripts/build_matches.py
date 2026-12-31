#!/usr/bin/env python3
"""Match programmes to jobs -> job_families.json, job_matches.json and degrees.json.

    python3 scripts/build_matches.py

The families below were drafted with AI help, using the programme names, the field codes and the
guide's own career text (read privately, never copied here). They are a judgement, not official.
Edit them here, then run the script. Entry rules are not touched.

A programme gets the family of its field code (BY_FIELD), unless its name is more specific
(BY_CODE). Only the groups in GROUPS are matched so far. Foundations lead to degrees, not
straight to jobs, so they are left out.

Job level is the US O*NET job zone: 2 school leaver, 3 diploma or training. AI exposure is the
ILO score for the job (2025), as prepared in ai-jobs. US pay is left out on purpose.

degrees.json lists example degrees in each group and the degree-level jobs after them. It comes
from courses.json in ai-jobs (plan A, study level 4 or 5) and is not a full list of degrees.
"""
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
GROUPS = ["Engineering & building"]
MATCHES = {"good", "close", "degree"}  # "degree": the programme is a degree, so no first jobs are listed
MOST_JOBS = 4
# Practical is left out: its two courses there (culinary arts, pilot training) are not degrees that follow these programmes.
NO_DEGREES = {"Practical", "General foundation"}

# family: (match, related degree course in courses.json or None, first jobs)
FAMILIES = {
    "Chemical & process": ("good", "Chemical engineering", [
        "Chemical Technicians",
        "Chemical Plant and System Operators",
        "Inspectors, Testers, Sorters, Samplers, and Weighers",
        "Occupational Health and Safety Technicians",
    ]),
    "Oil, gas & petrochemical": ("good", "Chemical engineering", [
        "Chemical Technicians",
        "Petroleum Pump System Operators, Refinery Operators, and Gaugers",
        "Chemical Plant and System Operators",
    ]),
    "Laboratory": ("good", "Chemistry", [
        "Chemical Technicians",
        "Inspectors, Testers, Sorters, Samplers, and Weighers",
    ]),
    "Electrical power": ("good", "Electrical engineering", [
        "Electricians",
        "Electrical and Electronic Engineering Technologists and Technicians",
        "Electrical and Electronics Repairers, Powerhouse, Substation, and Relay",
        "Electrical and Electronics Drafters",
    ]),
    "Solar & green energy": ("good", "Electrical engineering", [
        "Solar Photovoltaic Installers",
        "Electricians",
        "Wind Turbine Service Technicians",
    ]),
    "Electronics & automation": ("good", "Electrical engineering", [
        "Electrical and Electronic Engineering Technologists and Technicians",
        "Electrical and Electronics Repairers, Commercial and Industrial Equipment",
        "Control and Valve Installers and Repairers, Except Mechanical Door",
    ]),
    "Telecommunications": ("good", "Electrical engineering", [
        "Telecommunications Equipment Installers and Repairers, Except Line Installers",
        "Radio, Cellular, and Tower Equipment Installers and Repairers",
        "Telecommunications Line Installers and Repairers",
    ]),
    "Computer hardware & devices": ("close", "Computer science", [
        "Computer, Automated Teller, and Office Machine Repairers",
        "Computer User Support Specialists",
        "Electrical and Electronic Engineering Technologists and Technicians",
    ]),
    "Medical electronics": ("good", "Electrical engineering", [
        "Medical Equipment Repairers",
        "Electrical and Electronic Engineering Technologists and Technicians",
    ]),
    "Sound & lighting": ("good", None, [
        "Audio and Video Technicians",
        "Sound Engineering Technicians",
        "Audiovisual Equipment Installers and Repairers",
    ]),
    "Rail signalling": ("good", "Electrical engineering", [
        "Signal and Track Switch Repairers",
        "Electrical and Electronic Engineering Technologists and Technicians",
    ]),
    "Mechatronics": ("good", "Mechanical engineering", [
        "Electro-Mechanical and Mechatronics Technologists and Technicians",
        "Industrial Machinery Mechanics",
        "Electrical and Electronics Repairers, Commercial and Industrial Equipment",
    ]),
    "Mechanical": ("good", "Mechanical engineering", [
        "Mechanical Engineering Technologists and Technicians",
        "Industrial Machinery Mechanics",
        "Mechanical Drafters",
        "First-Line Supervisors of Mechanics, Installers, and Repairers",
    ]),
    "Mechanical design": ("good", "Mechanical engineering", [
        "Mechanical Drafters",
        "Mechanical Engineering Technologists and Technicians",
        "Computer Numerically Controlled Tool Programmers",
    ]),
    "Power plant": ("good", "Mechanical engineering", [
        "Power Plant Operators",
        "Stationary Engineers and Boiler Operators",
        "Industrial Machinery Mechanics",
    ]),
    "Farm machinery": ("good", "Mechanical engineering", [
        "Farm Equipment Mechanics and Service Technicians",
        "Industrial Machinery Mechanics",
    ]),
    "Air conditioning & refrigeration": ("good", "Mechanical engineering", [
        "Heating, Air Conditioning, and Refrigeration Mechanics and Installers",
        "Maintenance and Repair Workers, General",
    ]),
    "Manufacturing & machining": ("good", "Mechanical engineering", [
        "Industrial Engineering Technologists and Technicians",
        "Computer Numerically Controlled Tool Programmers",
        "Machinists",
        "First-Line Supervisors of Production and Operating Workers",
    ]),
    "Packaging": ("close", "Mechanical engineering", [
        "Industrial Engineering Technologists and Technicians",
        "Packaging and Filling Machine Operators and Tenders",
        "Industrial Machinery Mechanics",
    ]),
    "Materials": ("close", "Mechanical engineering", [
        "Mechanical Engineering Technologists and Technicians",
        "Inspectors, Testers, Sorters, Samplers, and Weighers",
        "Industrial Engineering Technologists and Technicians",
    ]),
    "Plastics & polymer": ("close", "Chemical engineering", [
        "Chemical Technicians",
        "Molding, Coremaking, and Casting Machine Setters, Operators, and Tenders, Metal and Plastic",
        "Inspectors, Testers, Sorters, Samplers, and Weighers",
    ]),
    "Industrial maintenance": ("good", "Mechanical engineering", [
        "Industrial Machinery Mechanics",
        "Machinists",
        "Welders, Cutters, Solderers, and Brazers",
    ]),
    "Vehicles": ("good", "Mechanical engineering", [
        "Automotive Service Technicians and Mechanics",
        "First-Line Supervisors of Mechanics, Installers, and Repairers",
        "Bus and Truck Mechanics and Diesel Engine Specialists",
    ]),
    "Motorcycles": ("good", "Mechanical engineering", [
        "Motorcycle Mechanics",
        "Automotive Service Technicians and Mechanics",
    ]),
    "Aircraft": ("good", "Mechanical engineering", [
        "Aircraft Mechanics and Service Technicians",
        "Avionics Technicians",
    ]),
    "Ship design": ("close", "Mechanical engineering", [
        "Ship Engineers",
        "Motorboat Mechanics and Service Technicians",
        "Mechanical Drafters",
    ]),
    "Shipbuilding": ("close", "Mechanical engineering", [
        "Structural Metal Fabricators and Fitters",
        "Welders, Cutters, Solderers, and Brazers",
        "Ship Engineers",
        "Mechanical Drafters",
    ]),
    "Marine electrical": ("close", "Electrical engineering", [
        "Electrical and Electronics Installers and Repairers, Transportation Equipment",
        "Ship Engineers",
    ]),
    "Civil & construction": ("good", "Civil engineering", [
        "Civil Engineering Technologists and Technicians",
        "First-Line Supervisors of Construction Trades and Extraction Workers",
        "Architectural and Civil Drafters",
        "Construction and Building Inspectors",
    ]),
    "Building services & maintenance": ("close", "Civil engineering", [
        "Maintenance and Repair Workers, General",
        "Heating, Air Conditioning, and Refrigeration Mechanics and Installers",
        "Facilities Managers",
    ]),
    "Quantity & building surveying": ("close", "Civil engineering", [
        "Construction and Building Inspectors",
        "Civil Engineering Technologists and Technicians",
    ]),
    "Environmental": ("close", "Environmental science", [
        "Water and Wastewater Treatment Plant and System Operators",
        "Occupational Health and Safety Technicians",
        "Chemical Technicians",
    ]),
    "Food technology": ("good", None, [
        "Food Science Technicians",
        "Inspectors, Testers, Sorters, Samplers, and Weighers",
        "First-Line Supervisors of Production and Operating Workers",
    ]),
    "Wood & furniture": ("good", None, [
        "Cabinetmakers and Bench Carpenters",
        "Woodworking Machine Setters, Operators, and Tenders, Except Sawing",
        "Furniture Finishers",
    ]),
    "Textiles": ("close", None, [
        "Fabric and Apparel Patternmakers",
        "Inspectors, Testers, Sorters, Samplers, and Weighers",
        "Textile Knitting and Weaving Machine Setters, Operators, and Tenders",
    ]),
    "Architecture (drafting)": ("good", "Architecture", [
        "Architectural and Civil Drafters",
        "Construction and Building Inspectors",
    ]),
    "Architecture (degree)": ("degree", "Architecture", []),
    "Landscape": ("close", None, [
        "First-Line Supervisors of Landscaping, Lawn Service, and Groundskeeping Workers",
        "Landscaping and Groundskeeping Workers",
    ]),
    "Interior design": ("close", None, [
        "Architectural and Civil Drafters",
    ]),
    "Town planning": ("close", "Geography", [
        "Surveying and Mapping Technicians",
        "Architectural and Civil Drafters",
    ]),
    "Land surveying & mapping": ("good", "Geography", [
        "Surveying and Mapping Technicians",
        "Architectural and Civil Drafters",
    ]),
    "Property management": ("close", None, [
        "Real Estate Sales Agents",
    ]),
}

# field code -> family
BY_FIELD = {
    "0711": "Chemical & process",
    "0712": "Electrical power",
    "0713": "Electronics & automation",
    "0714": "Mechanical",
    "0715": "Vehicles",
    "0716": "Civil & construction",
    "0717": "Environmental",
    "0720": "Manufacturing & machining",
    "0721": "Food technology",
    "0722": "Wood & furniture",
    "0723": "Textiles",
    "0731": "Architecture (drafting)",
    "0732": "Town planning",
    "0733": "Civil & construction",
    "0734": "Land surveying & mapping",
    "0741": "Manufacturing & machining",
    "0788": "Mechatronics",
}

# programmes whose name is more specific than the field code
BY_CODE = {
    "FB4521002": "Power plant",
    "FB4521003": "Manufacturing & machining",
    "FB4521004": "Farm machinery",
    "FB4521005": "Plastics & polymer",
    "FB4521009": "Mechanical design",
    "FB4521010": "Mechatronics",
    "FB4521012": "Air conditioning & refrigeration",
    "FB4521013": "Packaging",
    "FB4522003": "Solar & green energy",
    "FB4523003": "Computer hardware & devices",
    "FB4523004": "Telecommunications",
    "FB4523005": "Mechatronics",
    "FB4523006": "Medical electronics",
    "FB4524004": "Oil, gas & petrochemical",
    "FB4525003": "Aircraft",
    "FB4525004": "Ship design",
    "FB4525005": "Shipbuilding",
    "FB4525006": "Shipbuilding",
    "FB4525007": "Marine electrical",
    "FB4526002": "Building services & maintenance",
    "FB4526003": "Quantity & building surveying",
    "FB4527001": "Materials",
    "FC3520001": "Industrial maintenance",
    "FC3521001": "Manufacturing & machining",
    "FC3521002": "Air conditioning & refrigeration",
    "FC3523001": "Telecommunications",
    "FC3523002": "Computer hardware & devices",
    "FC3525003": "Motorcycles",
    "FC3581001": "Landscape",
    "FC3582002": "Building services & maintenance",
    "FC4521001": "Mechanical design",
    "FC4522001": "Solar & green energy",
    "FC4523001": "Sound & lighting",
    "FC4523003": "Rail signalling",
    "UA4545001": "Laboratory",
    "UE4214001": "Interior design",
    "UE4526001": "Quantity & building surveying",
    "UE4526002": "Quantity & building surveying",
    "UE4545003": "Plastics & polymer",
    "UE4581001": "Landscape",
    "UE4581002": "Property management",
    "UE6581001": "Architecture (degree)",
    "UH4520001": "Oil, gas & petrochemical",
    "UJ4521002": "Manufacturing & machining",
    "UR4521002": "Materials",
    "UR4523002": "Computer hardware & devices",
    "UR4543001": "Plastics & polymer",
}


class Stop(Exception):
    """A problem that should end the run with a plain message."""


def build(programmes, jobs, courses, families=FAMILIES, by_field=BY_FIELD, by_code=BY_CODE):
    """Return (family records, {programme code: family}). Raises Stop if anything does not add up."""
    known = {p["code"]: p for p in programmes}
    out = []
    for name, (match, course, first) in families.items():
        if match not in MATCHES:
            raise Stop(f"{name}: unknown match label {match}")
        if course is not None and course not in courses:
            raise Stop(f"{name}: no such course in courses.json: {course}")
        if len(first) > MOST_JOBS or (match != "degree" and not first):
            raise Stop(f"{name}: needs 1 to {MOST_JOBS} first jobs")
        for job in first:
            if job not in jobs:
                raise Stop(f"{name}: no such job in subjects.json: {job}")
            if jobs[job]["zone"] not in (2, 3):
                raise Stop(f"{name}: {job} is level {jobs[job]['zone']}, not a first job")
        out.append({"family": name, "match": match, "degree_course": course,
                    "first_jobs": [{"job": j, "level": jobs[j]["zone"], "exposure": jobs[j]["band"]} for j in first]})

    for code in by_code:
        if code not in known:
            raise Stop(f"BY_CODE names a programme that is not in the guide: {code}")
    matches = {}
    for code, p in sorted(known.items()):
        if p["group"] not in GROUPS or p["level"] == "foundation":
            continue
        family = by_code.get(code) or by_field.get(p["nec"])
        if family is None:
            raise Stop(f"{code}: field code {p['nec']} ({p['nec_name']}) has no family yet")
        if family not in families:
            raise Stop(f"{code}: no such family: {family}")
        if (families[family][0] == "degree") != (p["level"] == "degree"):
            raise Stop(f"{code}: a {p['level']} cannot use the family {family}")
        matches[code] = family
    unused = set(families) - set(matches.values())
    if unused:
        raise Stop(f"families without a programme: {sorted(unused)}")
    return out, matches


def degrees(rows, groups):
    """{group: [{course, jobs}]} with degree-level jobs only, in the order of courses.json."""
    out = {}
    for r in rows:
        if r["group"] in NO_DEGREES or r["plan"] != "A" or r["zone"] not in (4, 5):
            continue
        if r["group"] not in groups:
            raise Stop(f"courses.json has a group that is not used here: {r['group']}")
        courses = out.setdefault(r["group"], {})
        courses.setdefault(r["course"], []).append({"job": r["job"], "level": r["zone"], "exposure": r["band"]})
    return {g: [{"course": c, "jobs": jobs} for c, jobs in courses.items()] for g, courses in out.items()}


def main():
    read = lambda path: json.loads((DATA / path).read_text(encoding="utf-8"))
    source = read("processed/programmes.json")
    jobs = {r["job"]: r for r in read("jobs-ai/subjects.json")["rows"]}
    rows = read("jobs-ai/courses.json")["rows"]
    try:
        families, matches = build(source["programmes"], jobs, {r["course"] for r in rows})
        after = degrees(rows, {p["group"] for p in source["programmes"]})
    except Stop as stop:
        print(f"Stopped: {stop}")
        return 1
    meta = {"status": "draft", "groups": GROUPS, "session": source["meta"]["session"],
            "note": "Drafted with AI help from programme names and field codes. A judgement, not official. "
                    "Job list and level: US (O*NET). AI exposure: ILO 2025, through ai-jobs."}
    for name, body in (("job_families", {"families": families}), ("job_matches", {"matches": matches}),
                       ("degrees", {"degrees": after})):
        text = json.dumps({"meta": meta, **body}, ensure_ascii=False, indent=1)
        (DATA / "processed" / f"{name}.json").write_text(text + "\n", encoding="utf-8")
    labels = Counter(FAMILIES[f][0] for f in matches.values())
    print(f"{len(matches)} programmes in {len(families)} families: {dict(labels)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
