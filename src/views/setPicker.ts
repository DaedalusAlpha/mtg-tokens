import { SET_GROUP_LABEL, SET_GROUP_ORDER } from "../catalog.ts";
import { escapeHtml } from "../dom.ts";
import { checkIconSvg, searchIconSvg } from "../icons.ts";
import { searchSets, type SetMatch } from "../search.ts";
import type { AppState } from "../state.ts";
import { loadSetGroupFilter, saveSetGroupFilter } from "../storage.ts";
import type { SetGroup, TokenSet } from "../types.ts";
import { bindModeSwitch, modeSwitchHtml } from "./modeSwitch.ts";
import { setBadgeHtml } from "./setBadge.ts";

let searchQuery = "";
let listScrollTop = 0;
// Empty means no group filter — every set is shown.
const selectedGroups = new Set<string>(loadSetGroupFilter());

export function renderSetPicker(root: HTMLElement, app: AppState): void {
  const hasProgress = app.selectedSetCodes.length > 0 || app.hasAnyLoggedCounts();

  root.innerHTML = `
    <div class="screen">
      <header class="header">
        <div class="header-title-row">
          <h1>New Token Checklist</h1>
          ${hasProgress ? `<button type="button" class="reset-link" id="reset-btn">Reset</button>` : ""}
        </div>
        ${modeSwitchHtml("set")}
        <p class="subtitle">Pick the Deckbox token sets you want to log</p>
        <div class="search-box">
          ${searchIconSvg()}
          <input type="text" id="set-search" placeholder="Search sets or tokens..." value="${escapeHtml(searchQuery)}" autocomplete="off">
        </div>
      </header>

      ${app.catalogStatus === "loaded" ? `<div class="chip-row chip-row-wrap" id="set-group-chips">${groupChipsHtml(app.allSets)}</div>` : ""}

      <div class="row-toolbar picker-toolbar" id="picker-toolbar" hidden>
        <span class="visible-label" id="shown-label"></span>
        <button type="button" class="chip" id="select-all-btn"></button>
      </div>

      <div class="list" id="set-list"></div>

      <footer class="sticky-footer">
        <span class="muted" id="selected-label"></span>
        <button class="btn-primary" id="build-btn">Build Checklists</button>
      </footer>
    </div>
  `;

  const listEl = root.querySelector<HTMLDivElement>("#set-list")!;
  const footerLabel = root.querySelector<HTMLSpanElement>("#selected-label")!;
  const buildBtn = root.querySelector<HTMLButtonElement>("#build-btn")!;
  const searchInput = root.querySelector<HTMLInputElement>("#set-search")!;
  const toolbarEl = root.querySelector<HTMLDivElement>("#picker-toolbar")!;
  const shownLabel = root.querySelector<HTMLSpanElement>("#shown-label")!;
  const selectAllBtn = root.querySelector<HTMLButtonElement>("#select-all-btn")!;
  // Codes of the sets the current search and group chips show, for "Select all".
  let shownCodes: string[] = [];

  function renderToolbar(): void {
    toolbarEl.hidden = shownCodes.length === 0;
    const n = shownCodes.length;
    const allSelected = n > 0 && shownCodes.every((c) => app.selectedSetCodes.includes(c));
    shownLabel.textContent = `${n} set${n === 1 ? "" : "s"} shown`;
    selectAllBtn.textContent = allSelected ? `Deselect all ${n}` : `Select all ${n}`;
    selectAllBtn.classList.toggle("active", allSelected);
  }

  function renderList(): void {
    shownCodes = [];
    renderToolbar();
    if (app.catalogStatus === "loading") {
      listEl.innerHTML = `<p class="status-msg">Loading token catalog…</p>`;
      return;
    }
    if (app.catalogStatus === "error") {
      listEl.innerHTML = `<p class="status-msg error">Couldn't load the token catalog. Check your connection and reload.</p>`;
      return;
    }

    const inGroup = app.allSets.filter((s) => selectedGroups.size === 0 || selectedGroups.has(s.group));
    const matches = searchSets(inGroup, app.allTokens, searchQuery);

    if (matches.length === 0) {
      const msg = searchQuery.trim()
        ? `No sets or tokens match "${escapeHtml(searchQuery)}"${selectedGroups.size ? " in the selected groups" : ""}.`
        : "No sets in the selected groups.";
      listEl.innerHTML = `<p class="status-msg">${msg}</p>`;
      return;
    }

    shownCodes = matches.map((m) => m.set.code);
    renderToolbar();
    listEl.innerHTML = matches.map((m) => setRowHtml(m, app.selectedSetCodes.includes(m.set.code))).join("");
    listEl.scrollTop = listScrollTop;
  }

  function renderFooter(): void {
    const n = app.selectedSetCodes.length;
    footerLabel.textContent = n === 0 ? "No sets selected" : `${n} set${n > 1 ? "s" : ""} selected`;
    buildBtn.classList.toggle("disabled", n === 0);
    buildBtn.disabled = n === 0;
  }

  renderList();
  renderFooter();

  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value;
    listScrollTop = 0;
    renderList();
  });

  const chipsEl = root.querySelector<HTMLDivElement>("#set-group-chips");
  chipsEl?.addEventListener("click", (event) => {
    const chip = (event.target as HTMLElement).closest<HTMLElement>("[data-set-group]");
    if (!chip) return;
    const group = chip.dataset.setGroup!;
    if (group === "") selectedGroups.clear();
    else if (selectedGroups.has(group)) selectedGroups.delete(group);
    else selectedGroups.add(group);
    saveSetGroupFilter([...selectedGroups]);
    chipsEl.innerHTML = groupChipsHtml(app.allSets);
    listScrollTop = 0;
    renderList();
  });

  listEl.addEventListener("scroll", () => {
    listScrollTop = listEl.scrollTop;
  });

  listEl.addEventListener("click", (event) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>("[data-code]");
    if (row) app.toggleSetSelection(row.dataset.code!);
  });

  buildBtn.addEventListener("click", () => app.goToChecklist());

  bindModeSwitch(root, app);

  selectAllBtn.addEventListener("click", () => app.toggleSetsSelection(shownCodes));

  root.querySelector("#reset-btn")?.addEventListener("click", () => {
    const logged = app.totalLoggedCount();
    if (logged > 0) {
      const ok = window.confirm(
        `This clears ${logged} logged token${logged === 1 ? "" : "s"} and your selected sets. Continue?`,
      );
      if (!ok) return;
    }
    app.resetForNewChecklist();
  });
}

