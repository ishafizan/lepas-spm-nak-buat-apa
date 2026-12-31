// Tests for the map, distances and finding the state.   node --test tests/geo.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { km, nearest, project, stateAt } from "../app/geo.js";
import { byHigh, outlook } from "../app/outlook.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../data/processed/${f}.json`, import.meta.url)));
const places = read("places"), { schools } = read("form6_schools"), routes = read("school_routes");
const list = schools.map((s) => ({ at: places.schools[s.code].at, state: s.state }));

test("every school and college has a point in Malaysia, and a safe link", () => {
  assert.equal(Object.keys(places.schools).length, 568);
  for (const { at, phone } of Object.values(places.schools)) {
    assert.ok(at[0] > 99.6 && at[0] < 119.4 && at[1] > 0.8 && at[1] < 7.5);
    assert.match(phone, /^(0\d{1,2}-\d{6,8})?$/);
  }
  assert.equal(Object.values(places.schools).filter((s) => s.about).length, 1);
  for (const c of routes.matriculation.colleges) assert.match(places.colleges[c.name].site, /matrik\.edu\.my$|^https:\/\/www\.mara\.gov\.my$/);
});

test("the state found from a school's point is the school's state", () => {
  const wrong = schools.filter((s) => stateAt(places.schools[s.code].at, places.states, list) !== s.state).map((s) => s.name);
  console.log("other side of a simplified border:", wrong);
  assert.ok(wrong.length <= 6, wrong.join(", "));
});

test("well-known places", () => {
  const at = (lon, lat) => stateAt([lon, lat], places.states, list);
  assert.equal(at(101.6942, 3.1466), "Kuala Lumpur"); // Dataran Merdeka
  assert.equal(at(101.5183, 3.0733), "Selangor"); // Shah Alam
  assert.equal(at(100.3288, 5.4141), "Penang"); // George Town
  assert.equal(at(116.0735, 5.9804), "Sabah"); // Kota Kinabalu
  assert.equal(at(110.3593, 1.5533), "Sarawak"); // Kuching
  assert.equal(at(103.7414, 1.4927), "Johor"); // Johor Bahru
  assert.equal(at(101.6964, 2.9264), "Putrajaya");
  assert.equal(at(-0.1276, 51.5072), ""); // London
  assert.equal(at(100.5018, 13.7563), ""); // Bangkok
  const kl = [101.6942, 3.1466], jb = [103.7414, 1.4927];
  assert.ok(Math.abs(km(kl, jb) - 293) < 5);
  assert.equal(nearest(kl, list, 3).length, 3);
  assert.ok(project([110, 2])[0] > project([104.5, 2])[0]);
});

test("the job counts match a separate count", () => {
  const { degrees } = read("degrees");
  for (const courses of Object.values(degrees)) {
    const jobs = courses.flatMap((c) => c.jobs), o = outlook(jobs), names = new Set(jobs.map((j) => j.job));
    assert.equal(o.total, names.size);
    assert.equal(o.high.length + o.moderate.length + o.low.length, names.size);
    if (o.lean === "low") assert.ok(o.low.length > o.total / 2);
  }
  assert.deepEqual(byHigh({ a: { total: 4, bands: { High: 1 } }, b: { total: 2, bands: { High: 2 } }, c: null }).map((x) => x.field), ["b", "a"]);
});
