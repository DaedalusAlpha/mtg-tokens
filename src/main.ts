import "./style.css";
import { buildDeckboxCsv, saveCsv } from "./csv.ts";
import { filterTokens } from "./search.ts";
import { countKey, type Catalog, type Counts, type Token } from "./types.ts";

const STORAGE_KEY = "mtg-tokens:counts";
const MAX_RESULTS = 200;

let catalog: Token[] = [];
let counts: Counts = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `
  <header>
    <h1>Token Intake</h1>
    <input id="q" type="search" placeholder="Search tokens, e.g. spirit powerstone" autocomplete="off" />
    <label class="dfc"><input id="dfc" type="checkbox" /> Double-sided only</label>
  </header>
  <main id="list"></main>
  <footer>
    <span id="summary"></span>
    <button id="clear" type="button">Clear</button>
    <button id="export" type="button">Export Deckbox CSV</button>
  </footer>
`;

const q = app.querySelector<HTMLInputElement>("#q")!;
const dfc = app.querySelector<HTMLInputElement>("#dfc")!;
const list = app.querySelector<HTMLElement>("#list")!;
const summary = app.querySelector<HTMLElement>("#summary")!;

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(counts));
}

function updateSummary() {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  summary.textContent = `${total} token${total === 1 ? "" : "s"} logged`;
}

function counter(t: Token, foil: boolean): string {
  const n = counts[countKey(t, foil)] ?? 0;
  return `<span class="counter${foil ? " foil" : ""}" data-key="${countKey(t, foil)}">
    <button data-d="-1" aria-label="minus">−</button><b>${n}</b><button data-d="1" aria-label="plus">+</button>
    <small>${foil ? "Foil" : ""}</small></span>`;
}

function render() {
  const hits = filterTokens(catalog, q.value, dfc.checked);
  const shown = hits.slice(0, MAX_RESULTS);
  list.innerHTML =
    shown
      .map(
        (t) => `<div class="row${t.doubleFaced ? " dfc" : ""}">
          <div class="info"><div class="name">${t.name}</div>
          <div class="meta">${t.edition} #${t.number} · ${t.type}</div></div>
          <div class="counts">${counter(t, false)}${counter(t, true)}</div></div>`,
      )
      .join("") + (hits.length > MAX_RESULTS ? `<p class="more">${hits.length - MAX_RESULTS} more, refine your search</p>` : "");
  updateSummary();
}

list.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-d]");
  const wrap = btn?.closest<HTMLElement>(".counter");
  if (!btn || !wrap) return;
  const key = wrap.dataset.key!;
  const next = Math.max(0, (counts[key] ?? 0) + Number(btn.dataset.d));
  if (next) counts[key] = next;
  else delete counts[key];
  wrap.querySelector("b")!.textContent = String(next);
  save();
  updateSummary();
});

q.addEventListener("input", render);
dfc.addEventListener("change", render);

app.querySelector("#export")!.addEventListener("click", () => {
  const date = new Date().toISOString().slice(0, 10);
  void saveCsv(`deckbox-tokens-${date}.csv`, buildDeckboxCsv(catalog, counts));
});

app.querySelector("#clear")!.addEventListener("click", () => {
  if (!Object.keys(counts).length) return;
  counts = {};
  save();
  render();
});

fetch("./catalog.json")
  .then((r) => r.json() as Promise<Catalog>)
  .then((c) => {
    catalog = c.tokens;
    render();
  })
  .catch((err) => {
    list.innerHTML = `<p class="error">Couldn't load catalog.json: ${err}</p>`;
  });
