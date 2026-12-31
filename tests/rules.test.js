// Hand-worked students, checked against rules read from the official guide.
//   node --test tests/rules.test.js
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { check, entryFor, GRADES } from "../app/rules.js";

const load = (name) => JSON.parse(readFileSync(new URL(`../data/processed/${name}`, import.meta.url)));
const { rules } = load("rules.json");
const { general } = load("general_rules.json");

const BM = "bahasa-melayu", BI = "bahasa-inggeris", SEJ = "sejarah", MM = "matematik", AM = "matematik-tambahan";
const FIZ = "fizik", KIM = "kimia", BIO = "biologi", PI = "pendidikan-islam", SC = "sains", ST = "sains-tambahan";
const ask = (code, grades, category = "A") => check(grades, entryFor(rules, code, category), general);
const one = (rule, grades, extra = {}) =>
  check(grades, { general: "g", status: "parsed", rule, ...extra }, { g: { rule: [] } });
const list = (n, min, from, more = {}) => ({ n, min, from, ...more });

test("a subject is not used twice, whatever the order", () => {
  const rule = [[[list(1, "B", [[MM, FIZ]])]], [[list(1, "C", [[MM]])]]];
  assert.equal(one(rule, { [MM]: "B", [FIZ]: "B" }), "meets");
  assert.equal(one([...rule].reverse(), { [MM]: "B", [FIZ]: "B" }), "meets");
  assert.equal(one(rule, { [MM]: "B" }), "check"); // the guide does not say it must be a new subject
  assert.equal(one(rule, { [FIZ]: "B" }), "not");
});

test("not counted yet is always obeyed", () => {
  const rule = [[[list(1, "C", [[MM]])]], [[list(1, "C", "any", { uncounted: true })]]];
  assert.equal(one(rule, { [MM]: "A" }), "not");
  assert.equal(one(rule, { [MM]: "A", [SEJ]: "C" }), "meets");
});

test("two subjects from one bullet are unclear", () => {
  const rule = [[[list(2, "C", [[FIZ, KIM], [BIO]])]]];
  assert.equal(one(rule, { [FIZ]: "C", [BIO]: "C" }), "meets");
  assert.equal(one(rule, { [FIZ]: "C", [KIM]: "C" }), "check");
  assert.equal(one([[[list(2, "C", [[FIZ, KIM, BIO]])]]], { [FIZ]: "C", [KIM]: "C" }), "meets");
});

test("any subject, except some", () => {
  const rule = [[[list(1, "C", "any", { uncounted: true, except: [BM] })]]];
  assert.equal(one(rule, { [BM]: "A" }), "not");
  assert.equal(one(rule, { [BM]: "A", [SEJ]: "C" }), "meets");
});

test("ATAU needs one alternative in full", () => {
  const rule = [[[list(1, "C", [[MM]]), list(1, "B", [[SC]])], [list(1, "C", [[AM]])]]];
  assert.equal(one(rule, { [AM]: "C" }), "meets");
  assert.equal(one(rule, { [MM]: "A" }), "not");
  assert.equal(one(rule, { [MM]: "C", [SC]: "B" }), "meets");
});

test("a rule that could not be read says check, unless the general rule fails", () => {
  const strong = { [BM]: "A", [SEJ]: "A", [BI]: "A", [MM]: "A", [AM]: "A", [FIZ]: "A", [KIM]: "A", [BIO]: "A", [PI]: "A" };
  assert.equal(ask("UY0000018", strong, "B"), "check");
  assert.equal(ask("UY0000018", { ...strong, [BM]: "D" }, "B"), "not");
});

test("polytechnic diploma FB4621001: BM E, Sejarah E, C in any three", () => {
  const s = { [BM]: "E", [SEJ]: "E", [MM]: "C", [SC]: "C", [PI]: "C", [BI]: "D" };
  assert.equal(ask("FB4621001", s), "meets");
  assert.equal(ask("FB4621001", { ...s, [PI]: "D" }), "not");
  assert.equal(ask("FB4621001", { ...s, [SEJ]: "G" }), "not");
  // C in BM does not replace a subject: the general rule wants three others
  assert.equal(ask("FB4621001", { ...s, [BM]: "C", [PI]: "D" }), "not");
});

test("community college FC3811005: BM E, Sejarah E, C in any one", () => {
  assert.equal(ask("FC3811005", { [BM]: "E", [SEJ]: "E", [MM]: "C" }), "meets");
  assert.equal(ask("FC3811005", { [BM]: "E", [SEJ]: "E", [MM]: "D" }), "not");
  assert.equal(ask("FC3811005", { [BM]: "C", [SEJ]: "E", [MM]: "D" }), "check"); // may BM count again?
});

