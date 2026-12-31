// The All programmes view. Data comes from data/processed/, the logic from view.js.
// Nothing chosen here is stored or sent.
import { LEVELS, LEVEL_NAMES, NO_FILTER, countGroups, keep, lengthText, sortBy, tidyName } from "./view.js";
import { $, el, exposureLegend, jobList, loadData, merit, openPanel, plural, showError, tags } from "./common.js";

const PAGE = 25;
let data, programmes, groups, families, matches;
let filter = { ...NO_FILTER }, sort = { key: "name", down: false }, shown = PAGE, matchLabel = "";

const found = (skip) => programmes.filter((p) => keep(p, filter, matches, skip));

function drawTotals(list) {
  $("totals").replaceChildren(...LEVELS.map((level) => el("div", {},
    el("dt", {}, level === "degree" ? "Degree" : `${LEVEL_NAMES[level]}s`),
    el("dd", {}, String(list.filter((p) => p.level === level).length)))));
}

function drawChart() {
  const counts = countGroups(found("group"), groups);
  const most = Math.max(1, ...groups.map((g) => counts[g].total));
  const drawn = groups.filter((g) => counts[g].total || g === filter.group);
  $("chart").replaceChildren(...drawn.map((g) => {
    const parts = LEVELS.filter((l) => counts[g][l]);
    const text = parts.map((l) => plural(counts[g][l], LEVEL_NAMES[l].toLowerCase())).join(", ") || "none";
    const bar = el("button", { type: "button", className: "bar", ariaPressed: String(filter.group === g),
      ariaLabel: `${g}: ${plural(counts[g].total, "programme")} (${text})` },
      el("span", {}, g),
      el("span", { className: "track" }, ...parts.map((l) =>
        el("i", { style: `width:${(100 * counts[g][l]) / most}%;background:var(--${l})` }))),
      el("b", {}, String(counts[g].total)));
    bar.dataset.field = g;
    bar.onclick = () => { set({ group: filter.group === g ? "" : g }); [...$("chart").children].find((b) => b.dataset.field === g)?.focus(); };
    bar.onpointermove = (e) => tip(e, g, parts.map((l) => `${LEVEL_NAMES[l]}: ${counts[g][l]}`));
    bar.onpointerleave = () => { $("tip").hidden = true; };
    return bar;
  }));
  $("counts").replaceChildren(el("table", {},
    el("thead", {}, el("tr", {}, el("th", {}, "Field"), ...LEVELS.map((l) => el("th", { className: "n" }, LEVEL_NAMES[l])), el("th", { className: "n" }, "All"))),
    el("tbody", {}, ...groups.map((g) => el("tr", {}, el("td", {}, g),
      ...LEVELS.map((l) => el("td", { className: "n" }, String(counts[g][l]))), el("td", { className: "n" }, String(counts[g].total)))))));
}

function tip(e, title, lines) {
  if (e.pointerType === "touch") return;
  const box = $("tip");
  box.replaceChildren(el("strong", {}, title), ...lines.map((l) => el("div", {}, l)));
  box.hidden = false;
  box.style.left = `${Math.min(e.clientX + 14, innerWidth - box.offsetWidth - 8)}px`;
  box.style.top = `${Math.min(e.clientY + 14, innerHeight - box.offsetHeight - 8)}px`;
}

const COLUMNS = [["name", "Programme"], ["institution", "Institution"], ["level", "Level"], ["length", "Length"], ["merit", "Average merit"]];
function drawRows(list) {
  $("head").replaceChildren(...COLUMNS.map(([key, name]) => {
    const button = el("button", { type: "button" }, name);
    button.onclick = () => {
      sort = { key, down: sort.key === key ? !sort.down : key === "merit" };
      draw();
      $("head").querySelectorAll("button")[COLUMNS.findIndex(([k]) => k === key)].focus();
    };
    const th = el("th", { scope: "col", className: key === "merit" ? "n" : "" }, button);
    if (sort.key === key) th.setAttribute("aria-sort", sort.down ? "descending" : "ascending");
    return th;
  }));
  const sorted = sortBy(list, sort.key, sort.down);
  $("rows").replaceChildren(...sorted.slice(0, shown).map((p) => {
    const open = el("button", { type: "button", className: "open" }, tidyName(p.name));
    open.onclick = () => openPanel(p, data, { year: filter.year });
    return el("tr", {}, el("td", {}, open, p.en ? el("div", { className: "en" }, p.en) : null, el("div", {}, tags(p, data))), el("td", {}, p.institution),
      el("td", {}, LEVEL_NAMES[p.level]), el("td", {}, lengthText(p)),
      el("td", { className: "n" }, merit(p)));
  }));
  $("none").hidden = list.length > 0;
  $("more").hidden = list.length <= shown;
  $("fewer").hidden = shown <= PAGE;
  $("more").textContent = `Show ${Math.min(PAGE, list.length - shown)} more of ${list.length}`;
}

