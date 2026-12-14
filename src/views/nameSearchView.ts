import { deckboxUrl, imageUrl, KIND_STYLE, printingNoteLabel, tokenFaces, tokenKind, variantKey } from "../catalog.ts";
import { escapeHtml } from "../dom.ts";
import { foilStarSvg, searchIconSvg } from "../icons.ts";
import { groupByName, searchByName, type NameGroup } from "../nameSearch.ts";
import type { AppState } from "../state.ts";
import type { Token } from "../types.ts";
import { bindModeSwitch, modeSwitchHtml } from "./modeSwitch.ts";
import { badgeText } from "./setBadge.ts";

/** More rows than this get cut off, with a hint to narrow the search. */
const MAX_ROWS = 300;
const INCLUDE_DFC_KEY = "mtg-tokens:name-search-dfc:v1";

// Kept across re-renders and trips to other screens.
let query = "";
let foil = false;
let countedOnly = false;
let includeDoubleFaced = readFlag(INCLUDE_DFC_KEY);
let listScrollTop = 0;
let focusedIndex = -1;
let activeKeydownHandler: ((event: KeyboardEvent) => void) | null = null;

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    // ignore
  }
}

/**
 * Search-by-name intake: type a token name, see every printing of it across
 * all Deckbox sets (image, set, printed number), and count the ones you have.
 * Counts go into the same per-set store the checklists use, so Export picks
 * them up whether or not their set was ever selected.
 */
