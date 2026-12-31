// My results: grades in, paths out. The form folds into a bar and the results open below it in tabs,
// one question each. The field picker above the tabs applies to all of them.
// Grades and answers live only in this page's memory. Nothing is stored or sent.
import { $, GUIDE, LEVELS_OF_EXPOSURE, el, exposure, exposureLegend, jobList, load, loadData, loadRules, merit, openPanel, plural, showError, tags } from "./common.js";
import { aidFor, countAt, form6, matriculation } from "./after.js";
import { beforeTab, homeState, streamNote } from "./before.js";
import { byFamily, byField, evaluate, generalFoundations, jobMix, open, routes, timeRange } from "./paths.js";
import { GRADES, entryFor } from "./rules.js";
import { compare, upuScore } from "./score.js";
import { LEVEL_NAMES, lengthText, sortBy, tidyName } from "./view.js";

const CORE = ["bahasa-melayu", "bahasa-inggeris", "sejarah", "matematik"];
const COMMON = ["sains", "matematik-tambahan", "fizik", "kimia", "biologi", "pendidikan-islam", "pendidikan-moral",
  "prinsip-perakaunan", "ekonomi", "perniagaan", "geografi", "sains-komputer", "pendidikan-seni-visual"];
const EXAMPLE = { "bahasa-melayu": "B", "bahasa-inggeris": "C+", sejarah: "C", matematik: "B", "matematik-tambahan": "C",
  fizik: "C", kimia: "C", biologi: "C+", "pendidikan-islam": "B+" };
const LIST = 10;

// The routes after SPM. "when" is general guidance, not a rule from the guide.
const ROUTE = {
  foundation: { name: "Foundation (Asasi)", when: "You are sure you want a degree, and one that fits is open to you." },
  diploma: { name: "Diploma", when: "You know the field, and want to be able to work after it. A degree is still possible." },
  certificate: { name: "Certificate (Sijil)", when: "You prefer hands-on learning, or want a shorter course first. It can lead to a diploma." },
  degree: { name: "Degree straight from SPM", when: "You already know this is the one you want." },
  matriculation: { name: "Matriculation", when: "You want a degree in science, engineering, accounting or computing." },
  form6: { name: "Form 6 (STPM)", when: "You want a degree, and a qualification that is accepted here and abroad. You study in school." },
};
const UPU = "https://upu.mohe.gov.my";
const CALCULATOR = "https://online.mohe.gov.my/epanduan/kalkulatorMerit/spm";
const CIRCULAR = "https://upu.mohe.gov.my/PEKELILING%20KEMASUKAN%20LEPASAN%20SPM%20KE%20UA,%20POLITEKNIK,%20KK%20DAN%20MARA%20BPT%20SESI%20AKADEMIK%202627.pdf";
const TABS = [["start", "Start here"], ["programmes", "Programmes"], ["before", "Before university"], ["jobs", "Jobs"], ["money", "Money"], ["next", "Next steps"]];

// What you would study in each field, from the programme names in the guide.
const ABOUT = {
  "Engineering & building": "electrical, mechanical, civil, aircraft, architecture, food technology",
  "Business & law": "accounting, banking, marketing, logistics, law",
  "Media & design": "graphic design, animation, film, fashion, music",
  Practical: "cooking, hotels, tourism, sport, beauty",
  "People & society": "early childhood teaching, Islamic studies, languages, libraries",
  "Science & environment": "agriculture, fisheries, biology, chemistry, forestry",
  "Computing & maths": "computer science, IT, statistics, actuarial science",
  Health: "nursing, pharmacy, physiotherapy, radiography, medicine",
  "General foundation": "a first year for science, social science, law, medicine and more",
};

let data, rules, degrees, names, schools, six, aid, score = null, results = [], answers = null;
// what the student is looking at: field "" is all fields, kind is a job family or ""
let field = "", tab = "start", level = "", kind = "", order = "name", after = "", chance = "";
// asked only where it matters, kept only in memory
let home = "", income = "";
// what the student chose in Before university
let place = { where: "form6", district: "", stream: "", subject: "" };

// ---------- the form ----------
const picked = () => [...$("grades").querySelectorAll("select")].map((s) => s.dataset.subject);

