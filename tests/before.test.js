// Tests for the Form 6 school list and its filters.   node --test tests/before.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findSchools, homeState } from "../app/before.js";

const { schools, subjects, meta } = JSON.parse(readFileSync(new URL("../data/processed/form6_schools.json", import.meta.url)));
const aid = JSON.parse(readFileSync(new URL("../data/processed/aid.json", import.meta.url)));
const states = [...new Set(schools.map((s) => s.state))];

test("568 schools in 16 states and territories, each once, with known streams and subjects", () => {
  assert.equal(schools.length, 568);
  assert.equal(new Set(schools.map((s) => s.code)).size, 568);
  assert.equal(states.length, 16);
  assert.match(meta.source, /^https:\/\/sst6\.moe\.gov\.my/);
  for (const s of schools) {
    assert.ok(s.name && Object.keys(s.streams).length, s.code);
    assert.match(s.post, /^(\d{5})?$/);
    for (const [id, codes] of Object.entries(s.streams)) {
      assert.ok(["science", "social", "religious"].includes(id));
      assert.ok(codes.length && codes.every((c) => subjects[c]), s.name);
    }
  }
});

test("the filters agree with a separate count, and the states add up", () => {
  assert.equal(states.reduce((n, state) => n + findSchools(schools, { state }).length, 0), 568);
  for (const state of states) for (const stream of ["science", "social", "religious"]) for (const subject of ["", "PHY", "EKO", "SYA"]) {
    let n = 0;
    for (const s of schools) if (s.state === state && s.streams[stream] && (!subject || s.streams[stream].includes(subject))) n++;
    assert.equal(findSchools(schools, { state, stream, subject }).length, n);
  }
  assert.equal(findSchools(schools, { state: "Selangor", district: "Petaling Utama" }).every((s) => s.district === "Petaling Utama"), true);
});

test("every state in the Money tab is a state in the school list", () => {
  for (const { state } of aid.states) assert.ok(states.includes(homeState(state)), state);
});
