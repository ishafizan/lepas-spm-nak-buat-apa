// Tests for course fees.   node --test tests/fees.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { feeOf, feeRows, feeText } from "../app/fees.js";
import { prepare } from "../app/view.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../data/processed/${f}.json`, import.meta.url)));
const { fees, meta } = read("fees"), { programmes } = read("programmes");
const byCode = (code) => programmes.find((p) => p.code === code);

test("every fee record has an official source and is used, and no programme fits two", () => {
  for (const f of fees) {
    assert.match(f.source, /^https:\/\/[a-z.]*(edu\.my|gov\.my|ukm\.my)\//, f.id);
    assert.ok(["in", "out", "ask"].includes(f.hostel) && f.note.length > 20, f.id);
    // the note must say what period the money is for, unless the institution pays
    assert.ok(f.free || /semester|one-year/.test(f.note), `${f.id}: per what?`);
    assert.ok(programmes.some((p) => feeOf(p, [f])), `${f.id} fits nothing`);
  }
  for (const p of programmes) assert.ok(fees.filter((f) => feeOf(p, [f])).length <= 1, p.code);
  assert.match(meta.bka.source, /iium\.edu\.my/);
});

test("the sums on the pages add up", () => {
  const f = Object.fromEntries(fees.map((x) => [x.id, x]));
  assert.equal(208 + 200 + 290, f["uitm-foundation"].first);
  assert.equal(208 + 200 + 340, f["uitm-diploma"].first);
  assert.equal(208 + 200 + 390, f["uitm-degree"].first);
  assert.deepEqual([580 + 3 * 850, 660 + 3 * 850], f.iium.total);
  assert.equal(1405 + 745, f["unisza-medicine"].total);
  assert.equal(1305 + 645, f["unisza-social"].total);
  assert.equal(170 + 170 + 50 + 250, f["unisza-computing"].once);
  assert.deepEqual([300, 400].map((t) => t + 150 + 50 + 30 + 30 + 25 + 50 + 200), f["unisza-computing"].each);
  assert.equal(1629 + 5 * 1029, f.upsi.total);
  assert.equal(680 + 1640 + 1260 + 500, f.uthm.total);
  assert.equal(f.uthm.total + 3822, f.uthm.with_hostel);
  assert.equal(914 + 1200 + 4 * 974, f.utem.total);
  assert.equal(224 + 5 * 504, 2744);
  assert.equal(600 + 2 * 1430, f.usim.total);
  assert.equal(1495 + 830, f.ukm.total);
  assert.equal(875 + 900 + 900, f["um-islamic"].total);
  assert.equal(700 + 1200 + 1000, f.um.total);
});

test("UiTM totals: 5 and 6 semester diplomas, and a foundation", () => {
  const uitm = (level, length) => feeOf(programmes.find((p) => p.institution === "Universiti Teknologi Mara" && p.level === level && p.length === length), fees);
  assert.deepEqual(uitm("diploma", 5).total, [2908, 2908]);
  assert.deepEqual(uitm("diploma", 6).total, [3448, 3448]);
  assert.deepEqual(uitm("foundation", 2).total, [1188, 1188]);
  assert.equal(feeText(uitm("diploma", 5)), "about RM2,910 for the whole programme (5 semesters), without the hostel");
});

test("programmes that are not on a fee page say so", () => {
  assert.equal(feeOf(byCode("UJ4545001"), fees), null); // UMPSA industrial science: its row was not read
  assert.equal(feeOf(byCode("UC4340001"), fees), null); // UTeM e-commerce: the table gives technical courses
  assert.equal(feeOf(byCode("UM0010001"), fees), null);
  assert.match(feeText(null), /not confirmed/);
  const { rows, missing } = feeRows(programmes, fees);
  assert.equal(rows.reduce((n, r) => n + r.programmes.length, 0) + missing.length, 363);
  // certificates, diplomas and foundations of one institution are separate rows
  assert.equal(new Set(rows.map((r) => `${r.fee.id} ${r.level}`)).size, rows.length);
  for (const r of rows) assert.ok(r.programmes.every((p) => p.level === r.level));
  const poly = rows.find((r) => r.institution === "Politeknik" && r.level === "diploma");
  assert.equal(feeText(poly.fee), "about RM600 to RM1,200 for the whole programme (3 to 6 semesters), without the hostel");
  console.log(`fees confirmed for ${363 - missing.length} of 363`);
});

test("the guide's sentence about fees is never shown as a campus", () => {
  assert.equal(programmes.filter((p) => p.campuses.some((c) => c.startsWith("Yuran"))).length, 18);
  assert.ok(prepare(programmes, {}).every((p) => p.campuses.every((c) => !c.startsWith("Yuran"))));
});