function drawFamilies() {
  const size = (f) => Object.values(matches).filter((name) => name === f.family).length;
  $("families").replaceChildren(...families.filter((f) => f.match !== "degree" && (!matchLabel || f.match === matchLabel))
    .sort((a, b) => size(b) - size(a) || a.family.localeCompare(b.family)).map((f) => {
      const show = el("button", { type: "button", className: "open" }, f.family);
      show.onclick = () => { filter = { ...NO_FILTER }; set({ family: f.family }); $("h-list").scrollIntoView({ block: "start" }); };
      return el("li", {}, el("div", { className: "top" },
        el("span", {}, show, " ", f.match === "close" ? el("span", { className: "tag close" }, "Nearest match") : null),
        el("span", { className: "exp" }, plural(size(f), "programme"))), jobList(f.first_jobs));
    }));
  for (const b of $("match").children) b.setAttribute("aria-pressed", String(b.dataset.match === matchLabel));
}

function drawActive(list) {
  $("count").textContent = list.length === programmes.length ? plural(list.length, "programme") : `${list.length} of ${programmes.length} programmes`;
  const chips = [["group", filter.group], ["family", filter.family && `Job family: ${filter.family}`]].filter(([, text]) => text);
  $("chips").replaceChildren(...chips.map(([key, text]) => {
    const chip = el("button", { type: "button", className: "chip", ariaLabel: `Remove filter: ${text}` }, `${text} ×`);
    chip.onclick = () => { set({ [key]: "" }); $("filters").elements.text.focus(); };
    return chip;
  }));
  $("clear").hidden = Object.values(filter).every((v) => !v);
}

function draw() {
  const list = found();
  drawActive(list); drawTotals(list); drawChart(); drawRows(list);
}
function set(change) {
  filter = { ...filter, ...change };
  shown = PAGE;
  for (const field of $("filters").elements) if (field.name) field.value = filter[field.name];
  draw();
}

// ---------- start ----------
async function start() {
  data = await loadData();
  ({ programmes, families, matches } = data);
  const all = countGroups(programmes, data.fields);
  groups = Object.keys(all).sort((a, b) => all[b].total - all[a].total);

  const form = $("filters");
  form.elements.level.append(el("option", { value: "" }, "All levels"), ...LEVELS.map((l) => el("option", { value: l }, LEVEL_NAMES[l])));
  form.elements.institution.append(el("option", { value: "" }, "All institutions"),
    ...[...new Set(programmes.map((x) => x.institution))].sort().map((i) => el("option", { value: i }, i)));
  $("legend").append(...LEVELS.map((l) => el("li", {}, el("i", { className: "sw", style: `background:var(--${l})` }), LEVEL_NAMES[l])));

  form.oninput = (e) => set({ [e.target.name]: e.target.value });
  form.onsubmit = (e) => e.preventDefault();
  $("clear").onclick = () => { set({ ...NO_FILTER }); form.elements.text.focus(); };
  $("fewer").onclick = () => { shown = PAGE; draw(); $("h-list").scrollIntoView({ block: "start" }); $("more").focus({ preventScroll: true }); };
  $("more").onclick = () => { const first = shown; shown += PAGE; draw(); $("rows").children[first]?.querySelector("button").focus(); };
  $("match").onclick = (e) => { if (e.target.dataset.match !== undefined) { matchLabel = e.target.dataset.match; drawFamilies(); } };
  $("legend-programmes").append(exposureLegend());
  set({}); drawFamilies();
}
export const startProgrammes = () => start().catch((error) => showError($("count"), error));
