// What a programme costs, from each institution's own page. No page code here.
import { plainName } from "./view.js";

const pair = (v) => (Array.isArray(v) ? v : [v, v]);
export const rm = (n) => `RM${n.toLocaleString("en-MY")}`;
const range = ([low, high], show = rm) => (low === high ? show(low) : `${show(low)} to ${show(high)}`);

const fits = (f, p) => (f.codes ? f.codes.includes(p.code)
  : f.institution === p.institution && (!f.level || f.level === p.level)
    && (!f.names || f.names.includes(plainName(p.name))) && !f.except?.some((word) => p.name.includes(word)));

// The fee record for a programme, with its total for the whole programme as [low, high], or null if not confirmed.
//   about: worked out here as semester fees times the length in the guide, not the institution's own total
export function feeOf(p, fees) {
  const f = fees.find((x) => fits(x, p));
  if (!f) return null;
  if (f.total) return { ...f, total: pair(f.total), about: false };
  if (!f.estimate || p.length_unit !== "semester") return { ...f, total: null, about: false };
  return { ...f, total: pair(f.first + f.next * (p.length - 1)), semesters: pair(p.length), about: true };
}

export const HOSTEL = { in: "with the hostel", out: "without the hostel", ask: "ask if the hostel is included" };

// One short line: "about RM2,910 for the whole programme (5 semesters), without the hostel"
export function feeText(fee) {
  if (!fee) return "not confirmed yet, so ask";
  if (fee.free) return fee.free;
  if (fee.total) {
    const length = fee.semesters ? ` (${range(pair(fee.semesters), String)} semesters)` : "";
    return `${fee.about ? "about " : ""}${range(fee.total, fee.about ? (n) => rm(Math.round(n / 10) * 10) : rm)} for the whole programme${length}, ${HOSTEL[fee.hostel]}`;
  }
  if (fee.each) return `${rm(fee.once)} once, then ${range(fee.each)} a semester, ${HOSTEL[fee.hostel]}`;
  return `${rm(fee.first)} for the first semester`;
}

// The fees behind a list of programmes: one row per fee record and level, cheapest first, and the programmes with none.
export function feeRows(programmes, fees) {
  const rows = new Map(), missing = [];
  for (const p of programmes) {
    const fee = feeOf(p, fees);
    if (!fee) { missing.push(p); continue; }
    const key = `${fee.id} ${p.level}`, row = rows.get(key) ?? { fee, institution: p.institution, level: p.level, programmes: [] };
    const widest = (a, b) => (a && b ? [Math.min(pair(a)[0], pair(b)[0]), Math.max(pair(a)[1], pair(b)[1])] : b);
    row.fee = { ...fee, total: widest(row.fee.total, fee.total), semesters: widest(row.fee.semesters, fee.semesters) };
    row.programmes.push(p);
    rows.set(key, row);
  }
  const price = ({ fee }) => (fee.free ? 0 : fee.total?.[0] ?? Infinity);
  return { rows: [...rows.values()].sort((a, b) => price(a) - price(b)), missing };
}
