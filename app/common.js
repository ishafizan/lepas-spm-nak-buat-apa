// Parts shared by both pages: loading, building elements, programme rows and the programme panel.
import { LEVEL_NAMES, labels, lengthText, prepare, ruleParts, tidyName } from "./view.js";

export const GUIDE = "https://online.mohe.gov.my/epanduan/ProgramPengajian/kategoriCalon/A?jenprog=spm";
const EXPOSURE = { "Not exposed": 1, Minimal: 2, Moderate: 3, High: 4 };
const YEARS = { A: "SPM taken this year", B: "SPM taken in an earlier year" };
const CONDITIONS = { unmarried: "Unmarried only", male: "Men only", age_17_to_20: "Age 17 to 20" };

export const $ = (id) => document.getElementById(id);

export async function load(name) {
  const reply = await fetch(`data/processed/${name}.json`);
  if (!reply.ok) throw new Error(`${name}: ${reply.status}`);
  return reply.json();
}

// Builds an element. Text always goes in as text, never as HTML.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key in node) node[key] = value; else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== ""));
  return node;
}
export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Everything both pages need. Review marks stay on the maker's own computer: that file is never pushed.
let dataOnce = null;
export function loadData() {
  dataOnce ??= readData().catch((error) => { dataOnce = null; throw error; });
  return dataOnce;
}

async function readData() {
  const [p, g, f, m, n] = await Promise.all(["programmes", "groups", "job_families", "job_matches", "names_en"].map(load));
  let review = {};
  if (["localhost", "127.0.0.1"].includes(location.hostname))
    review = await fetch("data/local_review.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return { programmes: prepare(p.programmes, n.names, m.matches), fields: g.groups.map((x) => x.group),
    families: f.families, matches: m.matches, review };
}

let rulesOnce = null;
export function loadRules() {
  rulesOnce ??= Promise.all([load("rules"), load("general_rules")])
    .then(([r, g]) => ({ rules: r.rules, general: g.general }))
    .catch((error) => { rulesOnce = null; throw error; });
  return rulesOnce;
}

export function showError(node, error) {
  console.error(error);
  node.hidden = false;
  node.textContent = location.protocol === "file:"
    ? "Open this page through a local server: python3 -m http.server"
    : "The data could not be loaded. Please reload the page.";
}

// The four levels, in plain words. They follow the ILO's own definitions, which look at both the
// average score and how much it varies between tasks. High is the ILO's gradients 3 and 4.
export const LEVELS_OF_EXPOSURE = [
  ["Not exposed", "AI tools hardly touch most of the work"],
  ["Minimal", "They could do parts of a few tasks"],
  ["Moderate", "Mixed: some tasks yes, others no"],
  ["High", "They could do much of the work"],
];
export const exposureLegend = () => el("div", { className: "explain" },
  el("h4", {}, "What the AI exposure labels mean"),
  el("dl", {}, LEVELS_OF_EXPOSURE.map(([band, text]) => el("div", {}, el("dt", {}, exposure(band)), el("dd", {}, text)))),
  el("p", { className: "note" }, "It is about what AI tools could do today. High does not mean the job will go, and Not exposed does not mean it is safe."));

export const exposure = (band) => el("span", { className: "exp" },
  el("i", { className: "sw", style: `background:var(--x${EXPOSURE[band]})` }), band);

export function jobList(jobs, most = Infinity) {
  const row = (j) => el("li", {}, el("span", {}, j.job), exposure(j.exposure));
  const list = el("ul", { className: "jobs" },
    el("li", { className: "jobs-head" }, el("span", {}, "Job"), el("span", {}, "AI exposure")), jobs.slice(0, most).map(row));
  const rest = jobs.slice(most);
  if (!rest.length) return list;
  const extra = rest.map(row);
  const button = el("button", { type: "button", className: "link small", ariaExpanded: "false" }, `Show ${rest.length} more`);
  const last = el("li", {}, button);
  button.onclick = () => {
    const opening = button.getAttribute("aria-expanded") === "false";
    if (opening) last.before(...extra); else extra.forEach((li) => li.remove());
    button.setAttribute("aria-expanded", String(opening));
    button.textContent = opening ? "Show fewer" : `Show ${rest.length} more`;
  };
  list.append(last);
  return list;
}

export const tags = (p, data, extra = [], entry = null) => [
  ...extra.map((t) => el("span", { className: "tag check" }, t)),
  ...labels(p).map((t) => el("span", { className: "tag" }, t)),
  ...(entry?.also ?? []).filter((a) => CONDITIONS[a]).map((a) => el("span", { className: "tag" }, CONDITIONS[a])),
  data.review[p.code] ? el("span", { className: "tag review" }, "To review") : null];

