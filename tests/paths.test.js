// Tests for app/paths.js, with made-up students and the real rules.   node --test tests/paths.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { byFamily, byField, evaluate, generalFoundations, jobMix, open, routes, timeRange } from "../app/paths.js";
import { check, entryFor, GRADES } from "../app/rules.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../data/processed/${f}.json`, import.meta.url)));
const { programmes } = read("programmes");
const { rules } = read("rules");
const { general } = read("general_rules");
const { matches } = read("job_matches");
const { families } = read("job_families");
const { subjects } = read("spm_subjects");
const fields = [...new Set(programmes.map((p) => p.group))];

const science = { "bahasa-melayu": "B", "bahasa-inggeris": "C+", sejarah: "C", matematik: "B", "matematik-tambahan": "C",
  fizik: "C", kimia: "C", biologi: "C+", "pendidikan-islam": "B+" };
const arts = { "bahasa-melayu": "C", "bahasa-inggeris": "D", sejarah: "D", matematik: "D", sains: "D", "pendidikan-moral": "C", perniagaan: "C", ekonomi: "D" };
const run = (grades, answers = {}) => evaluate(programmes, rules, general, grades, { year: "A", bumiputera: "", ...answers });
const count = (results, answer) => results.filter((r) => r.answer === answer).length;

test("the answers are the rule checker's own, for every programme", () => {
  for (const grades of [science, arts]) for (const year of ["A", "B"])
    for (const { p, answer } of run(grades, { year })) {
      const entry = entryFor(rules, p.code, year);
      assert.equal(answer, entry ? check(grades, entry, general) : "closed", p.code);
    }
});

test("Bumiputera-only programmes are closed only for a clear no", () => {
  const reserved = programmes.filter((p) => p.bumiputera).length;
  assert.equal(count(run(science), "closed"), 0);
  assert.equal(count(run(science, { bumiputera: "yes" }), "closed"), 0);
  assert.equal(count(run(science, { bumiputera: "no" }), "closed"), reserved);
});

test("programmes that do not take earlier SPM years are closed for them", () => {
  assert.equal(count(run(science, { year: "B" }), "closed"), programmes.filter((p) => !p.categories.includes("B")).length);
});

test("field and route counts add up to the total", () => {
  for (const grades of [science, arts]) {
    const results = run(grades), counts = byField(results, fields);
    let meets = 0, checks = 0;
    for (const f of fields) {
      const r = routes(results, f);
      assert.equal(r.reduce((n, x) => n + x.meets, 0), counts[f].meets);
      assert.equal(r.reduce((n, x) => n + x.check, 0), counts[f].check);
      meets += counts[f].meets; checks += counts[f].check;
    }
    assert.equal(meets, count(results, "meets"));
    assert.equal(checks, count(results, "check"));
    assert.equal(open(results).length, meets + checks);
  }
});

test("job families hold every open engineering certificate and diploma once", () => {
  const here = open(run(science)).filter((r) => r.p.group === "Engineering & building" && ["diploma", "certificate"].includes(r.p.level));
  const listed = byFamily(here, families, matches).flatMap((f) => f.results.map((r) => r.p.code));
  assert.deepEqual([...listed].sort(), here.map((r) => r.p.code).sort());
});

test("all A+ opens at least as much as any other student gets, and all G opens almost nothing", () => {
  const same = (g) => Object.fromEntries(Object.keys(science).map((s) => [s, g]));
  let last = -1;
  for (const g of GRADES) {
    const n = open(run(same(g))).length;
    assert.ok(n >= last, g);
    last = n;
  }
  assert.ok(open(run(science)).length <= last);
});

test("time is taken from the guide, units kept apart", () => {
  assert.equal(timeRange([{ length: 5, length_unit: "semester" }, { length: 8, length_unit: "semester" }]), "5 to 8 semesters");
  assert.equal(timeRange([{ length: 2, length_unit: "semester" }, { length: 1, length_unit: "year" }]), "2 semesters, or 1 year");
});

test("every subject the form offers up front exists in the guide", () => {
  const page = readFileSync(new URL("../app/results.js", import.meta.url), "utf8");
  const listed = [...page.matchAll(/(?:CORE|COMMON) = \[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]));
  assert.ok(listed.length > 12);
  const known = new Set(subjects.map((s) => s.key));
  for (const key of listed) assert.ok(known.has(key), key);
});

test("the field strips count every degree-level job once", () => {
  const { degrees } = read("degrees");
  for (const [field, courses] of Object.entries(degrees)) {
    const mix = jobMix(courses);
    assert.equal(mix.total, new Set(courses.flatMap((c) => c.jobs.map((j) => j.job))).size, field);
    assert.equal(Object.values(mix.bands).reduce((a, b) => a + b, 0), mix.total);
  }
  assert.equal(jobMix(undefined), null);
});

test("every field has a plain description, and every id the scripts use is on the page", () => {
  const page = readFileSync(new URL("../app/results.js", import.meta.url), "utf8");
  for (const f of fields) assert.ok(page.includes(`"${f}":`) || page.includes(`  ${f}:`), f);
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const scripts = ["results", "dashboard", "main"].map((n) => readFileSync(new URL(`../app/${n}.js`, import.meta.url), "utf8")).join("");
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, "an id is used twice");
  for (const [, id] of scripts.matchAll(/\$\("([\w-]+)"\)/g)) assert.ok(ids.includes(id), id);
});

test("all fields together equal the fields one by one, and general foundations are real foundations", () => {
  for (const grades of [science, arts]) {
    const results = run(grades);
    const all = routes(results, "").reduce((n, r) => n + r.results.length, 0);
    assert.equal(all, open(results).length);
    assert.equal(all, fields.flatMap((f) => routes(results, f)).reduce((n, r) => n + r.results.length, 0));
    for (const { p, answer } of generalFoundations(results)) {
      assert.equal(p.level, "foundation");
      assert.ok(["meets", "check"].includes(answer));
    }
  }
});