function addSubject(key, grade = "") {
  const select = el("select", { id: `g-${key}` }, el("option", { value: "" }, "Grade"),
    [...GRADES].reverse().map((g) => el("option", { value: g }, g)));
  select.dataset.subject = key;
  select.value = grade;
  const { ms, en } = names[key];
  const row = el("div", { className: "grade" }, el("label", { htmlFor: `g-${key}` }, ms, en.includes(ms) ? null : el("span", {}, en)), select);
  if (!CORE.includes(key)) {
    const remove = el("button", { type: "button", className: "x", ariaLabel: `Remove ${ms}` }, "×");
    remove.onclick = () => { row.remove(); drawAdders(); $("other").focus(); };
    row.append(remove);
  }
  $("grades").append(row);
  return select;
}

function drawAdders() {
  const have = new Set(picked());
  $("adders").replaceChildren(...COMMON.filter((k) => !have.has(k)).map((k) => {
    const b = el("button", { type: "button", className: "add" }, `+ ${names[k].ms}`);
    b.onclick = () => { addSubject(k).focus(); drawAdders(); };
    return b;
  }));
  const rest = Object.keys(names).filter((k) => !have.has(k) && !COMMON.includes(k)).sort((a, b) => names[a].ms.localeCompare(names[b].ms));
  $("other").replaceChildren(el("option", { value: "" }, "Choose…"), ...rest.map((k) => el("option", { value: k }, names[k].ms)));
}

function readForm() {
  const form = new FormData($("form"));
  const grades = Object.fromEntries([...$("grades").querySelectorAll("select")].filter((s) => s.value).map((s) => [s.dataset.subject, s.value]));
  return { grades, year: form.get("year"), bumiputera: form.get("bumiputera"), likes: form.getAll("like") };
}

function setForm({ grades }) {
  $("grades").replaceChildren();
  for (const key of new Set([...CORE, ...Object.keys(grades)])) addSubject(key, grades[key]);
  drawAdders();
}

// ---------- results ----------
function submit() {
  const next = readForm();
  const missing = ["bahasa-melayu", "sejarah"].filter((k) => !next.grades[k]);
  if (Object.keys(next.grades).length < 3) {
    $("error").textContent = "Enter at least three grades to see your paths.";
    [...$("grades").querySelectorAll("select")].find((s) => !s.value)?.focus();
    return;
  }
  $("error").textContent = "";
  answers = next;
  results = evaluate(data.programmes, rules.rules, rules.general, answers.grades, answers);
  field = answers.likes.includes(field) ? field : answers.likes[0] ?? "";
  score = upuScore(answers.grades);
  tab = "start"; level = kind = after = chance = "";
  const n = (a) => results.filter((r) => r.answer === a).length;
  $("headline").textContent = `Your grades meet the minimum for ${n("meets")} of ${results.length} programmes`;
  $("sub").replaceChildren(...[
    "Meeting the minimum is not an offer. Places are limited.",
    n("check") ? `${plural(n("check"), "more programme")} may be open: the guide's wording is not clear for your grades, so check with the institution.` : "",
    n("closed") ? `${plural(n("closed"), "programme")} not open to you because of the SPM year or Bumiputera answer.` : "",
    missing.length ? `You left out ${missing.map((k) => names[k].ms).join(" and ")}. Almost every programme asks for it.` : "",
  ].filter(Boolean).join(" "));
  $("mine").replaceChildren(...Object.entries(answers.grades).map(([k, g]) => el("span", {}, `${names[k].ms} `, el("b", {}, g))));
  fold(true);
  drawPicker(); drawTab();
  $("headline").focus({ preventScroll: true });
  scrollTo({ top: 0 });
}

function fold(on) {
  const change = () => {
    $("form").hidden = on; $("bar").hidden = !on; $("results").hidden = !on;
    $("submit").textContent = answers ? "Update my paths" : "Show my paths";
  };
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    // wait for the change itself, so that focus lands on something visible
    document.startViewTransition(change).ready.catch(() => {});
  }
  change();
}

// ---------- the field picker and the tabs ----------
function drawPicker() {
  const counts = byField(results, data.fields);
  const option = (f) => el("option", { value: f }, `${f} (${counts[f].meets} open to you)`);
  const others = data.fields.filter((f) => !answers.likes.includes(f) && f !== "General foundation").sort((a, b) => counts[b].meets - counts[a].meets);
  $("field").replaceChildren(el("option", { value: "" }, "All fields"),
    ...(answers.likes.length ? [el("optgroup", { label: "Fields you like" }, answers.likes.map(option)), el("optgroup", { label: "Other fields" }, others.map(option))] : others.map(option)));
  $("field").value = field;
}

