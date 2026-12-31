// The "Before university" tab: Form 6, matriculation and A-levels side by side, and where to go in one state.
// Nothing here is stored. The state is shared with the Money tab, in memory only.
import { el, plural } from "./common.js";

const ANSWER = { meets: "Meets the minimum", check: "Check with the ministry", not: "Not met", closed: "Not open to you" };
const STREAM = { science: "Science", social: "Social science (arts)", religious: "Social science (religious)" };
const TERRITORY = "Kuala Lumpur, Putrajaya or Labuan"; // one choice in the Money tab
const isOpen = (s) => s.answer === "meets" || s.answer === "check";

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

const aLevels = () => el("section", {}, el("h3", {}, "A-levels"),
  list([["Your grades", "Each college sets its own minimum, so ask the college"], ["Exam", "A-levels, set in the UK"],
    ["Cost", "Private colleges charge fees. Some sponsors pay for it, such as Bank Negara Malaysia and Shell. See Money"]]),
  el("p", { className: "note" }, "Colleges and fees are not in this app yet."));

function schoolRow(s, names) {
  return el("li", {}, el("div", {}, el("b", {}, s.name), s.name.startsWith("Kolej Tingkatan Enam") ? el("span", { className: "tag" }, "Form 6 college") : null),
    el("div", { className: "meta" }, [[s.town, s.post].filter(Boolean).join(" "), s.district && s.district !== s.town ? `${s.district} district` : ""].filter(Boolean).join(" · ") || s.state),
    Object.entries(s.streams).map(([id, codes]) => el("div", { className: "subjects" }, el("b", {}, `${STREAM[id]}: `), codes.map((c) => names[c]).join(", "))));
}

// view: { state, where, district, stream, subject }. pick(change) updates it and draws the tab again.
export function beforeTab({ routes, six, form6Streams, matricStreams, view, pick, select, more }) {
  const { form6: f, matriculation: m } = routes;
  const state = view.state, schools = findSchools(six.schools, { state });
  const states = [...new Set(six.schools.map((s) => s.state))].sort();
  const openIds = new Set(matricStreams.filter(isOpen).map((s) => s.at ?? s.id));
  const title = (id) => m.streams.find((s) => s.id === id).name;
  const colleges = m.colleges.filter((c) => c.state === state);
  const out = [el("h2", {}, "Form 6, matriculation or A-levels?"),
    el("p", { className: "note" }, "All three prepare you for a degree. Meeting the minimum is not an offer."),
    el("div", { className: "three" }, form6Card(f, form6Streams), matriculationCard(m, matricStreams), aLevels()),
    el("h2", { className: "where" }, "Where could you go?"),
    el("div", { className: "tools" }, select("State", state, [["", "Choose"], ...states.map((s) => [s, s])], (v) => pick({ state: v, district: "", subject: "" })))];
  if (!state) return [...out, el("p", {}, `Choose a state to see its Form 6 schools and matriculation colleges. There are ${six.schools.length} schools and ${m.colleges.length} colleges.`)];

  const seg = el("div", { className: "seg", role: "group", ariaLabel: "Show" }, [["form6", `Form 6 schools (${schools.length})`], ["matriculation", `Matriculation (${colleges.length})`]].map(([id, text]) => {
    const b = el("button", { type: "button", ariaPressed: String(view.where === id) }, text);
    b.onclick = () => pick({ where: id }, ".seg [aria-pressed=\"true\"]");
    return b;
  }));
  if (view.where === "matriculation") return [...out, seg,
    el("ul", { className: "schools" }, colleges.map((c) => el("li", {}, el("b", {}, c.name),
      el("div", { className: "subjects" }, c.streams.map((id) => `${title(id)}${openIds.has(id) ? " (open to your grades)" : ""}`).join(", "))))),
    el("p", { className: "note" }, colleges.length ? "Colleges take students from other states too." : "No matriculation college in this state. Colleges take students from other states, so try a state nearby.")];

  const districts = [...new Set(schools.map((s) => s.district).filter(Boolean))].sort();
  const inStream = view.stream ? schools.filter((s) => s.streams[view.stream]) : schools;
  const codes = Object.keys(six.subjects).filter((c) => inStream.some((s) => Object.entries(s.streams).some(([id, list]) => (!view.stream || id === view.stream) && list.includes(c))));
  const found = findSchools(six.schools, view);
  const rows = found.map((s) => schoolRow(s, six.subjects));
  return [...out, seg, el("div", { className: "tools" },
      select("Stream", view.stream, [["", "Any"], ...Object.entries(STREAM)], (v) => pick({ stream: v, subject: "" })),
      select("Teaches", view.subject, [["", "Any subject"], ...codes.map((c) => [c, six.subjects[c]]).sort((a, b) => a[1].localeCompare(b[1]))], (v) => pick({ subject: v })),
      districts.length > 1 ? select("District", view.district, [["", "All"], ...districts.map((d) => [d, d])], (v) => pick({ district: v })) : null),
    el("p", { ariaLive: "polite" }, el("b", {}, plural(found.length, "school"))),
    ...(found.length ? more(rows) : [el("p", {}, "None for these choices. Try Any subject, or All districts.")]),
    el("p", { className: "note" }, "The list is not a ranking, and the ministry's page gives no results by school. A school may not run every subject each year, so ask before you choose. ",
      link(six.meta.source, "Ministry of Education's list"), ", checked 31 December 2026.")];
}
