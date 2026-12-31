// The "Where to go" tab: Form 6 schools and matriculation colleges on a map and in a list.
// The state is shared with the Money tab. Choices and location stay in this page's memory only.
import { el, plural } from "./common.js";
import { STREAM, findSchools, isOpen } from "./before.js";
import { km, nearest } from "./geo.js";
import { drawMap } from "./map.js";

const link = (href, text) => el("a", { href }, text);
const mapLink = ([lon, lat]) => link(`https://www.google.com/maps/search/?api=1&query=${lat},${lon}`, "Open in Google Maps");
const away = (n) => `about ${n < 10 ? Math.max(1, Math.round(n)) : Math.round(n)} km away`;
const dots = (parts) => parts.filter(Boolean).flatMap((part, i) => (i ? [" · ", part] : [part]));
const call = (phone) => (phone ? link(`tel:${phone.replace("-", "")}`, phone) : null);

const subjectLines = (s, names) => Object.entries(s.streams).map(([id, codes]) =>
  el("div", { className: "subjects" }, el("b", {}, `${STREAM[id]}: `), codes.map((c) => names[c]).join(", ")));

function schoolRow(s, names) {
  return el("li", {}, el("div", {}, el("b", {}, s.name), s.name.startsWith("Kolej Tingkatan Enam") ? el("span", { className: "tag" }, "Form 6 college") : null),
    el("div", { className: "meta" }, dots([[s.town, s.post].filter(Boolean).join(" ") || s.state, s.district && s.district !== s.town ? `${s.district} district` : "", s.km === undefined ? "" : away(s.km)])),
    subjectLines(s, names),
    el("div", { className: "meta" }, dots([call(s.phone), mapLink(s.at)])));
}

