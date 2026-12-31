// The UPU score against the ministry's own calculator, for 50 made-up students.   node --test tests/score.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { APPLIED, ARTS, PURE, streamOf, upuScore, VOCATIONAL } from "../app/score.js";

const { students } = JSON.parse(readFileSync(new URL("official_scores.json", import.meta.url)));
const known = new Set(JSON.parse(readFileSync(new URL("../data/processed/spm_subjects.json", import.meta.url))).subjects.map((s) => s.key));

test("the score equals the official calculator's for every simulated student", () => {
  assert.equal(students.length, 50);
  assert.deepEqual([...new Set(students.map((s) => s.stream))].sort(), ["KSI", "STEMA", "STEMB", "STEMC"]);
  for (const s of students) {
    const mine = upuScore(s.grades);
    assert.equal(mine.stream, s.stream);
    assert.ok(Math.abs(mine.low - s.official) <= 0.011, `${s.kind}: ${mine.low} is not ${s.official}`);
  }
});

test("every subject is in one group, and is a subject of the guide", () => {
  const all = [...PURE, ...APPLIED, ...VOCATIONAL, ...ARTS];
  assert.equal(new Set(all).size, all.length);
  for (const s of all) assert.ok(known.has(s), s);
});

test("the stream follows the circular's definitions", () => {
  assert.equal(streamOf(PURE), "STEMA");
  assert.equal(streamOf(["fizik", "kimia", "matematik-tambahan", "ekonomi"]), "STEMB");
  assert.equal(streamOf(["fizik", "kimia", "biologi"]), "KSI");
  assert.equal(streamOf(["reka-cipta", "sains-komputer"]), "STEMC");
  assert.equal(streamOf(["reka-cipta", "ekonomi"]), "KSI");
  assert.equal(streamOf(["pembinaan-domestik"]), "STEMC");
});
