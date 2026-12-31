// Turns a student's grades into results by field and route. No page code here.
// Meeting the minimum is not an offer.
import { check, entryFor } from "./rules.js";
import { LEVELS } from "./view.js";

// answers: year "A" (SPM this year) or "B" (earlier), bumiputera "yes", "no" or "" (not said)
// Returns one record per programme: { p, answer }, answer = meets, check, not or closed.
//   closed  the programme does not take this student at all: wrong SPM year, or Bumiputera only
export function evaluate(programmes, rules, general, grades, { year, bumiputera }) {
  return programmes.map((p) => {
    const entry = entryFor(rules, p.code, year);
    if (!entry || (p.bumiputera && bumiputera === "no")) return { p, answer: "closed" };
    return { p, answer: check(grades, entry, general) };
  });
}

export const open = (results) => results.filter((r) => r.answer === "meets" || r.answer === "check");

// { field: { meets, check, all } }
export function byField(results, fields) {
  const out = Object.fromEntries(fields.map((f) => [f, { meets: 0, check: 0, all: 0 }]));
  for (const { p, answer } of results) {
    out[p.group].all++;
    if (answer === "meets" || answer === "check") out[p.group][answer]++;
  }
  return out;
}

// The routes in one field ("" for all): [{ level, results, meets, check, time }], only those with something open.
export function routes(results, field) {
  const here = open(results).filter((r) => !field || r.p.group === field);
  return LEVELS.map((level) => {
    const mine = here.filter((r) => r.p.level === level);
    return { level, results: mine, meets: mine.filter((r) => r.answer === "meets").length,
      check: mine.filter((r) => r.answer === "check").length, time: timeRange(mine.map((r) => r.p)) };
  }).filter((route) => route.results.length);
}

// Foundations that are not tied to one field, such as Asasi Sains. They can lead into several.
export const generalFoundations = (results) =>
  open(results).filter((r) => r.p.group === "General foundation" && r.p.level === "foundation");

// Length from the guide. Semesters and years are not mixed or converted.
export function timeRange(programmes) {
  const parts = ["semester", "year"].map((unit) => {
    const n = programmes.filter((p) => p.length_unit === unit).map((p) => p.length);
    if (!n.length) return "";
    const [low, high] = [Math.min(...n), Math.max(...n)];
    return `${low === high ? low : `${low} to ${high}`} ${unit}${high === 1 ? "" : "s"}`;
  }).filter(Boolean);
  return parts.join(", or ");
}

// Degree-level jobs in one field by exposure, each job once: { total, bands: { High: 13, ... } }, or null.
export function jobMix(courses) {
  if (!courses?.length) return null;
  const jobs = new Map(courses.flatMap((c) => c.jobs.map((j) => [j.job, j.exposure])));
  const bands = {};
  for (const band of jobs.values()) bands[band] = (bands[band] ?? 0) + 1;
  return { total: jobs.size, bands };
}

// Engineering programmes by job family: [{ family, results }], biggest first.
export function byFamily(results, families, matches) {
  return families.map((family) => ({ family, results: results.filter((r) => matches[r.p.code] === family.family) }))
    .filter((f) => f.results.length)
    .sort((a, b) => b.results.length - a.results.length || a.family.family.localeCompare(b.family.family));
}