// view: { state, where, district, stream, subject, chosen, me, note }. pick(change, focus) updates it and draws the tab again.
export function whereTab({ routes, six, places, matricStreams, view, pick, select, more, locate, jump }) {
  const { matriculation: m } = routes, { state, me } = view;
  const schools = six.schools.map((s) => ({ ...s, ...places.schools[s.code], id: s.code }));
  const colleges = m.colleges.map((c) => ({ ...c, ...places.colleges[c.name], id: c.name }));
  const six6 = view.where !== "matriculation", all = six6 ? schools : colleges;
  const far = (list) => (me ? list.map((s) => ({ ...s, km: km(me, s.at) })).sort((a, b) => a.km - b.km) : list);
  const here = all.filter((s) => s.state === state);
  const found = !state ? all : six6 ? findSchools(here, view) : here;
  const ids = new Set(found.map((s) => s.id));
  const chosen = found.find((s) => s.id === view.chosen);
  const states = [...new Set(six.schools.map((s) => s.state))].sort();
  const count = (list) => (state ? list.filter((s) => s.state === state).length : list.length);
  const openIds = new Set(matricStreams.filter(isOpen).map((s) => s.at ?? s.id));

  const find = el("button", { type: "button", className: "button" }, "Use my location");
  find.onclick = locate;
  const seg = el("div", { className: "seg", role: "group", ariaLabel: "Show" }, [["form6", `Form 6 schools (${count(schools)})`], ["matriculation", `Matriculation (${count(colleges)})`]].map(([id, text]) => {
    const b = el("button", { type: "button", ariaPressed: String(view.where === id) }, text);
    b.onclick = () => pick({ where: id, chosen: "" }, ".seg [aria-pressed=\"true\"]");
    return b;
  }));
  const kind = six6 ? "Form 6 school" : "matriculation college";
  const map = drawMap({ states: places.states, state, points: found, others: here.filter((s) => !ids.has(s.id)), chosen: chosen?.id, me,
    label: `Map of ${state || "Malaysia"} with ${plural(found.length, kind)}. The same places are in the list below.`,
    onState: (next) => pick({ state: next, district: "", subject: "", chosen: "" }, "select"), onPoint: (id) => pick({ chosen: id }) });

  // what the dots mean, only for the kinds that are on the map now
  const legend = el("ul", { className: "legend dots" }, [
    ["", state && six6 && found.length < here.length ? "Fits your choices" : six6 ? "Form 6 school" : "Matriculation college", found.length],
    ["pale", "Does not fit your choices", found.length < here.length], ["chosen", "The one you chose", chosen], ["me", "You are here", me],
  ].filter(([, , show]) => show).map(([kindOf, text]) => el("li", {}, el("i", { className: `dot ${kindOf}` }), text)));

  const collegeRow = (c) => el("li", {}, el("b", {}, c.name),
    c.km === undefined ? null : el("div", { className: "meta" }, away(c.km)),
    el("div", { className: "subjects" }, c.streams.map((id) => `${m.streams.find((s) => s.id === id).name}${openIds.has(id) ? " (open to your grades)" : ""}`).join(", ")),
    el("div", { className: "meta" }, dots([link(c.site, c.name.startsWith("Kolej MARA") ? "MARA's website" : "Official website"), link(m.portal, "Apply here"), mapLink(c.at)])));
  const row = (s) => (six6 ? schoolRow(s, six.subjects) : collegeRow(s));

  const codes = Object.keys(six.subjects).filter((c) => here.some((s) => Object.entries(s.streams).some(([id, list]) => (!view.stream || id === view.stream) && list.includes?.(c))));
  const districts = [...new Set(here.map((s) => s.district).filter(Boolean))].sort();
  const filters = six6 && state ? el("div", { className: "tools" },
    select("Stream", view.stream, [["", "Any"], ...Object.entries(STREAM)], (v) => pick({ stream: v, subject: "" })),
    select("Teaches", view.subject, [["", "Any subject"], ...codes.map((c) => [c, six.subjects[c]]).sort((a, b) => a[1].localeCompare(b[1]))], (v) => pick({ subject: v })),
    districts.length > 1 ? select("District", view.district, [["", "All"], ...districts.map((d) => [d, d])], (v) => pick({ district: v })) : null) : null;

  // Near a border, the closest school can be in the next state.
  const over = me && state ? nearest(me, all, six6 ? 10 : 3).map((x) => x.school.state).filter((s) => s !== state) : [];
  const next = over[0], cross = next ? el("p", { className: "note" }, `${over.length} of the ${six6 ? 10 : 3} nearest to you ${over.length === 1 ? "is" : "are"} in another state. `,
    (() => { const b = el("button", { type: "button", className: "link" }, `Show ${next}`); b.onclick = () => pick({ state: next, district: "", subject: "", chosen: "" }, "select"); return b; })()) : null;

  const sources = six6 ? el("p", { className: "note" }, "This is not a ranking, and the ministry gives no results by school. A school may not run every subject each year, so call before you choose. The ministry's list has no school websites. Schools and subjects: ",
      link(six.meta.source, "Ministry of Education, Form 6"), ", checked 31 December 2026. Places on the map and phone numbers: ", link(places.meta.points_source, "Ministry of Education, January 2020"), ", so a number may have changed.")
    : el("p", { className: "note" }, "Colleges take students from other states too. They are placed by postcode, so the points are approximate. Websites: ", link(places.meta.colleges_source, "Ministry of Education"), ", checked 31 December 2026.");

  return [el("h2", {}, "Where could you go?"),
    el("p", { className: "note" }, "Form 6 schools and matriculation colleges. To compare the two, see ", jump("Before university", "before"), ". Universities, polytechnics and community colleges are under ", jump("Programmes", "programmes"), "."),
    el("div", { className: "tools" }, select("State", state, [["", "All of Malaysia"], ...states.map((s) => [s, s])], (v) => pick({ state: v, district: "", subject: "", chosen: "" })), find),
    el("p", { className: "note", ariaLive: "polite" }, view.note || "Your browser asks you first. Your location stays on your device: this site does not save or send it."),
    seg, filters, legend, map,
    el("p", { className: "note" }, state ? "Choose a point to see the school." : "Choose a state on the map or in the list."),
    chosen ? el("ul", { className: "schools chosen", ariaLive: "polite" }, row(me ? { ...chosen, km: km(me, chosen.at) } : chosen)) : null,
    ...(!state && six6 ? [] : [el("h3", { ariaLive: "polite" }, `${plural(found.length, kind)}${state ? ` in ${state}` : ""}${me ? ", nearest first" : ""}`), cross,
      ...(found.length ? more(far(found).map(row)) : [el("p", {}, six6 ? "None for these choices. Try Any subject, or All districts." : "None in this state. Try a state nearby.")])]),
    sources];
}