function go(next, change = {}) {
  tab = next;
  ({ level, kind, after, chance } = { level: "", kind: "", after: "", chance: "", ...change });
  drawTab();
  $("tab").focus({ preventScroll: true });
  if ($("tabs").getBoundingClientRect().top < 0) $("results").scrollIntoView({ block: "start" });
}

function drawTab() {
  $("tabs").replaceChildren(...TABS.map(([id, name]) => {
    const b = el("button", { type: "button", role: "tab", id: `t-${id}`, ariaSelected: String(id === tab), tabIndex: id === tab ? 0 : -1 }, name);
    b.setAttribute("aria-controls", "tab");
    b.onclick = () => { go(id); $(`t-${id}`).focus({ preventScroll: true }); };
    b.onkeydown = (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      const next = TABS[(TABS.findIndex(([t]) => t === id) + step + TABS.length) % TABS.length][0];
      go(next); $(`t-${next}`).focus({ preventScroll: true });
    };
    return b;
  }));
  $("tab").setAttribute("aria-labelledby", `t-${tab}`);
  $("tab").replaceChildren(...{ start: startTab, programmes: programmesTab, before: placeTab, jobs: jobsTab, money: moneyTab, next: nextTab }[tab]().flat().filter(Boolean));
}

const inField = () => (field ? ` in ${field.toLowerCase()}` : "");

// ---------- 1. Start here: which way? ----------
function routeCard({ name, when, time, count, note, onOpen, action = `See ${count === 1 ? "it" : `all ${count}`}` }) {
  const button = onOpen ? el("button", { type: "button", className: "button" }, action) : null;
  if (onOpen) { button.onclick = onOpen; button.setAttribute("aria-label", `${action}: ${name}`); }
  return el("li", {}, el("h4", {}, name),
    el("p", { className: "facts-line" }, time ? el("span", {}, time) : null, [note].flat().filter(Boolean).map((n, i) => el("span", { className: count && !i ? "yes" : "" }, n))),
    el("p", {}, el("b", {}, "Choose this if: "), when), button);
}

const matricStreams = () => matriculation(schools.matriculation.streams, answers.grades, answers);
const form6Streams = () => form6(schools.form6.streams, answers.grades);

function schoolCards() {
  const visit = (where) => () => { place = { where, district: "", stream: "", subject: "" }; go("before"); };
  // on a phone the school list is far down, so go straight to it
  const toSchools = () => { visit("form6")(); $("tab").querySelector(".where").scrollIntoView({ block: "start" }); };
  return [routeCard({ ...ROUTE.matriculation, time: "1 or 2 years", onOpen: visit("matriculation"), action: "See streams, cost and colleges",
      ...(answers.year === "B" ? { count: 0, note: "Only for students taking SPM this year" } : streamNote(matricStreams())) }),
    routeCard({ ...ROUTE.form6, time: "1½ years", ...streamNote(form6Streams()), onOpen: toSchools, action: "See schools near you" })];
}

// The UPU score, in plain words. "Merit" is the official name.
function scoreBox() {
  if (!score) return el("p", { className: "score" }, "To see your UPU score, add Bahasa Melayu, Bahasa Inggeris, Sejarah, Matematik and at least one elective that counts for your stream.");
  const known = open(results).filter((x) => (!field || x.p.group === field) && compare(score, x.p.merit));
  const near = known.filter((x) => compare(score, x.p.merit) !== "below").length;
  return el("div", { className: "score" }, el("p", {}, el("b", {}, `Your UPU score: about ${Math.floor(score.low)} to ${Math.floor(score.high)} out of 100`)),
    el("p", {}, `When a course has more applicants than places, UPU puts them in order by this score. Your grades give about ${Math.floor(score.low)} out of 90. Your school adds up to 10 for clubs, sport and other activities.`),
    known.length ? el("p", {}, el("b", {}, `Of ${plural(known.length, "programme")} your grades open${inField()}, your score is near or above the average for ${near}.`), " An average is not a cut-off, but put some of these among your choices.") : null,
    el("details", {}, el("summary", {}, "How it is worked out"),
      el("p", {}, "The official name is merit (markah merit). Malay, English, Maths and History count most, then your two best electives, then your two best other subjects. A+ is worth 18 and C is worth 6."),
      el("p", {}, "Which electives count depends on your stream. STEM C, for technical and vocational subjects, counts one instead of two."),
      el("p", {}, "This follows the ministry's own calculator, and gave the same answer for 50 made-up students. UPU decides your stream and your real score. ", el("a", { href: CALCULATOR }, "Check it with the official calculator"), " or read the ", el("a", { href: CIRCULAR }, "2026/2027 circular"), ". Checked 31 December 2026.")));
}

