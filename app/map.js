// The map: state outlines and points, drawn here as SVG. No map service, so no one else sees who looks at it.
import { $ } from "./common.js";
import { box, project } from "./geo.js";

const svg = (tag, props = {}, ...children) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
  node.append(...children);
  return node;
};
const round = (n) => Math.round(n * 10) / 10;
const outline = (rings) => rings.map((ring) => `M${ring.map((p) => project(p).map(round).join(" ")).join("L")}Z`).join("");
// A line of no length with round ends is a dot that stays the same size at every zoom.
const dot = (at, className) => svg("path", { d: `M${project(at).map(round).join(" ")}h0`, class: className });

// points: [{ id, at, name }], those that fit the choices. others: points shown pale. chosen: an id. me: [lon, lat] or null.
export function drawMap({ states, state, points, others = [], chosen, me, label, onState, onPoint }) {
  const [x, y, w, h] = box(state ? states[state] : Object.values(states).flat(), state ? 0.06 : 0.01);
  const map = svg("svg", { viewBox: [x, y, w, h].map(round).join(" "), role: "img", "aria-label": label, class: state ? "map one" : "map" });
  for (const [name, rings] of Object.entries(states)) {
    const land = svg("path", { d: outline(rings), class: name === state ? "land on" : "land" });
    land.dataset.state = name;
    map.append(land);
  }
  map.append(...others.map((p) => dot(p.at, "pt pale")), ...points.filter((p) => p.id !== chosen).map((p) => dot(p.at, "pt")));
  const main = points.find((p) => p.id === chosen);
  if (main) map.append(dot(main.at, "pt chosen"));
  if (me) map.append(dot(me, "pt me"));

  const near = (e, most) => {
    const at = map.getScreenCTM();
    let best = null, distance = most;
    for (const p of state ? points : []) {
      const [px, py] = project(p.at), d = Math.hypot(px * at.a + at.e - e.clientX, py * at.d + at.f - e.clientY);
      if (d < distance) { best = p; distance = d; }
    }
    return best;
  };
  const tip = $("tip"), hide = () => { tip.hidden = true; };
  map.onpointermove = (e) => {
    if (e.pointerType !== "mouse") return;
    const p = near(e, 14), text = p?.name ?? e.target.dataset?.state;
    map.style.cursor = text ? "pointer" : "";
    if (!text) return hide();
    tip.textContent = text;
    tip.hidden = false;
    tip.style.left = `${Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8)}px`;
    tip.style.top = `${e.clientY + 16}px`;
  };
  map.onpointerleave = hide;
  map.onclick = (e) => {
    hide();
    const p = near(e, 24), other = e.target.dataset?.state;
    if (p) onPoint(p.id); else if (other && other !== state) onState(other);
  };
  return map;
}