test("IIUM Foundation in Pharmacy UY0000005", () => {
  const s = { [BM]: "C", [BI]: "B", [PI]: "B", [SEJ]: "C", [MM]: "B", [AM]: "B", [FIZ]: "B", [KIM]: "B", [BIO]: "B" };
  assert.equal(ask("UY0000005", s), "meets");
  for (const subject of Object.keys(s)) {
    const lower = GRADES[GRADES.indexOf(s[subject]) - 1];
    assert.equal(ask("UY0000005", { ...s, [subject]: lower }), "not", subject);
  }
});

test("UMS Foundation in Agriscience UH0010003: science, then two more", () => {
  const s = { [BM]: "C", [SEJ]: "E", [MM]: "C", [SC]: "C", [PI]: "C", pertanian: "C" };
  assert.equal(ask("UH0010003", s), "meets");
  assert.equal(ask("UH0010003", { ...s, pertanian: "D" }), "not");
  // Pendidikan Islam and Ekonomi share one bullet
  assert.equal(ask("UH0010003", { ...s, pertanian: "D", ekonomi: "C" }), "check");
});

test("UiTM UE0520001: A- in one and B in three of four subjects", () => {
  const s = { [BM]: "C", [SEJ]: "E", [BI]: "B", [MM]: "A-", [AM]: "B", [FIZ]: "B", [KIM]: "B" };
  assert.equal(ask("UE0520001", s), "meets");
  assert.equal(ask("UE0520001", { ...s, [MM]: "B+" }), "not");
  assert.equal(ask("UE0520001", { ...s, [MM]: "B", [KIM]: "A" }), "meets");
});

test("UMT UG4624001: strong science, or a pure science plus two more", () => {
  const s = { [BM]: "C", [SEJ]: "E", [MM]: "C", [BI]: "E", [BIO]: "C", [PI]: "C", geografi: "C" };
  assert.equal(ask("UG4624001", s), "meets");
  const { [BIO]: _, ...noBio } = s;
  assert.equal(ask("UG4624001", { ...noBio, [SC]: "B" }), "not");
  assert.equal(ask("UG4624001", { ...noBio, [SC]: "A", perniagaan: "C+", ekonomi: "C+" }), "meets");
  assert.equal(ask("UG4624001", { ...noBio, [SC]: "A", [PI]: "C+", ekonomi: "C+" }), "not"); // not in the list
});

test("UMPSA UJ4521001: E in Matematik is unclear", () => {
  const s = { [BM]: "C", [SEJ]: "E", [MM]: "C", [FIZ]: "C", [KIM]: "C", [SC]: "C", [AM]: "E", [BI]: "E" };
  assert.equal(ask("UJ4521001", s), "meets");
  assert.equal(ask("UJ4521001", { ...s, [MM]: "E" }), "check");
  assert.equal(ask("UJ4521001", { ...s, [MM]: "G" }), "not");
});

const entries = Object.keys(rules).flatMap((code) =>
  ["A", "B"].map((category) => [`${category} ${code}`, entryFor(rules, code, category)]).filter(([, e]) => e));

test("every rule can be met with top grades, and none with no grades", () => {
  assert.equal(entries.length, 698);
  for (const [name, entry] of entries) {
    if (entry.status === "parsed") {
      const wanted = new Set([BM, SEJ, "x1", "x2", "x3", "x4", "x5", "x6"]);
      for (const point of entry.rule) for (const a of point) for (const c of a)
        if (c.from !== "any") c.from.forEach((bullet) => bullet.slice(0, 5).forEach((s) => wanted.add(s)));
      const grades = Object.fromEntries([...wanted].map((s) => [s, "A+"]));
      assert.equal(check(grades, entry, general), "meets", name);
    }
    if (general[entry.general].rule.length) assert.equal(check({}, entry, general), "not", name);
  }
});

test("a subject named on its own is always needed", () => {
  let tried = 0;
  for (const [name, entry] of entries) {
    if (entry.status !== "parsed" || entry.other_rule) continue;
    const wanted = new Set([BM, SEJ, "x1", "x2", "x3", "x4", "x5", "x6"]);
    for (const point of entry.rule) for (const a of point) for (const c of a)
      if (c.from !== "any") c.from.forEach((b) => b.slice(0, 5).forEach((s) => wanted.add(s)));
    const grades = Object.fromEntries([...wanted].map((s) => [s, "A+"]));
    for (const point of entry.rule) {
      if (point.length !== 1 || !point[0][0].single) continue;
      const { min, from } = point[0][0];
      const subject = from[0][0];
      assert.equal(check({ ...grades, [subject]: min }, entry, general), "meets", `${name} ${subject}`);
      const lower = GRADES[GRADES.indexOf(min) - 1];
      assert.equal(check({ ...grades, [subject]: lower }, entry, general), "not", `${name} ${subject}`);
      tried++;
    }
  }
  assert.ok(tried > 1000);
});