// How many of these had an average score the student could match.
const reach = (list) => {
  const known = list.filter((r) => compare(score, r.p.merit));
  const n = known.filter((r) => compare(score, r.p.merit) !== "below").length;
  return !known.length ? "" : n ? `${n} where your score is near or above the average` : "None with an average near your score";
};
const CHANCE = { above: "Your score is above the average", near: "Your score is near the average", below: "Your score is below the average" };

function startTab() {
  const mine = Object.fromEntries(routes(results, field).map((r) => [r.level, r]));
  const general = field ? generalFoundations(results) : [];
  const card = (id) => {
    const r = mine[id];
    const extra = id === "foundation" ? general.length : 0;
    const count = (r?.results.length ?? 0) + extra;
    if (!count) return id === "degree" ? null : routeCard({ ...ROUTE[id], count: 0, note: "None open to your grades this session" });
    return routeCard({ ...ROUTE[id], time: timeRange([...(r?.results ?? []), ...(extra ? general : [])].map((x) => x.p)), count,
      note: [extra ? `${r?.results.length ?? 0}${inField()}, and ${extra} general` : `${plural(count, "programme")} open to your grades`, reach([...(r?.results ?? []), ...(extra ? general : [])])],
      onOpen: () => go("programmes", { level: id }) });
  };
  return [el("h2", {}, "Do you want a degree, or to start work sooner?"),
    el("p", { className: "note" }, "You can start any of these straight after SPM."),
    scoreBox(),
    el("div", { className: "ways" },
      el("section", {}, el("h3", {}, "I want a degree"), el("p", { className: "note" }, "These prepare you for university. They are not job qualifications by themselves."),
        el("ul", {}, card("foundation"), schoolCards(), card("degree")),
        el("p", { className: "note" }, "A-levels do the same, at a private college or with a sponsor. See Before university.")),
      el("section", {}, el("h3", {}, "I want to work sooner"), el("p", { className: "note" }, "These are qualifications you can work with."),
        el("ul", {}, card("diploma"), card("certificate")),
        el("p", { className: "tip-line" }, el("b", {}, "Not sure? "), "A diploma keeps both open: work after it, or go on to a degree if a university accepts it.")))];
}

// ---------- 2. Programmes ----------
function programmeRow({ p, answer }) {
  const button = el("button", { type: "button", className: "open" }, tidyName(p.name));
  button.onclick = () => openPanel(p, data, { year: answers.year,
    status: answer === "meets" ? "Your grades meet this rule. That is not an offer: see any other conditions below."
      : "The guide's wording is not clear for your grades. Check with the institution." });
  return el("li", {}, button, p.en ? el("div", { className: "en" }, p.en) : null,
    el("div", { className: "meta" }, `${p.institution} · ${lengthText(p)} · average score ${merit(p).replace("%", "")}`),
    compare(score, p.merit) ? el("div", { className: `chance ${compare(score, p.merit)}` }, CHANCE[compare(score, p.merit)]) : null,
    el("div", {}, tags(p, data, answer === "check" ? ["Check with the institution"] : [], entryFor(rules.rules, p.code, answers.year))));
}

function programmeList(list) {
  const codes = sortBy(list.map((r) => r.p), order).map((p) => p.code);
  const sorted = [...list].sort((a, b) => codes.indexOf(a.p.code) - codes.indexOf(b.p.code));
  const ul = el("ul", { className: "programmes" }, sorted.slice(0, LIST).map(programmeRow));
  if (sorted.length <= LIST) return [ul];
  const more = toggle(sorted.length, (all) => {
    if (all) { ul.append(...sorted.slice(LIST).map(programmeRow)); return ul.children[LIST].querySelector("button"); }
    [...ul.children].slice(LIST).forEach((li) => li.remove());
    return null;
  }, ul);
  return [ul, more];
}

function select(label, value, options, change) {
  const box = el("select", {}, options.map(([v, text]) => el("option", { value: v }, text)));
  box.value = value;
  box.setAttribute("aria-label", label);
  box.onchange = () => { change(box.value); drawTab(); [...$("tab").querySelectorAll("select")].find((s) => s.getAttribute("aria-label") === label)?.focus(); };
  return el("label", { className: "inline" }, label, " ", box);
}

