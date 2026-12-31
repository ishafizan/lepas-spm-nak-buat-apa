// Pure functions behind the dashboard: names, filters, counts, order and rule text.
// No page code here, so that tests/view.test.js can check them.

export const LEVELS = ["diploma", "foundation", "certificate", "degree"];
export const LEVEL_NAMES = {
  diploma: "Diploma", foundation: "Foundation", certificate: "Certificate", degree: "Degree",
};

// The guide writes names in capitals. These stay as they are; small words go to lower case.
const KEEP = new Set(["TESL", "TVET", "STEM", "SAP", "UKM", "KPM", "ITBM", "2D", "3D", "S/4HANA"]);
const SMALL = new Set(["DAN", "DI", "UNTUK", "AND", "IN", "OF"]);
const FIXED = { UITM: "UiTM" };

// The guide marks names with "#" (interview or test) and "Baru" (new). Both become labels.
export const plainName = (name) => name.replace(/\s*#\s*$/, "").replace(/\s+Baru$/, "").trim();

export function tidyName(name) {
  return plainName(name).split(" ").map((word, i) => {
    const bare = word.replace(/[(),#]/g, "");
    if (KEEP.has(bare)) return word;
    if (FIXED[bare]) return word.replace(bare, FIXED[bare]);
    if (i > 0 && SMALL.has(bare)) return word.toLowerCase();
    return word.toLowerCase().replace(/(^|[(\-/])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase());
  }).join(" ");
}

export function labels(p) {
  const out = [];
  if (p.badges.includes("new")) out.push("New");
  if (p.interview) out.push("Interview or test");
  if (p.bumiputera) out.push("Bumiputera only");
  if (/perempuan sahaja/i.test(p.note)) out.push("Women only");
  return out;
}

export const NO_FILTER = {
  group: "", level: "", institution: "", year: "", interview: "", bumiputera: "", family: "", text: "",
};

// year: "A" SPM this year, "B" SPM from an earlier year.  skip: ignore one filter (used by the chart).
export function keep(p, f, matches = {}, skip = "") {
  const yesNo = (want, has) => !want || (want === "yes") === has;
  const on = (key) => key !== skip && f[key];
  if (on("group") && p.group !== f.group) return false;
  if (on("level") && p.level !== f.level) return false;
  if (on("institution") && p.institution !== f.institution) return false;
  if (on("year") && !p.categories.includes(f.year)) return false;
  if (on("family") && matches[p.code] !== f.family) return false;
  if (!yesNo(on("interview"), p.interview) || !yesNo(on("bumiputera"), p.bumiputera)) return false;
  const typed = wordsOf(f.text);
  return typed.every((t) => p.words.some((w) => w.startsWith(t)));
}

const wordsOf = (text) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// Everyday words that are not in any programme name: found in the English name -> also find it by these
const ALSO = [
  [/information technology/i, "it ict"], [/comput/i, "it ict programming programmer coding software"],
  [/medicine/i, "medical doctor"], [/dent/i, "dentist"], [/pharmac/i, "pharmacist"], [/nursing/i, "nurse"],
  [/\blaw\b/i, "lawyer legal"], [/account/i, "accountant accountancy"], [/education|tesl/i, "teacher teaching"],
  [/culinary|pastry/i, "chef cook cooking baking"], [/aircraft/i, "plane aviation"], [/automotive/i, "car cars"],
  [/town/i, "urban city"], [/real estate/i, "property"], [/beauty|hairdressing/i, "salon"],
  [/syariah|shariah/i, "sharia shariah"], [/quran/i, "koran"], [/sport|fitness/i, "sports fitness"],
];

// Adds the unofficial English name and the words that search looks at. Returns new records.
export function prepare(programmes, english, matches = {}) {
  return programmes.map((p) => {
    // for some programmes the guide shows a sentence about fees where the campus should be
    const campuses = p.campuses.filter((c) => !c.startsWith("Yuran Pengajian"));
    const en = english[plainName(p.name)] ?? null; // null: the guide's own name is English already
    const name = en ?? tidyName(p.name);
    const also = ALSO.filter(([pattern]) => pattern.test(name)).map(([, words]) => words);
    const words = wordsOf([p.code, p.name, name, p.institution, campuses.join(" "), p.group, matches[p.code] ?? "", ...also].join(" "));
    return { ...p, campuses, en, words: [...new Set(words)] };
  });
}

// { group: { diploma: 91, ..., total: 118 } }, in the order of groupNames, zeros included.
export function countGroups(programmes, groupNames) {
  const out = Object.fromEntries(
    groupNames.map((g) => [g, { ...Object.fromEntries(LEVELS.map((l) => [l, 0])), total: 0 }]));
  for (const p of programmes) { out[p.group][p.level]++; out[p.group].total++; }
  return out;
}

export function sortBy(programmes, key, down = false) {
  const value = {
    name: (p) => tidyName(p.name), institution: (p) => p.institution,
    level: (p) => LEVELS.indexOf(p.level), length: (p) => (p.length_unit === "year" ? p.length * 2 : p.length),
    merit: (p) => p.merit,
  }[key];
  const compare = (a, b) => (typeof a === "string" ? a.localeCompare(b) : a - b);
  return [...programmes].sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return (x === null) - (y === null); // missing values always last
    return (down ? -1 : 1) * compare(x, y) || tidyName(a.name).localeCompare(tidyName(b.name));
  });
}

export const lengthText = (p) => `${p.length} ${p.length_unit}${p.length === 1 ? "" : "s"}`;

// One numbered point of the official rule, as alternatives (ATAU), each a list of
// { text } and { bullets } parts. The wording itself is never changed.
export function ruleParts(point) {
  const alternatives = point.split(/ ATAU (?=Mendapat )/);
  return alternatives.map((alternative) =>
    alternative.split(/\{([^}]*)\}/).map((part, i) =>
      i % 2 ? { bullets: part.split(" ; ").map((b) => b.trim()) } : { text: part.trim() })
      .filter((part) => part.bullets || part.text));
}