export const merit = (p) => (p.merit === null ? "not given" : `${p.merit.toFixed(2)}%`);

// ---------- one programme ----------
function ruleList(entry) {
  return el("ol", { className: "rule", lang: "ms" }, entry.official.map((point) => el("li", {},
    ruleParts(point).flatMap((parts, i) => [
      i ? el("span", { className: "or" }, "ATAU") : null,
      ...parts.map((part) => part.bullets ? el("ul", {}, part.bullets.map((b) => el("li", {}, b))) : el("div", {}, part.text)),
    ]))));
}

function ruleBlock(p, category, { rules, general }) {
  if (!p.categories.includes(category)) return [el("p", {}, "The guide does not list this programme for this group.")];
  const entry = rules[p.code][category] === "A" ? rules[p.code].A : rules[p.code][category];
  const warn = entry.status !== "parsed" ? "The guide shows no grade rule here. Check the guide or ask the institution."
    : entry.other_rule ? "The guide's wording here can be read in two ways. Check with the institution." : "";
  return [warn ? el("p", { className: "warn" }, warn) : null,
    el("p", { lang: "ms", className: "note" }, general[entry.general].official), ruleList(entry)];
}

function jobsBlock(p, data) {
  if (p.level === "foundation") return [el("p", {}, "A foundation leads to a degree, not straight to a job. Check which degrees it opens in the guide.")];
  const family = data.families.find((f) => f.family === data.matches[p.code]);
  if (!family) return [el("p", {}, "Not added for this field yet.")];
  if (!family.first_jobs.length) return [el("p", {}, "This is a degree. Its jobs are in your results, under Jobs.")];
  return [el("p", { className: "note" }, `Draft match for ${family.family.toLowerCase()}. ${family.match === "close" ? "These are the nearest jobs in the data, not an exact fit. " : ""}US job names.`), jobList(family.first_jobs), exposureLegend(),
    family.degree_course ? el("p", { className: "note" }, `Related degree, for later: ${family.degree_course.toLowerCase()}.`) : null];
}

// year: "A", "B" or "" for both.  status: a line about this student's grades, or "".
export async function openPanel(p, data, { year = "", status = "" } = {}) {
  const panel = $("panel");
  const close = el("button", { type: "button", className: "button" }, "Close");
  close.onclick = () => panel.close();
  panel.onclick = (e) => { if (e.target === panel) panel.close(); };
  const fact = (name, value) => (value ? [el("dt", {}, name), el("dd", {}, value)] : []);
  const ruleBox = el("div", {}, el("p", { className: "note" }, "Loading…"));
  $("panel-body").replaceChildren(
    el("div", { className: "phead" }, el("div", {}, el("h2", { id: "p-name" }, tidyName(p.name)),
      p.en ? el("p", { className: "note" }, `${p.en} (unofficial English)`) : null), close),
    el("div", {}, tags(p, data)),
    status ? el("p", { className: "status" }, status) : "",
    data.review[p.code] ? el("p", { className: "warn" }, `To review: ${data.review[p.code]}`) : "",
    el("dl", { className: "facts" }, fact("Institution", p.institution), fact("Campus", p.campuses.join("; ")),
      fact("Level", `${LEVEL_NAMES[p.level]}, ${lengthText(p)}`), fact("Field", p.group), fact("Code", p.code),
      fact("Average merit", p.merit === null ? "Not given in the guide" : `${merit(p)}. Merit alone does not guarantee a place.`),
      fact("Guide's note", p.note)),
    el("h3", {}, "Entry rule, in the guide's words"), ruleBox,
    el("h3", {}, "First jobs"), ...jobsBlock(p, data).filter(Boolean),
    el("p", { className: "last" }, el("a", { href: GUIDE }, "Open the official guide"), ` and search for ${p.code}.`));
  panel.showModal();
  panel.scrollTop = 0;
  try {
    const rules = await loadRules();
    const same = p.categories.length === 2 && rules.rules[p.code].B === "A";
    const blocks = same && !year ? [["Same rule for SPM taken this year or earlier", "A"]]
      : (year ? [year] : ["A", "B"]).map((c) => [YEARS[c], c]);
    ruleBox.replaceChildren(...blocks.flatMap(([title, c]) => [el("p", {}, el("strong", {}, title)), ...ruleBlock(p, c, rules).filter(Boolean)]));
  } catch {
    ruleBox.replaceChildren(el("p", { className: "warn" }, "The rule could not be loaded. Use the official guide below."));
  }
}