function programmesTab() {
  const mine = routes(results, field);
  const general = field ? generalFoundations(results) : [];
  if (general.length && !mine.some((r) => r.level === "foundation")) mine.push({ level: "foundation", results: [] });
  if (!mine.length) return [el("h2", {}, "Programmes"), el("p", {}, `Your grades do not meet the minimum for a public programme${inField()} this session. Try another field above, or look at Before university.`)];
  if (!mine.some((r) => r.level === level)) level = mine[0].level;
  const now = mine.find((r) => r.level === level);
  const size = (r) => r.results.length + (r.level === "foundation" ? general.length : 0);
  const chips = el("div", { className: "seg", role: "group", ariaLabel: "Route" }, mine.map((r) => {
    const b = el("button", { type: "button", ariaPressed: String(r.level === level) }, `${LEVEL_NAMES[r.level]} (${size(r)})`);
    b.onclick = () => { level = r.level; kind = chance = ""; drawTab(); $("tab").querySelector('.seg [aria-pressed="true"]').focus(); };
    return b;
  }));
  const kinds = byFamily(now.results, data.families, data.matches);
  if (!kinds.some((k) => k.family.family === kind)) kind = "";
  const fits = (r) => !chance || (chance === "reach" ? ["above", "near"].includes(compare(score, r.p.merit)) : compare(score, r.p.merit) === chance);
  const ofKind = kind ? kinds.find((k) => k.family.family === kind).results : now.results;
  const list = ofKind.filter(fits), foundations = general.filter(fits);
  const pool = level === "foundation" ? [...ofKind, ...general] : ofKind;
  const n = (c) => pool.filter((r) => compare(score, r.p.merit) === c).length;
  return [el("h2", {}, `Programmes your grades open${inField()}`),
    el("p", { className: "note" }, "The average score is the merit the guide gives for each programme. It does not say which year. It is not a cut-off, and being above it is not an offer. Choose a name to see the entry rule."),
    chips,
    el("div", { className: "tools" },
      kinds.length > 1 ? select("Kind of work", kind, [["", "All"], ...kinds.map((k) => [k.family.family, `${k.family.family} (${k.results.length})`])], (v) => { kind = v; }) : null,
      score ? select("My score", chance, [["", "Any"], ["reach", `Above or near the average (${n("above") + n("near")})`], ["above", `Above the average (${n("above")})`], ["near", `Near the average (${n("near")})`], ["below", `Below the average (${n("below")})`]], (v) => { chance = v; }) : null,
      select("Order", order, [["name", "Name"], ["merit", "Average score, lowest first"], ["length", "Length, shortest first"]], (v) => { order = v; })),
    score && score.low < score.high ? el("p", { className: "note" }, `Your score is about ${Math.floor(score.low)} to ${Math.floor(score.high)}. "Above" means above the average even with no activity marks. "Near" means it depends on them.`) : null,
    ...(list.length ? programmeList(list) : list.length + foundations.length ? [] : [el("p", {}, "None for this choice. Choose another under My score.")]),
    ...(level === "foundation" && foundations.length ? [el("h3", {}, "General foundations"),
      el("p", { className: "note" }, "Not tied to one field. Many can lead to degrees in several, so check which degrees each one opens."), ...programmeList(foundations)] : [])];
}

// ---------- 3. Before university ----------
function placeTab() {
  const states = new Set(six.schools.map((s) => s.state)), state = homeState(home);
  const view = { ...place, state: states.has(state) ? state : "" };
  return beforeTab({ routes: schools, six, form6Streams: form6Streams(), matricStreams: matricStreams(), view, select, more: longList,
    pick: ({ state: next, ...rest }, focus) => { if (next !== undefined) home = next; place = { ...place, ...rest }; if (focus) { drawTab(); $("tab").querySelector(focus)?.focus(); } } });
}

// The first ten of a list, and a button for the rest.
function longList(rows) {
  const ul = el("ul", { className: "schools" }, rows.slice(0, LIST));
  if (rows.length <= LIST) return [ul];
  return [ul, toggle(rows.length, (all) => {
    if (all) { ul.append(...rows.slice(LIST)); rows[LIST].tabIndex = -1; return rows[LIST]; }
    rows.slice(LIST).forEach((li) => li.remove());
    return null;
  }, ul)];
}

// ---------- 4. Jobs ----------
const degreeRow = (course) => el("li", {}, el("h4", {}, course.course), jobList(course.jobs, 3));

