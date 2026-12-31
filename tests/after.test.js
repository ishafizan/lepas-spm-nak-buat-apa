// Tests for the UPU score, matriculation, Form 6 and aid.   node --test tests/after.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { aidFor, form6, matriculation } from "../app/after.js";
import { compare, upuScore } from "../app/score.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../data/processed/${f}.json`, import.meta.url)));
const { matriculation: m, form6: f6 } = read("school_routes");
const { aid, states } = read("aid");
const known = new Set(read("spm_subjects").subjects.map((s) => s.key));
const me = { year: "A", bumiputera: "", income: "" };
const g = (text) => Object.fromEntries(text.split(" ").map((x) => x.split(":")));

// The four worked examples in the ministry's circular (2026/2027, appendix A to D).
const STEM_A = g("bahasa-melayu:A+ bahasa-inggeris:A pendidikan-islam:A+ sejarah:A+ matematik:A+ matematik-tambahan:A fizik:A+ kimia:A biologi:A-");
// The circular's table gives Bahasa Melayu A+ here, but its own sum uses 16, which is an A.
const STEM_B = g("bahasa-melayu:A bahasa-inggeris:B pendidikan-moral:A- sejarah:A+ matematik:A- matematik-tambahan:B fizik:A- kimia:A- lukisan-kejuruteraan:A pengajian-kejuruteraan-awam:A+");
const STEM_C = g("bahasa-melayu:A bahasa-inggeris:B pendidikan-islam:A sejarah:A- matematik:B+ sains:A+ produksi-reka-tanda:A-");
const ARTS = g("bahasa-melayu:A bahasa-inggeris:B pendidikan-islam:B sejarah:A+ matematik:A- sains:B ekonomi:A- prinsip-perakaunan:A+");

test("the score gives the ministry's own answer in its four examples", () => {
  for (const [grades, academic] of [[STEM_A, 86.24], [STEM_B, 76.87], [STEM_C, 69.37], [ARTS, 72.51]]) {
    const { low, high } = upuScore(grades);
    assert.ok(Math.abs(low - academic) < 0.02, `${low} is not ${academic}`);
    assert.equal(high, low + 10);
  }
});

test("the score runs from 0 to 100, and never falls when a grade improves", () => {
  const order = ["G", "E", "D", "C", "C+", "B", "B+", "A-", "A", "A+"];
  const all = (v) => Object.fromEntries(Object.keys(STEM_A).map((k) => [k, v]));
  assert.equal(upuScore(all("G")).low, 0);
  assert.ok(Math.abs(upuScore(all("A+")).high - 100) < 1e-9);
  for (const student of [STEM_A, STEM_B, STEM_C, ARTS]) for (const s of Object.keys(student)) for (let i = 1; i < order.length; i++)
    assert.ok(upuScore({ ...student, [s]: order[i] }).low >= upuScore({ ...student, [s]: order[i - 1] }).low - 1e-9, s);
});

test("no score without the four main subjects and an elective", () => {
  const { matematik, ...rest } = ARTS;
  assert.equal(upuScore(rest), null);
  assert.equal(upuScore(g("bahasa-melayu:A bahasa-inggeris:A sejarah:A matematik:A pendidikan-islam:A sains:A")), null);
});

test("above, near and below an average", () => {
  const s = { low: 60, high: 70 };
  assert.deepEqual([60, 60.1, 70, 70.1, null].map((a) => compare(s, a)), ["above", "near", "near", "below", ""]);
  assert.equal(compare(null, 50), "");
});

test("every subject named in the data exists, and every entry has a source and a date", () => {
  const names = [...m.streams.flatMap((s) => s.rule.flatMap((c) => [...(c.from === "any" ? [] : c.from.flat()), ...(c.except ?? [])])),
    ...f6.streams.flatMap((s) => s.groups.flat()), ...aid.flatMap((a) => a.ways.flatMap((w) => (w.named ?? []).flatMap(([s]) => [s].flat())))];
  for (const n of names) assert.ok(known.has(n), n);
  for (const a of aid) {
    assert.match(a.source, /^https:/, a.id);
    assert.match(a.checked, /^2026-12-3[01]$/);
    assert.ok(["scholarship", "convertible loan", "loan", "sponsorship"].includes(a.type), a.id);
  }
  assert.equal(new Set(aid.map((a) => a.id)).size, aid.length);
  assert.equal(states.length, 14);
});

const minimum = g("bahasa-melayu:C bahasa-inggeris:C sejarah:E matematik:B matematik-tambahan:C kimia:C fizik:C");
const answer = (list, id) => list.find((s) => s.id === id).answer;

test("matriculation science: the exact minimum passes, one grade lower in any subject fails", () => {
  assert.equal(answer(matriculation(m.streams, minimum, me), "science"), "meets");
  const lower = { "bahasa-melayu": "D", "bahasa-inggeris": "D", sejarah: "G", matematik: "C+", "matematik-tambahan": "D", kimia: "D", fizik: "D" };
  for (const [s, v] of Object.entries(lower)) assert.equal(answer(matriculation(m.streams, { ...minimum, [s]: v }, me), "science"), "not", s);
});

test("matriculation engineering needs one more subject, and Kimia in two places is a check", () => {
  assert.equal(answer(matriculation(m.streams, minimum, me), "engineering"), "check");
  assert.equal(answer(matriculation(m.streams, { ...minimum, biologi: "C" }, me), "engineering"), "meets");
});

