// Tests for app/view.js, against the real data.   node --test tests/view.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as v from "../app/view.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../data/processed/${f}.json`, import.meta.url)));
const { rules } = read("rules");
const { matches } = read("job_matches");
const { families } = read("job_families");
const { names } = read("names_en");
const programmes = v.prepare(read("programmes").programmes, names, matches);
const groups = read("groups").groups.map((g) => g.group);
const pick = (f, skip) => programmes.filter((p) => v.keep(p, { ...v.NO_FILTER, ...f }, matches, skip));

test("no filter keeps everything, and the chart adds up to it", () => {
  assert.equal(pick({}).length, programmes.length);
  const counts = v.countGroups(programmes, groups);
  let all = 0;
  for (const g of groups) {
    assert.equal(counts[g].total, v.LEVELS.reduce((n, l) => n + counts[g][l], 0));
    all += counts[g].total;
  }
  assert.equal(all, programmes.length);
});

test("every filter combination counts the same as a separate count", () => {
  const options = {
    group: ["", ...groups], level: ["", ...v.LEVELS], year: ["", "A", "B"],
    interview: ["", "yes", "no"], bumiputera: ["", "yes", "no"],
    institution: ["", ...new Set(programmes.map((p) => p.institution))],
  };
  // count once by bucket, then add up the buckets each combination should hold
  const buckets = new Map();
  for (const p of programmes) {
    const key = [p.group, p.level, p.categories.join(""), p.interview ? "yes" : "no", p.bumiputera ? "yes" : "no", p.institution];
    const k = JSON.stringify(key);
    buckets.set(k, { key, n: (buckets.get(k)?.n ?? 0) + 1 });
  }
  let tried = 0;
  for (const group of options.group) for (const level of options.level) for (const year of options.year)
    for (const interview of options.interview) for (const bumiputera of options.bumiputera)
      for (const institution of options.institution) {
        const want = [group, level, year, interview, bumiputera, institution];
        let expected = 0;
        for (const { key, n } of buckets.values())
          if (want.every((w, i) => !w || (i === 2 ? key[2].includes(w) : key[i] === w))) expected += n;
        assert.equal(pick({ group, level, year, interview, bumiputera, institution }).length, expected);
        tried++;
      }
  assert.equal(tried, 10 * 5 * 3 * 3 * 3 * options.institution.length);
});

test("the chart ignores only the group filter", () => {
  assert.equal(pick({ group: "Health", level: "diploma" }, "group").length, pick({ level: "diploma" }).length);
});

test("search finds a code, and words in any order", () => {
  assert.deepEqual(pick({ text: "fb4525003" }).map((p) => p.code), ["FB4525003"]);
  assert.ok(pick({ text: "politeknik elektrik" }).length > 3);
  assert.equal(pick({ text: "zzz" }).length, 0);
});

test("search works in English, in any order, and with everyday words", () => {
  const all = (text) => pick({ text });
  const electrical = all("electrical engineering");
  assert.ok(electrical.length >= 14, String(electrical.length));
  assert.deepEqual(all("engineering electrical").map((p) => p.code), electrical.map((p) => p.code));
  assert.ok(programmes.filter((p) => /KEJURUTERAAN ELEKTRIK/.test(p.name)).every((p) => electrical.includes(p)));
  for (const [typed, malay] of [["accounting", /PERAKAUNAN/], ["nurse", /KEJURURAWATAN/], ["law", /UNDANG/], ["IT", /TEKNOLOGI MAKLUMAT/], ["doctor", /ASASI PERUBATAN/]])
    assert.ok(all(typed).some((p) => malay.test(p.name)), typed);
  assert.ok(all("IT").length < 60, "IT must not match every university");
});

test("every Malay name has an English one, and no English name is left over", () => {
  const plain = new Set(programmes.map((p) => v.plainName(p.name)));
  for (const p of programmes) assert.ok(p.en || / IN /.test(p.name), p.name);
  for (const name of Object.keys(names)) assert.ok(plain.has(name), name);
});

test("tidy names change only the case and the two marks", () => {
  for (const p of programmes) {
    const tidy = v.tidyName(p.name);
    assert.equal(tidy.toUpperCase(), v.plainName(p.name).toUpperCase());
    assert.ok(!/#|Baru$/.test(tidy), tidy);
  }
  assert.equal(v.tidyName("DIPLOMA KEJURUTERAAN ELEKTRONIK (KAWALAN AUTOMASI)"), "Diploma Kejuruteraan Elektronik (Kawalan Automasi)");
  assert.equal(v.tidyName("ASASI UNDANG-UNDANG (UITM)"), "Asasi Undang-Undang (UiTM)");
  assert.equal(v.tidyName("ASASI TESL #"), "Asasi TESL");
});

test("the marks in the names agree with the labels", () => {
  for (const p of programmes) {
    assert.equal(p.name.includes("#"), v.labels(p).includes("Interview or test"), p.code);
    assert.equal(/\bBaru\b/.test(p.name), v.labels(p).includes("New"), p.code);
  }
});

test("missing merit comes last in both directions", () => {
  for (const down of [false, true]) {
    const merits = v.sortBy(programmes, "merit", down).map((p) => p.merit);
    const first = merits.indexOf(null);
    assert.ok(merits.slice(first).every((m) => m === null));
    const given = merits.slice(0, first);
    assert.deepEqual(given, [...given].sort((a, b) => (down ? b - a : a - b)));
  }
});

test("no word of an official rule is lost on the page", () => {
  const squash = (s) => s.replace(/[\s;{}]+/g, "");
  for (const [code, r] of Object.entries(rules)) for (const entry of Object.values(r)) {
    if (typeof entry === "string") continue;
    for (const point of entry.official) {
      const shown = v.ruleParts(point).map((alt) =>
        alt.map((part) => part.text ?? part.bullets.join("")).join("")).join("ATAU");
      assert.equal(squash(shown), squash(point), code);
    }
  }
});

test("every family on the page lists the programmes that point to it", () => {
  const total = families.reduce((n, f) => n + pick({ family: f.family }).length, 0);
  assert.equal(total, Object.keys(matches).length);
});