function jobsTab() {
  const head = el("h2", {}, `Jobs${inField()}`);
  if (!field) {
    return [head, el("p", { className: "note" }, "Choose a field to see its jobs. The strip shows example degree-level jobs, by how much of the work AI tools could do."),
      el("ul", { className: "legend" }, LEVELS_OF_EXPOSURE.map(([band]) => el("li", {}, exposure(band)))),
      el("div", { className: "fieldlist" }, data.fields.filter((f) => f !== "General foundation").map((f) => {
        const b = el("button", { type: "button" }, el("span", {}, f, el("small", {}, ABOUT[f])), strip(jobMix(degrees[f])));
        b.onclick = () => { field = f; $("field").value = f; go("jobs"); };
        return b;
      }))];
  }
  const work = open(results).filter((r) => r.p.group === field && ["diploma", "certificate"].includes(r.p.level));
  const kinds = byFamily(work, data.families, data.matches), courses = degrees[field] ?? [];
  if (!after) after = kinds.length ? "work" : "degree";
  const seg = el("div", { className: "seg", role: "group", ariaLabel: "Jobs after" }, [["work", "After a diploma or certificate"], ["degree", "After a degree"]].map(([id, name]) => {
    const b = el("button", { type: "button", ariaPressed: String(after === id) }, name);
    b.onclick = () => { after = id; drawTab(); $("tab").querySelector('.seg [aria-pressed="true"]').focus(); };
    return b;
  }));
  const none = el("p", {}, after === "work" ? "These jobs are not added for this field yet. For now, see the jobs after a degree." : "These jobs are not added for this field yet.");
  if (after === "degree") return [head, seg, ...(courses.length ? [exposureLegend(),
    el("p", { className: "note" }, "Example degrees, not a full list. Job names are from US data."), el("ul", { className: "degrees" }, courses.map(degreeRow))] : [none])];
  if (!kinds.length) return [head, seg, none];
  return [head, seg, exposureLegend(),
    el("p", { className: "note" }, "Draft matches, with US job names. \"Nearest match\" means the jobs listed are the closest the data has, not an exact fit."),
    ...folded(kinds.map(({ family, results: list }) => {
      const see = el("p", { className: "see" }, ["diploma", "certificate"].map((l) => {
        const n = list.filter((r) => r.p.level === l).length;
        if (!n) return null;
        const b = el("button", { type: "button", className: "button" }, `See ${plural(n, l)}`);
        b.onclick = () => go("programmes", { level: l, kind: family.family });
        return b;
      }));
      return el("details", { className: "family" },
        el("summary", {}, el("span", {}, family.family, family.match === "close" ? el("span", { className: "tag check" }, "Nearest match") : null),
          el("span", { className: "exp" }, plural(list.length, "programme"))),
        jobList(family.first_jobs), see);
    }))];
}

// ---------- 5. Money ----------
const TYPE = { scholarship: "Scholarship", "convertible loan": "Convertible loan", loan: "Loan", sponsorship: "Sponsorship" };
const INCOME = [["", "Prefer not to say"], ["ekasih", "Listed in eKasih"], ["str", "Receives STR"], ["b40", "Up to RM5,249 a month"], ["mid", "RM5,250 to RM8,000 a month"], ["high", "Above RM8,000 a month"]];
const FAMILY = { b40: "Only for lower income (B40) families", 5000: "Only if your family earns RM5,000 a month or less", str: "Only if your family receives STR", ekasih: "Only if your family is listed in eKasih" };

function aidRow({ item, ways, family, answer }) {
  const amount = item.amounts?.[{ ekasih: "", str: "str", b40: "mid", mid: "mid", high: "high" }[income]];
  return el("li", {}, el("h4", {}, item.name), el("div", { className: "meta" }, `${item.by} · ${item.study}`),
    el("div", {}, el("span", { className: `tag type ${item.type.split(" ")[0]}` }, TYPE[item.type]),
      family === "ask" ? el("span", { className: "tag check" }, FAMILY[item.income]) : null),
    el("p", {}, item.what, amount ? ` ${amount}. ${item.amount_note}` : item.amounts && !amount ? ` ${item.amounts.high} to ${item.amounts.str}. ${item.amount_note}` : ""),
    ways.length ? el("p", {}, el("b", {}, answer === "check" ? "Close, read the rule: " : "Grades asked for: "), ways.map(({ way }) => `${way.need}${way.for ? ` (${way.for})` : ""}`).join(". Or "), ".") : el("p", {}, el("b", {}, "Grades asked for: "), "not on the page. They are in each year's own guideline."),
    el("details", { className: "inside" }, el("summary", {}, "Other conditions and dates"),
      el("ul", {}, (item.also ?? []).map((a) => el("li", {}, a)), item.window ? el("li", {}, `Last cycle: ${item.window}${item.window_note ? ` (${item.window_note})` : ""}`) : el("li", {}, "No dates on the page"))),
    el("p", { className: "note" }, el("a", { href: item.source }, `${item.by}'s page`), `, checked ${item.checked === "2026-12-31" ? "31" : "30"} December 2026`));
}

