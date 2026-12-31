// Checks for matriculation, Form 6 and financial aid. No page code here.
// Meeting a minimum is not an offer, and never a promise of money.
import { GRADES, check } from "./rules.js";

const at = (grade, min) => GRADES.indexOf(grade) >= GRADES.indexOf(min);

// ---------- matriculation: one answer per stream ----------
export function matriculation(streams, grades, { year, bumiputera }) {
  return streams.map((s) => {
    if (year === "B" || (s.bumiputera && bumiputera === "no")) return { ...s, answer: "closed" };
    const answer = check(grades, { general: "none", status: "parsed", rule: s.rule.map((c) => [[c]]) }, { none: { rule: [] } });
    return { ...s, answer: answer === "meets" && s.unsure ? "check" : answer };
  });
}

// ---------- Form 6: three credits from different groups, within a number of units ----------
// A = 1, A- = 2 ... C = 6. Sources differ on A+ (0 or 1), so where that decides it, the answer is "check".
const units = (grade, top) => (grade === "A+" ? top : GRADES.length - 1 - GRADES.indexOf(grade));

function lowest(groups, grades, top) {
  const best = groups.map((g) => Math.min(...g.filter((s) => s in grades && at(grades[s], "C")).map((s) => units(grades[s], top))));
  const three = best.filter(Number.isFinite).sort((a, b) => a - b).slice(0, 3);
  return three.length === 3 ? three.reduce((a, b) => a + b) : Infinity;
}

export function form6(streams, grades) {
  const malay = "bahasa-melayu" in grades && at(grades["bahasa-melayu"], "C");
  return streams.map((s) => ({ ...s, answer: !malay ? "not" : lowest(s.groups, grades, 1) <= s.limit ? "meets"
    : lowest(s.groups, grades, 0) <= s.limit ? "check" : "not" }));
}

// ---------- aid ----------
export const countAt = (grades, min) => Object.values(grades).filter((g) => at(g, min)).length;

function wayAnswer(way, grades) {
  const has = ([subject, min]) => [subject].flat().some((s) => s in grades && at(grades[s], min));
  const others = Object.entries(grades).filter(([s]) => !(way.named ?? []).some(([n]) => n === s));
  const rest = (way.named ?? []).every(has) && (!way.floor || Object.values(grades).every((g) => at(g, way.floor)))
    && (!way.top || countAt(grades, way.top[1]) >= way.top[0])
    && (!way.others || others.filter(([, g]) => at(g, way.others[1])).length >= way.others[0]);
  if (rest && (!way.count || countAt(grades, way.count[1]) >= way.count[0])) return way.soft ? "check" : "meets";
  return rest && way.maybe && countAt(grades, way.maybe[1]) >= way.maybe[0] ? "check" : "not";
}

// income: "" not said, "ekasih", "str", "b40", "mid" or "high". What each family condition accepts for certain.
const INCOME = { b40: ["ekasih", "str", "b40"], 5000: [], str: ["str"], ekasih: ["ekasih"] };
const INCOME_NO = { b40: ["mid", "high"], 5000: ["mid", "high"], str: ["b40", "mid", "high"], ekasih: ["str", "b40", "mid", "high"] };

// Per item: answer "meets", "check" or "not", which ways fit, and why not.
//   family: "yes" the income answer fits, "ask" it depends on something not said, "" no such condition
export function aidFor(items, grades, { year, bumiputera, income }) {
  return items.map((item) => {
    const out = (why) => ({ item, answer: "not", ways: [], why });
    if (item.this_year && year === "B") return out("For students who took SPM this year.");
    if (item.bumiputera && bumiputera === "no") return out("For Bumiputera students.");
    if (item.income && INCOME_NO[item.income].includes(income)) return out("Your family income answer does not fit.");
    const ways = item.ways.map((way) => ({ way, answer: wayAnswer(way, grades) })).filter((w) => w.answer !== "not");
    if (item.ways.length && !ways.length) return out("");
    const answer = !item.ways.length || ways.every((w) => w.answer === "check") ? "check" : "meets";
    return { item, answer, ways, why: "", family: !item.income ? "" : INCOME[item.income].includes(income) ? "yes" : "ask" };
  });
}
