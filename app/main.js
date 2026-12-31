// One page, two views. Switching view does not reload, so grades stay in memory and are never stored.
import { $ } from "./common.js";
import { startProgrammes } from "./dashboard.js";
import { startResults } from "./results.js";

const VIEWS = {
  "#my-results": { box: "view-results", heading: "h-results", title: "Lepas SPM, nak buat apa?", start: startResults },
  "#programmes": { box: "view-programmes", heading: "h-programmes", title: "Search all programmes | Lepas SPM, nak buat apa?", start: startProgrammes },
};
const scrolled = {};
let now = "";

function show(first = false) {
  const next = VIEWS[location.hash] ? location.hash : "#my-results";
  if (next === now) return;
  if (now) scrolled[now] = last;
  now = next;
  for (const [hash, view] of Object.entries(VIEWS)) {
    $(view.box).hidden = hash !== now;
    const link = document.querySelector(`.nav a[href="${hash}"]`);
    if (hash === now && !link.classList.contains("home")) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
  }
  const view = VIEWS[now];
  document.title = view.title;
  if (!view.started) { view.started = true; view.start(); }
  scrollTo({ top: scrolled[now] ?? 0 });
  if (!first) [...$(view.box).querySelectorAll("h1")].find((h) => h.offsetParent)?.focus({ preventScroll: true });
}

const belanja = $("belanja");
$("susu").onclick = () => { belanja.showModal(); $("h-belanja").focus(); };
$("belanja-close").onclick = () => belanja.close();
belanja.onclick = (e) => { if (e.target === belanja) belanja.close(); };

$("btc-copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("btc").textContent); $("btc-said").textContent = "Copied. Check it after you paste."; }
  catch { getSelection().selectAllChildren($("btc")); $("btc-said").textContent = "Selected. Copy it from here."; }
};

let last = 0; // where this view was, before the browser moves the page
addEventListener("scroll", () => { last = scrollY; }, { passive: true });
addEventListener("hashchange", () => show());
history.scrollRestoration = "manual";
show(true);