function stateRow(kindOf, row) {
  return el("li", {}, el("h4", {}, row.name), el("div", {}, el("span", { className: `tag type ${kindOf}` }, kindOf === "zakat" ? "Zakat, for Muslim students" : "State aid")),
    el("p", {}, row.what ?? "The rules are not checked here yet. Read the provider's page."),
    row.link ? el("p", { className: "note" }, el("a", { href: row.link }, "Provider's page"), row.checked ? ", checked 31 December 2026" : "") : null);
}

function moneyTab() {
  const all = aidFor(aid.aid, answers.grades, { ...answers, income });
  const fit = all.filter((a) => a.answer === "meets"), ask = all.filter((a) => a.answer === "check"), no = all.filter((a) => a.answer === "not");
  const list = (items) => el("ul", { className: "aid" }, items.map(aidRow));
  const here = aid.states.find((s) => s.state === home || (["Kuala Lumpur", "Putrajaya", "Labuan"].includes(home) && s.state.includes(home)));
  const good = countAt(answers.grades, "A-"), top = countAt(answers.grades, "A");
  return [el("h2", {}, "What could help you pay?"),
    el("p", { className: "note" }, "Checked against your grades. Fitting the rule is not a promise of money: most sponsors also look at activities, family income and an interview. The two questions here are optional, and are not saved or sent."),
    el("div", { className: "tools" }, select("Family income", income, INCOME, (v) => { income = v; }),
      select("Your state", here?.state ?? "", [["", "Choose"], ...aid.states.map((s) => [s.state, s.state])], (v) => { home = v; })),
    el("h3", {}, `Your grades fit these (${fit.length})`), fit.length ? list(fit) : el("p", {}, "None on this list."),
    ask.length ? el("h3", {}, `Read the rule first (${ask.length})`) : null, ask.length ? list(ask) : null,
    el("h3", {}, "From your state"),
    here ? el("ul", { className: "aid" }, stateRow("state", here.state_aid), stateRow("zakat", here.zakat)) : el("p", {}, "Choose your state above to see its study aid and zakat office."),
    no.length ? el("details", { className: "family" }, el("summary", {}, el("span", {}, `Not a fit for your answers (${no.length})`)),
      el("p", {}, `You have ${plural(top, "subject")} at A or A+, and ${good} at A- or better.`),
      el("ul", { className: "plain" }, no.map(({ item, why }) => el("li", {}, el("b", {}, `${item.name}, ${item.by}`), ` ${why || `Asks for ${item.ways.map((w) => w.need + (w.for ? ` (${w.for})` : "")).join(", or ")}.`}`)))) : null,
    el("div", { className: "explain" }, el("h4", {}, "What the labels mean"), el("dl", {},
      [["Scholarship", "You do not repay it, if you keep its conditions"], ["Convertible loan", "A loan that shrinks if you get good results"], ["Loan", "You repay it after your studies"], ["Sponsorship", "The page does not say if you repay it, so ask"]]
        .map(([t, d]) => el("div", {}, el("dt", {}, t), el("dd", {}, d)))))];
}