/** "All sets", then one chip per set group that exists in the catalog. */
function groupChipsHtml(sets: TokenSet[]): string {
  const present = new Set<SetGroup>(sets.map((s) => s.group));
  const chip = (group: string, label: string, active: boolean) =>
    `<button type="button" class="chip ${active ? "active" : ""}" data-set-group="${escapeHtml(group)}" aria-pressed="${active}">${escapeHtml(label)}</button>`;
  return [
    chip("", "All sets", selectedGroups.size === 0),
    ...SET_GROUP_ORDER.filter((g) => present.has(g)).map((g) => chip(g, SET_GROUP_LABEL[g], selectedGroups.has(g))),
  ].join("");
}

function setRowHtml({ set, tokenHits }: SetMatch, selected: boolean): string {
  const dfc = set.dfcCount ? ` · ${set.dfcCount} double-sided` : "";
  const hits = tokenHits.length
    ? `<div class="set-hits">Has ${escapeHtml(tokenHits.slice(0, 3).join(", "))}${tokenHits.length > 3 ? ` +${tokenHits.length - 3} more` : ""}</div>`
    : "";
  return `
    <button type="button" class="set-row ${selected ? "selected" : ""}" data-code="${escapeHtml(set.code)}" aria-pressed="${selected}">
      ${setBadgeHtml(set.code, set.name)}
      <div class="set-info">
        <div class="set-name">${escapeHtml(set.name)}</div>
        <div class="set-meta">${escapeHtml(set.code)} · ${set.tokenCount} token${set.tokenCount === 1 ? "" : "s"}${dfc}</div>
        ${hits}
      </div>
      ${selected ? `<div class="set-check">${checkIconSvg()}</div>` : `<div class="set-check-empty"></div>`}
    </button>
  `;
}