test("matriculation accounting needs three more credits", () => {
  const two = g("bahasa-melayu:C bahasa-inggeris:C sejarah:E matematik:C ekonomi:C perniagaan:C");
  assert.equal(answer(matriculation(m.streams, two, me), "accounting"), "not");
  assert.equal(answer(matriculation(m.streams, { ...two, geografi: "C" }, me), "accounting"), "meets");
});

test("matriculation closes for earlier years, and professional accounting for a clear no", () => {
  assert.ok(matriculation(m.streams, STEM_A, { ...me, year: "B" }).every((s) => s.answer === "closed"));
  assert.equal(answer(matriculation(m.streams, STEM_A, { ...me, bumiputera: "no" }), "professional"), "closed");
  assert.equal(answer(matriculation(m.streams, STEM_A, me), "professional"), "check");
});

test("every stream has a college, and every college a known stream", () => {
  const ids = m.streams.map((s) => s.id);
  for (const s of m.streams) assert.ok(m.colleges.some((c) => c.streams.includes(s.at ?? s.id)), s.id);
  for (const c of m.colleges) for (const s of c.streams) assert.ok(ids.includes(s));
  const count = (id) => m.colleges.filter((c) => c.streams.includes(id)).length;
  assert.deepEqual(["science", "accounting", "computing", "engineering", "professional"].map(count), [13, 12, 6, 3, 1]);
});

test("Form 6: limits of 18 and 12 units, different groups, and a Malay credit", () => {
  const sci = g("bahasa-melayu:C matematik:C matematik-tambahan:C fizik:C kimia:C");
  assert.equal(answer(form6(f6.streams, sci), "science"), "meets");
  assert.equal(answer(form6(f6.streams, sci), "social"), "not");
  const { kimia, ...pair } = sci; // Matematik and Matematik Tambahan are one group
  assert.equal(answer(form6(f6.streams, pair), "science"), "not");
  assert.equal(answer(form6(f6.streams, { ...sci, "bahasa-melayu": "D" }), "science"), "not");
  const arts = g("bahasa-melayu:B sejarah:B geografi:B"); // 4 + 4 + 4
  assert.equal(answer(form6(f6.streams, arts), "social"), "meets");
  assert.equal(answer(form6(f6.streams, { ...arts, geografi: "C+" }), "social"), "not");
  assert.equal(answer(form6(f6.streams, g("bahasa-melayu:C sejarah:C geografi:A+")), "social"), "check"); // 12 or 13
});

const as = (n, grade, rest = "C") => Object.fromEntries("bahasa-melayu bahasa-inggeris sejarah matematik matematik-tambahan fizik kimia pendidikan-islam biologi".split(" ").map((s, i) => [s, i < n ? grade : rest]));
const got = (grades, extra = {}) => Object.fromEntries(aidFor(aid, grades, { ...me, ...extra }).map((a) => [a.item.id, a.answer]));

test("aid that counts subjects: enough passes, one fewer does not", () => {
  for (const [id, n, grade] of [["bnm", 8, "A"], ["shell", 8, "A"], ["khazanah-global", 8, "A"], ["khazanah-acca", 6, "A"], ["khazanah-equity", 6, "A-"], ["mara-ytp", 6, "A-"], ["jpa-lspm", 9, "A+"], ["petronas", 8, "A"]]) {
    assert.equal(got(as(n, grade))[id], "meets", id);
    assert.equal(got(as(n - 1, grade))[id], "not", id);
  }
  assert.equal(got(as(8, "A-")).bnm, "not");
  assert.equal(got(as(8, "A-")).petronas, "check"); // the page says "8A" and does not say if A- counts
});

test("aid with named subjects, and nothing below a floor", () => {
  assert.equal(got(as(9, "A+"))["jpa-ppn"], "meets");
  assert.equal(got({ ...as(9, "A+"), geografi: "B" })["jpa-ppn"], "not");
  assert.equal(got({ ...as(9, "A"), sejarah: "A-" })["khazanah-global"], "not");
  const low = g("bahasa-melayu:C sejarah:C matematik:C");
  assert.equal(got(low)["jpa-db40"], "meets"); // the skills college route
  assert.equal(got({ ...low, sejarah: "D" })["jpa-db40"], "not");
});

test("year, Bumiputera and income answers close only what they should", () => {
  const top = as(9, "A+");
  assert.equal(got(top, { year: "B" }).bnm, "not");
  assert.equal(got(top, { year: "B" }).ptptn, "meets");
  assert.equal(got(top, { bumiputera: "no" })["mara-ytp"], "not");
  assert.equal(got(top, { income: "high" })["khazanah-equity"], "not");
  assert.equal(got(top, { income: "ekasih" })["ptptn-baek"], "meets");
  assert.equal(got(top, { income: "str" })["ptptn-baek"], "not");
  const family = (income, id) => aidFor(aid, top, { ...me, income }).find((a) => a.item.id === id).family;
  assert.equal(family("", "khazanah-equity"), "ask");
  assert.equal(family("b40", "khazanah-equity"), "yes");
  assert.equal(family("b40", "ysd-tvet"), "ask");
  assert.equal(family("", "bnm"), "");
});