// ---------- 6. Next steps ----------
function nextTab() {
  const step = (title, ...text) => el("li", {}, el("h3", {}, title), ...text);
  const jump = (text, id) => { const b = el("button", { type: "button", className: "link" }, text); b.onclick = () => go(id); return b; };
  return [el("h2", {}, "What to do next"),
    el("ol", { className: "steps" },
      step("Pick two or three programmes", el("p", {}, "Choose the one you want most, and some where your score is above the average. Look under ", jump("Programmes", "programmes"), ".")),
      step("Read each one in the official guide", el("p", {}, "Check the rule, interviews, health conditions and campus. ", el("a", { href: GUIDE }, "Open e-Panduan"), " and search by code.")),
      step("Ask the institution", el("ul", {}, ["What does it cost in total, with hostel?", "Which degrees accept this diploma or foundation?", "Where did last year's graduates find work?"].map((q) => el("li", {}, q)))),
      step("Apply on time", el("p", {}, "Foundations, diplomas and certificates here go through ", el("a", { href: UPU }, "UPUOnline"), ". Matriculation and Form 6 are separate: see ", jump("Before university", "before"), ". Last cycle, UPUOnline ran from 29 January to 12 April 2026. The next dates were not announced as of 26 December 2026.")),
      step("Look for money early", el("p", {}, "Several sponsors opened on 31 March 2026 and closed within about two weeks. See ", jump("Money", "money"), ".")),
      step("Talk it over at home", el("p", {}, "Show a parent or teacher this page. Compare the time, the cost and what you could do afterwards, not only the name of the course."))),
    el("p", { className: "note" }, "Course fees are not in this app yet, except for matriculation.")];
}

// A button that opens the rest of a list and closes it again. change(all) returns what to focus on after opening.
function toggle(total, change, list) {
  let all = false;
  const button = el("button", { type: "button", className: "button more", ariaExpanded: "false" }, `Show all ${total}`);
  button.onclick = () => {
    all = !all;
    const next = change(all);
    button.textContent = all ? "Show fewer" : `Show all ${total}`;
    button.setAttribute("aria-expanded", String(all));
    if (next) next.focus(); else { list.scrollIntoView({ block: "start" }); button.focus({ preventScroll: true }); }
  };
  return button;
}

// The first ten, and a button for the rest.
function folded(nodes) {
  const list = el("div", { className: "folded" }, nodes.slice(0, LIST));
  if (nodes.length <= LIST + 2) { list.append(...nodes.slice(LIST)); return [list]; }
  return [list, toggle(nodes.length, (all) => {
    if (all) { list.append(...nodes.slice(LIST)); return nodes[LIST].querySelector("summary"); }
    nodes.slice(LIST).forEach((n) => n.remove());
    return null;
  }, list)];
}

// ---------- fields to like ----------
function strip(mix) {
  if (!mix) return el("span", { className: "mix none" }, "No job data yet");
  const parts = LEVELS_OF_EXPOSURE.filter(([band]) => mix.bands[band]).map(([band]) => [band, mix.bands[band]]);
  const text = `${mix.total} jobs: ${parts.map(([band, n]) => `${n} ${band.toLowerCase()}`).join(", ")}`;
  return el("span", { className: "mix", title: text }, el("span", { className: "strip", role: "img", ariaLabel: text },
    parts.map(([band, n], i) => el("i", { style: `flex:${n};background:var(--x${LEVELS_OF_EXPOSURE.findIndex(([b]) => b === band) + 1})` }))));
}

function drawLikes() {
  $("like-legend").append(...LEVELS_OF_EXPOSURE.map(([band]) => el("li", {}, exposure(band))));
  $("likes").append(...data.fields.filter((f) => f !== "General foundation").map((f) =>
    el("label", {}, el("input", { type: "checkbox", name: "like", value: f }),
      el("span", {}, f, el("small", {}, ABOUT[f])), strip(jobMix(degrees[f])))));
}

// ---------- start ----------
async function start() {
  let s, d;
  [data, rules, s, d, schools, aid, six] = await Promise.all([loadData(), loadRules(), load("spm_subjects"), load("degrees"), load("school_routes"), load("aid"), load("form6_schools")]);
  names = Object.fromEntries(s.subjects.map((x) => [x.key, x]));
  degrees = d.degrees;
  setForm({ grades: {} });
  drawLikes();
  $("other").onchange = (e) => { if (e.target.value) { addSubject(e.target.value).focus(); drawAdders(); } };
  $("form").onsubmit = (e) => { e.preventDefault(); submit(); };
  $("example").onclick = () => {
    setForm({ grades: EXAMPLE });
    const go = el("button", { type: "button", className: "link" }, "show the result");
    go.onclick = submit;
    $("hint").replaceChildren("Example grades filled in below. Change any of them, or ", go, ".");
  };
  $("field").onchange = (e) => { field = e.target.value; level = kind = after = chance = ""; drawTab(); };
  $("edit").onclick = () => { fold(false); scrollTo({ top: 0 }); $("grades").querySelector("select").focus(); };
}
export const startResults = () => start().catch((error) => showError($("error"), error));