export function renderNameSearch(root: HTMLElement, app: AppState): void {
  if (activeKeydownHandler) {
    window.removeEventListener("keydown", activeKeydownHandler);
    activeKeydownHandler = null;
  }

  root.innerHTML = `
    <div class="screen">
      <header class="header">
        <div class="header-title-row">
          <h1>Log Tokens by Name</h1>
        </div>
        ${modeSwitchHtml("name")}
        <div class="search-box">
          ${searchIconSvg()}
          <input type="search" id="name-search" placeholder="Soldier, Treasure, Zombie…" value="${escapeHtml(query)}"
            autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search">
        </div>
      </header>

      <div class="chip-row scroll-x">
        <button type="button" class="chip ${foil ? "" : "active"}" data-finish="regular" aria-pressed="${!foil}">Regular</button>
        <button type="button" class="chip foil-chip ${foil ? "active" : ""}" data-finish="foil" aria-pressed="${foil}">${foilStarSvg()} Foil</button>
        <button type="button" class="chip ${includeDoubleFaced ? "active" : ""}" id="dfc-chip" aria-pressed="${includeDoubleFaced}">Double-sided too</button>
        <button type="button" class="chip ${countedOnly ? "active" : ""}" id="counted-chip" aria-pressed="${countedOnly}">With counts</button>
      </div>

      <div class="row-toolbar">
        <div class="kbd-hint-bar">
          <span><kbd>/</kbd> Search</span>
          <span><kbd>&uarr;</kbd><kbd>&darr;</kbd> Move</span>
          <span><kbd>&larr;</kbd><kbd>&rarr;</kbd> Count</span>
          <span><kbd>Enter</kbd> Image</span>
        </div>
        <div class="visible-label" id="visible-label"></div>
      </div>

      <div class="row-list" id="row-list"></div>

      <footer class="sticky-footer">
        <div>
          <div class="total-cards" id="total-cards"></div>
          <div class="muted total-value" id="total-sets"></div>
        </div>
        <button class="btn-primary" id="export-btn">Review &amp; Export</button>
      </footer>

      <div class="image-modal" id="image-modal" hidden>
        <button class="image-modal-backdrop" aria-label="Close"></button>
        <figure class="image-modal-figure">
          <div class="image-modal-faces" id="image-modal-faces">
            <img class="image-modal-img" id="image-modal-img" alt="" referrerpolicy="no-referrer">
            <img class="image-modal-img" id="image-modal-img-back" alt="" referrerpolicy="no-referrer" hidden>
          </div>
          <div class="token-card" id="token-card" hidden></div>
          <figcaption class="image-modal-caption" id="image-modal-caption"></figcaption>
          <div class="stepper preview-stepper">
            <button type="button" class="step-btn" data-preview-step="-1" aria-label="Decrease count">−</button>
            <div class="step-count" id="preview-step-count">0</div>
            <button type="button" class="step-btn" data-preview-step="1" aria-label="Increase count">+</button>
          </div>
        </figure>
      </div>
    </div>
  `;

  const input = root.querySelector<HTMLInputElement>("#name-search")!;
  const listEl = root.querySelector<HTMLDivElement>("#row-list")!;
  const visibleLabel = root.querySelector<HTMLDivElement>("#visible-label")!;
  const totalCardsEl = root.querySelector<HTMLDivElement>("#total-cards")!;
  const totalSetsEl = root.querySelector<HTMLDivElement>("#total-sets")!;
  const exportBtn = root.querySelector<HTMLButtonElement>("#export-btn")!;

  /** Tokens in the order their rows appear, for keyboard focus and the preview. */
  let shown: Token[] = [];

  const countOf = (t: Token, f = foil) => app.getCount(t.editionCode, variantKey(t, f));

  function renderFooter(): void {
    const codes = app.exportSetCodes().filter((c) => app.hasAnyCounts(c));
    const total = app.totalLoggedCount();
    totalCardsEl.textContent = `${total} token${total === 1 ? "" : "s"} counted`;
    totalSetsEl.textContent = `across ${codes.length} set${codes.length === 1 ? "" : "s"}`;
    exportBtn.classList.toggle("disabled", total === 0);
  }

  function currentGroups(): NameGroup[] {
    if (app.catalogStatus !== "loaded") return [];
    const counted = (t: Token) => countOf(t, false) > 0 || countOf(t, true) > 0;
    if (!query.trim()) {
      if (!countedOnly) return [];
      return groupByName(app.allTokens.filter(counted), app.allSets);
    }
    const groups = searchByName(app.allTokens, app.allSets, query, { includeDoubleFaced });
    if (!countedOnly) return groups;
    return groups
      .map((g) => ({ ...g, tokens: g.tokens.filter(counted) }))
      .filter((g) => g.tokens.length > 0);
  }

  function renderList(): void {
    shown = [];
    if (app.catalogStatus === "loading") {
      listEl.innerHTML = `<p class="status-msg">Loading token catalog…</p>`;
      visibleLabel.textContent = "";
      return;
    }
    if (app.catalogStatus === "error") {
      listEl.innerHTML = `<p class="status-msg error">Couldn't load the token catalog. Check your connection and reload.</p>`;
      visibleLabel.textContent = "";
      return;
    }

    const groups = currentGroups();
    if (groups.length === 0) {
      visibleLabel.textContent = "";
      listEl.innerHTML = query.trim()
        ? `<p class="status-msg">No ${includeDoubleFaced ? "" : "one-sided "}tokens named "${escapeHtml(query.trim())}"${countedOnly ? " with counts" : ""}.${
            includeDoubleFaced ? "" : ` <button type="button" class="link-btn" id="try-dfc">Include double-sided</button>`
          }</p>`
        : countedOnly
          ? `<p class="status-msg">Nothing counted yet.</p>`
          : `<div class="search-tips">
              <p>Type a name to see every printing of it, newest set first, with its picture, set and number.</p>
              <p>Add a word of the set name, its code, or the number to narrow it down: <b>soldier brothers</b>, <b>soldier 2021</b>, <b>treasure 14</b>.</p>
              <p>Only one-sided tokens are shown unless you turn on <b>Double-sided too</b>.</p>
            </div>`;
      return;
    }

    const parts: string[] = [];
    let rows = 0;
    let total = 0;
    for (const g of groups) total += g.tokens.length;
    for (const g of groups) {
      if (rows >= MAX_ROWS) break;
      const take = g.tokens.slice(0, MAX_ROWS - rows);
      parts.push(groupHeaderHtml(g));
      for (const t of take) {
        parts.push(rowHtml(t, shown.length));
        shown.push(t);
      }
      rows += take.length;
    }
    if (rows < total) {
      parts.push(`<p class="status-msg">Showing ${rows} of ${total}. Add a word of the set name or the number to narrow it down.</p>`);
    }
    visibleLabel.textContent = `${total} printing${total === 1 ? "" : "s"} · ${groups.length} name${groups.length === 1 ? "" : "s"}`;
    listEl.innerHTML = parts.join("");
    listEl.scrollTop = listScrollTop;
    if (focusedIndex >= shown.length) focusedIndex = shown.length - 1;
    applyFocusVisual();
  }

  function groupHeaderHtml(g: NameGroup): string {
    const counted = g.tokens.reduce((sum, t) => sum + countOf(t), 0);
    return `
      <div class="ns-group" data-group="${escapeHtml(g.name)}">
        <span class="ns-group-name">${nameHtml(g.name)}</span>
        <span class="ns-group-meta">${g.tokens.length} printing${g.tokens.length === 1 ? "" : "s"}<span class="ns-group-counted">${counted ? ` · ${counted} counted` : ""}</span></span>
      </div>`;
  }

  function rowHtml(t: Token, index: number): string {
    const count = countOf(t);
    const other = countOf(t, !foil);
    const set = app.getSet(t.editionCode);
    const thumb = imageUrl(t.imageId);
    const badge = badgeText(t.editionCode, set?.name);
    return `
      <div class="row ns-row" data-index="${index}">
        <button type="button" class="ns-thumb" data-preview="${index}" aria-label="Show ${escapeHtml(t.name)} image" style="border-color:${KIND_STYLE[tokenKind(t)]}">
          ${thumb ? `<img src="${escapeHtml(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
          <span class="ns-thumb-fallback">${escapeHtml(badge)}</span>
        </button>
        <div class="row-main ns-main" data-preview="${index}">
          <div class="ns-set"><span class="ns-code">${escapeHtml(badge)}</span>${escapeHtml(set?.name ?? t.edition)}</div>
          <div class="row-meta">
            <span class="ns-number">#${escapeHtml(t.number)}</span>
            ${t.printingNote ? `<span class="printed-note" title="${printingNoteLabel(t.printingNote)} (Deckbox printing note)">${escapeHtml(t.printingNote)}</span>` : ""}
            ${t.doubleFaced ? `<span class="dfc-tag">⇆ ${nameHtml(t.name)}</span>` : `<span class="dim">${escapeHtml(t.type.replace(/^Token\s*/, ""))}</span>`}
            ${other ? `<span class="foil-tag ns-other">${foil ? "" : foilStarSvg()}${other} ${foil ? "regular" : "foil"}</span>` : ""}
          </div>
        </div>
        <div class="stepper">
          <button type="button" class="step-btn" data-step="-1" data-index="${index}" aria-label="Decrease count">−</button>
          <div class="step-count ${count > 0 ? "active" : ""}">${count}</div>
          <button type="button" class="step-btn" data-step="1" data-index="${index}" aria-label="Increase count">+</button>
        </div>
      </div>`;
  }

  /** Change a count without rebuilding the list, so scroll position and loaded images stay put. */
  function changeCount(index: number, delta: number | null, absolute?: number): void {
    const t = shown[index];
    if (!t) return;
    const key = variantKey(t, foil);
    const next = absolute ?? Math.max(0, countOf(t) + (delta ?? 0));
    app.setCount(t.editionCode, key, next, false);

    const rowEl = listEl.querySelector<HTMLElement>(`.ns-row[data-index="${index}"]`);
    const countEl = rowEl?.querySelector<HTMLElement>(".step-count");
    if (countEl) {
      countEl.textContent = String(next);
      countEl.classList.toggle("active", next > 0);
    }
    // Refresh the group's "N counted".
    let headerEl = rowEl?.previousElementSibling;
    while (headerEl && !headerEl.classList.contains("ns-group")) headerEl = headerEl.previousElementSibling;
    if (headerEl) {
      let sum = 0;
      let el = headerEl.nextElementSibling;
      while (el && el.classList.contains("ns-row")) {
        const tok = shown[Number((el as HTMLElement).dataset.index)];
        if (tok) sum += countOf(tok);
        el = el.nextElementSibling;
      }
      const countedEl = headerEl.querySelector(".ns-group-counted");
      if (countedEl) countedEl.textContent = sum ? ` · ${sum} counted` : "";
    }
    renderFooter();
    if (previewIndex === index) openPreview(index);
  }

  function applyFocusVisual(): void {
    listEl.querySelectorAll(".row-focused").forEach((el) => el.classList.remove("row-focused"));
    if (focusedIndex >= 0) listEl.querySelector(`.ns-row[data-index="${focusedIndex}"]`)?.classList.add("row-focused");
  }

  function moveFocus(index: number): void {
    if (shown.length === 0) return;
    focusedIndex = Math.min(Math.max(index, 0), shown.length - 1);
    applyFocusVisual();
    listEl.querySelector(`.ns-row[data-index="${focusedIndex}"]`)?.scrollIntoView({ block: "nearest" });
    if (previewIndex !== -1) openPreview(focusedIndex);
  }

  // --- Image preview ---

  const modalEl = root.querySelector<HTMLDivElement>("#image-modal")!;
  const facesEl = root.querySelector<HTMLDivElement>("#image-modal-faces")!;
  const frontImg = root.querySelector<HTMLImageElement>("#image-modal-img")!;
  const backImg = root.querySelector<HTMLImageElement>("#image-modal-img-back")!;
  const cardEl = root.querySelector<HTMLDivElement>("#token-card")!;
  const captionEl = root.querySelector<HTMLElement>("#image-modal-caption")!;
  const stepCountEl = root.querySelector<HTMLElement>("#preview-step-count")!;
  let previewIndex = -1;

  frontImg.addEventListener("error", () => {
    facesEl.hidden = true;
    cardEl.hidden = false;
  });
  backImg.addEventListener("error", () => {
    backImg.hidden = true;
    facesEl.classList.remove("two");
  });

  function openPreview(index: number): void {
    const t = shown[index];
    if (!t) return;
    previewIndex = index;
    const faces = tokenFaces(t);
    const front = imageUrl(t.imageId);
    const back = imageUrl(t.backImageId);
    if (front) {
      if (frontImg.getAttribute("src") !== front) frontImg.src = front;
      if (back) {
        if (backImg.getAttribute("src") !== back) backImg.src = back;
      } else backImg.removeAttribute("src");
      backImg.hidden = !back;
      facesEl.classList.toggle("two", !!back);
      facesEl.hidden = false;
      cardEl.hidden = true;
    } else {
      facesEl.hidden = true;
      cardEl.hidden = false;
    }
    cardEl.style.borderColor = KIND_STYLE[tokenKind(t)];
    cardEl.innerHTML = `
      ${faces.map((f) => `<div class="token-face"><div class="token-face-name">${escapeHtml(f)}</div></div>`).join(`<div class="token-face-divider">⇆</div>`)}
      <div class="token-card-meta">
        <div>${escapeHtml(t.type)}</div>
        <div class="dim">${escapeHtml(t.edition)} · #${escapeHtml(t.number)}</div>
      </div>`;
    const count = countOf(t);
    captionEl.innerHTML = `
      <div class="preview-title">
        ${escapeHtml(t.name)}
        ${foil ? `<span class="foil-tag">${foilStarSvg()}Foil</span>` : ""}
        <span class="preview-count ${count > 0 ? "active" : ""}">&times;${count}</span>
      </div>
      <div class="preview-sub">
        ${escapeHtml(app.getSet(t.editionCode)?.name ?? t.edition)} · #${escapeHtml(t.number)}${t.printingNote ? ` · ${printingNoteLabel(t.printingNote)} ${escapeHtml(t.printingNote)}` : ""}
        · <a class="token-card-link-inline" href="${escapeHtml(deckboxUrl(t))}" target="_blank" rel="noopener">Deckbox ↗</a>
      </div>`;
    stepCountEl.textContent = String(count);
    stepCountEl.classList.toggle("active", count > 0);
    modalEl.hidden = false;
  }

  function closePreview(): void {
    modalEl.hidden = true;
    previewIndex = -1;
  }

  modalEl.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const step = target.closest<HTMLElement>("[data-preview-step]");
    if (step) changeCount(previewIndex, Number(step.dataset.previewStep));
    else if (!target.closest(".preview-stepper") && !target.closest("a")) closePreview();
  });

  // --- Events ---

  renderList();
  renderFooter();

  input.addEventListener("input", () => {
    query = input.value;
    listScrollTop = 0;
    focusedIndex = -1;
    renderList();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      input.blur(); // put the phone keyboard away so the list has the screen
      if (shown.length) moveFocus(0);
    } else if (event.key === "ArrowDown" && shown.length) {
      event.preventDefault();
      input.blur();
      moveFocus(0);
    }
  });

  listEl.addEventListener("scroll", () => {
    listScrollTop = listEl.scrollTop;
  });

  listEl.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (target.closest("#try-dfc")) {
      includeDoubleFaced = true;
      writeFlag(INCLUDE_DFC_KEY, true);
      renderNameSearch(root, app);
      return;
    }
    const row = target.closest<HTMLElement>(".ns-row");
    if (row) {
      focusedIndex = Number(row.dataset.index);
      applyFocusVisual();
    }
    const step = target.closest<HTMLElement>("[data-step]");
    if (step) {
      changeCount(Number(step.dataset.index), Number(step.dataset.step));
      return;
    }
    const preview = target.closest<HTMLElement>("[data-preview]");
    if (preview) openPreview(Number(preview.dataset.preview));
  });

  // A thumbnail that won't load shows the set code instead.
  listEl.addEventListener(
    "error",
    (event) => {
      const img = event.target as HTMLElement;
      if (img.tagName === "IMG") img.remove();
    },
    true,
  );

  root.querySelectorAll<HTMLElement>("[data-finish]").forEach((btn) => {
    btn.addEventListener("click", () => {
      foil = btn.dataset.finish === "foil";
      renderNameSearch(root, app);
    });
  });
  root.querySelector("#dfc-chip")!.addEventListener("click", () => {
    includeDoubleFaced = !includeDoubleFaced;
    writeFlag(INCLUDE_DFC_KEY, includeDoubleFaced);
    listScrollTop = 0;
    renderNameSearch(root, app);
  });
  root.querySelector("#counted-chip")!.addEventListener("click", () => {
    countedOnly = !countedOnly;
    listScrollTop = 0;
    renderNameSearch(root, app);
  });

  exportBtn.addEventListener("click", () => {
    if (app.totalLoggedCount() > 0) app.goToExport("search");
  });

  bindModeSwitch(root, app);

  function handleKeydown(event: KeyboardEvent): void {
    if (app.view !== "search") return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement;
    if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") {
      if (event.key === "Escape") input.blur();
      return;
    }
    switch (event.key) {
      case "/":
        event.preventDefault();
        closePreview();
        input.focus();
        input.select();
        break;
      case "ArrowDown":
        event.preventDefault();
        moveFocus(focusedIndex + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        if (focusedIndex <= 0 && previewIndex === -1) {
          focusedIndex = -1;
          applyFocusVisual();
          input.focus();
        } else moveFocus(focusedIndex - 1);
        break;
      case "ArrowRight":
        event.preventDefault();
        changeCount(focusedIndex, 1);
        break;
      case "ArrowLeft":
        event.preventDefault();
        changeCount(focusedIndex, -1);
        break;
      case "Enter":
        event.preventDefault();
        if (previewIndex !== -1) closePreview();
        else if (focusedIndex >= 0) openPreview(focusedIndex);
        break;
      case "Escape":
        if (previewIndex !== -1) {
          event.preventDefault();
          closePreview();
        }
        break;
      default:
        if (/^[0-9]$/.test(event.key) && focusedIndex >= 0) {
          event.preventDefault();
          changeCount(focusedIndex, null, Number(event.key));
        }
    }
  }

  activeKeydownHandler = handleKeydown;
  window.addEventListener("keydown", activeKeydownHandler);

  // Land in the search box on a fresh visit with nothing typed yet.
  if (!query && app.catalogStatus === "loaded" && window.matchMedia("(hover: hover)").matches) input.focus();
}

function nameHtml(name: string): string {
  return name
    .split(" // ")
    .map((f) => escapeHtml(f))
    .join(` <span class="face-sep">//</span> `);
}
