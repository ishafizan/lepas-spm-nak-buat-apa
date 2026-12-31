// Checks one student's grades against one programme's entry rule.
// The rule format is explained in scripts/build_data.py.
//
// Three answers:
//   "meets"  the minimum is met, even on the strictest reading of the wording
//   "check"  it is met on one reading but not on another, or the rule could not be read
//   "not"    the minimum is not met on any reading
// Meeting the minimum is not an offer.
//
// The two readings differ where the guide does not say:
//   strict   a subject counts once in the whole rule, and one bullet ("Fizik / Kimia") gives one subject
//   lenient  a subject may count in two points, and one bullet may give several subjects
// Where the guide does say "not counted yet", both readings obey it.

export const GRADES = ["G", "E", "D", "C", "C+", "B", "B+", "A-", "A", "A+"];

// For each bullet of a clause, the student's subjects with a good enough grade.
function goodEnough(clause, grades) {
  const ok = (subject) =>
    subject in grades && GRADES.indexOf(grades[subject]) >= GRADES.indexOf(clause.min);
  if (clause.from !== "any") return clause.from.map((bullet) => bullet.filter(ok));
  return [Object.keys(grades).filter((s) => ok(s) && !(clause.except ?? []).includes(s))];
}

// Largest number of subjects that can be shared out, each used once (maximum flow).
// Path: start > clause (needs n) > bullet > subject (once) > end.
function shareOut(clauses, grades, onePerBullet) {
  const room = new Map(); // node -> Map(next node -> remaining capacity)
  const link = (a, b, size) => {
    if (!room.has(a)) room.set(a, new Map());
    if (!room.has(b)) room.set(b, new Map());
    room.get(a).set(b, size);
    if (!room.get(b).has(a)) room.get(b).set(a, 0);
  };
  clauses.forEach((clause, c) => {
    link("start", `c${c}`, clause.n);
    const bullets = goodEnough(clause, grades);
    const one = onePerBullet && clause.from !== "any" && clause.n <= bullets.length;
    bullets.forEach((subjects, b) => {
      link(`c${c}`, `b${c}.${b}`, one ? 1 : clause.n);
      for (const s of subjects) {
        link(`b${c}.${b}`, `s:${s}`, 1);
        link(`s:${s}`, "end", 1);
      }
    });
  });
  const push = (node, seen) => {
    if (node === "end") return true;
    seen.add(node);
    for (const [next, left] of room.get(node) ?? []) {
      if (left > 0 && !seen.has(next) && push(next, seen)) {
        room.get(node).set(next, left - 1);
        room.get(next).set(node, room.get(next).get(node) + 1);
        return true;
      }
    }
    return false;
  };
  let used = 0;
  while (push("start", new Set())) used++;
  return used;
}

const needed = (clauses) => clauses.reduce((sum, clause) => sum + clause.n, 0);

const strict = (clauses, grades) => shareOut(clauses, grades, true) === needed(clauses);

function lenient(clauses, grades) {
  const alone = clauses.every((c) => new Set(goodEnough(c, grades).flat()).size >= c.n);
  const fresh = clauses.filter((c) => c.uncounted);
  if (!alone || !fresh.length) return alone;
  // Try every set of subjects that the other clauses could use between them.
  const others = clauses.filter((c) => !c.uncounted).map((c) => new Set(goodEnough(c, grades).flat()));
  const wants = clauses.filter((c) => !c.uncounted).map((c) => c.n);
  const pool = [...new Set(others.flatMap((set) => [...set]))];
  for (let bits = 0; bits < 2 ** pool.length; bits++) {
    const used = pool.filter((_, i) => bits & (1 << i));
    if (!others.every((set, i) => used.filter((s) => set.has(s)).length >= wants[i])) continue;
    const left = Object.fromEntries(Object.entries(grades).filter(([s]) => !used.includes(s)));
    if (shareOut(fresh, left, false) === needed(fresh)) return true;
  }
  return false;
}

// Every way to pick one alternative from each point, as flat lists of clauses.
const routes = (rule) =>
  rule.reduce((lists, point) => lists.flatMap((l) => point.map((a) => [...l, ...a])), [[]]);

function checkRule(rule, grades) {
  const ways = routes(rule);
  if (ways.some((clauses) => strict(clauses, grades))) return "meets";
  return ways.some((clauses) => lenient(clauses, grades)) ? "check" : "not";
}

// grades: { "bahasa-melayu": "A-", ... }  Leave out subjects not taken.
// entry: one programme's rule from rules.json.  general: general_rules.json "general".
export function check(grades, entry, general) {
  const shared = checkRule(general[entry.general].rule, grades);
  if (shared === "not") return "not";
  if (entry.status !== "parsed") return "check";
  const answers = [checkRule(entry.rule, grades)];
  if (entry.other_rule) answers.push(checkRule(entry.other_rule, grades));
  if (answers.every((a) => a === "not")) return "not";
  return [shared, ...answers].every((a) => a === "meets") ? "meets" : "check";
}

// The rule of a programme for category "A" (SPM this year) or "B" (earlier years), or null if
// the programme does not take that category.
export function entryFor(rules, code, category) {
  const entry = rules[code]?.[category];
  return entry === "A" ? rules[code].A : entry ?? null;
}
