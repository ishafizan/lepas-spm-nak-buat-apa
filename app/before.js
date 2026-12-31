// The "Before university" tab: Form 6, matriculation and A-levels side by side. Where to go is in where.js.
import { el } from "./common.js";

const ANSWER = { meets: "Meets the minimum", check: "Check with the ministry", not: "Not met", closed: "Not open to you" };
export const STREAM = { science: "Science", social: "Social science (arts)", religious: "Social science (religious)" };
const TERRITORY = "Kuala Lumpur, Putrajaya or Labuan"; // one choice in the Money tab
export const isOpen = (s) => s.answer === "meets" || s.answer === "check";

// "3 of 6 streams open to your grades"
export function streamNote(streams) {
  const n = streams.filter((s) => s.answer === "meets").length, c = streams.filter((s) => s.answer === "check").length;
  return { count: n, note: n ? `${n} of ${streams.length} streams open to your grades` : c ? "Check with the ministry" : "Your grades do not meet the minimum" };
}

// Form 6 schools that fit the choices. No page code.
export const findSchools = (list, { state, district = "", stream = "", subject = "" }) => list.filter((s) =>
  s.state === state && (!district || s.district === district) && (!stream || s.streams[stream])
  && (!subject || Object.entries(s.streams).some(([id, codes]) => (!stream || id === stream) && codes.includes(subject))));

export const homeState = (home) => (home === TERRITORY ? "Kuala Lumpur" : home);

const streamList = (streams, line) => el("ul", { className: "streams" }, streams.map((s) =>
  el("li", {}, el("div", {}, el("b", {}, s.name), el("span", { className: `ans ${s.answer}` }, ANSWER[s.answer])),
    line(s) ? el("small", {}, line(s)) : null)));

const list = (rows) => el("dl", { className: "facts" }, rows.flatMap(([name, ...value]) => [el("dt", {}, name), el("dd", {}, ...value)]));
// open on a wide screen, folded on a phone
const facts = (rows) => el("details", { className: "inside", open: matchMedia("(min-width: 721px)").matches }, el("summary", {}, "Time, cost and getting in"), list(rows));
const link = (href, text) => el("a", { href }, text);

function form6Card(f, streams) {
  return el("section", {}, el("h3", {}, "Form 6 (STPM)"),
    streamList(streams, (s) => (s.id === "science" ? "Credits in 3 science or technical subjects" : "3 credits from different subject groups, with good enough grades")),
    facts([["Time", "1½ years, in a school"], ["Exam", "STPM. Accepted here and abroad"],
      ["Cost", "No exam fee for students in government schools. Ask the school about other fees"],
      ["Getting in", `${f.conditions} See your offer on the ministry's `, link(f.offers, "Form 6 page"), "."]]),
    el("p", { className: "note" }, "Religious schools have their own rule, not checked here. ", link(f.sources[0], "Ministry's rule"), ", checked 31 December 2026."));
}

function matriculationCard(m, streams) {
  return el("section", {}, el("h3", {}, "Matriculation"),
    streamList(streams, (s) => [s.time === "2 years" ? "2 years." : "", s.note ?? ""].filter(Boolean).join(" ")),
    facts([["Time", "1 year, or 2 for four semesters. You live at the college"], ["Exam", "The ministry's matriculation exam, made for degrees in Malaysia"],
      ["Cost", `RM${m.streams[0].fee} to register for the first year, or RM${m.streams.at(-1).fee} for accounting, plus RM150 for the MUET English test. Students who qualify get RM250 a month for 10 months`],
      ["Getting in", `${m.conditions} ${m.dates} Apply at the `, link(m.portal, "matriculation portal"), "."]]),
    el("p", { className: "note" }, `${m.source_note} `, link(m.sources[0], "Source"), ", checked 31 December 2026."));
}

const aLevels = (jump) => el("section", {}, el("h3", {}, "A-levels"),
  list([["Your grades", "Each college sets its own minimum, so ask the college"], ["Exam", "A-levels, set in the UK"],
    ["Cost", "Private colleges charge fees. Some sponsors pay for it, such as Bank Negara Malaysia and Shell. See ", jump("Money", "money"), "."]]),
  el("p", { className: "note" }, "Colleges and fees are not in this app yet."));

export function beforeTab({ routes, form6Streams, matricStreams, jump, visit }) {
  const find = (text, where) => { const b = el("button", { type: "button", className: "button" }, text); b.onclick = () => visit(where); return b; };
  const six = form6Card(routes.form6, form6Streams), matric = matriculationCard(routes.matriculation, matricStreams);
  six.append(find("Find a school", "form6"));
  matric.append(find("Find a college", "matriculation"));
  return [el("h2", {}, "Form 6, matriculation or A-levels?"),
    el("p", { className: "note" }, "All three prepare you for a degree. Meeting the minimum is not an offer."),
    el("div", { className: "three" }, six, matric, aLevels(jump))];
}
