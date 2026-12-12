import { deckboxUrl, imageUrl, KIND_LABEL, KIND_STYLE, printingNoteLabel, tokenFaces, tokenKind } from "../catalog.ts";
import { escapeHtml } from "../dom.ts";
import { caretDownSvg, chevronLeftSvg, foilStarSvg } from "../icons.ts";
import type { AppState } from "../state.ts";
import { KIND_FILTER_KEYS } from "../types.ts";
import type { FoilFilter, RowVariant, Token, TokenKind } from "../types.ts";
import { setBadgeHtml } from "./setBadge.ts";

let listScrollTop = 0;
let lastActiveTab = -1;
let focusedIndex = 0;
let setMenuOpen = false;
// Kept across re-renders so the detail card stays up while ←/→ change its count.
let previewOpen = false;
// Which face the preview shows; reset to the front whenever the previewed row changes.
let previewBack = false;
let previewKey = "";
let activeKeydownHandler: ((event: KeyboardEvent) => void) | null = null;

export function renderChecklist(root: HTMLElement, app: AppState): void {
  if (activeKeydownHandler) {
    window.removeEventListener("keydown", activeKeydownHandler);
    activeKeydownHandler = null;
  }

  const codes = app.selectedSetCodes;
  if (codes.length === 0) {
    app.goToPicker();
    return;
  }

  if (app.activeTabIndex !== lastActiveTab) {
    listScrollTop = 0;
    focusedIndex = 0;
    lastActiveTab = app.activeTabIndex;
    previewOpen = false;
  }

  const activeCode = codes[app.activeTabIndex];
  const loaded = app.catalogStatus === "loaded";
  const data = loaded ? app.getSetData(activeCode) : null;
  const totals = app.totalAcrossSelectedSets();
  const kindsInSet = data ? KIND_FILTER_KEYS.filter((k) => data.tokens.some((t) => tokenKind(t) === k)) : [];

  root.innerHTML = `
    <div class="screen">
      <header class="header-row">
        <button class="icon-btn" id="back-btn" aria-label="Back to set picker">${chevronLeftSvg()}</button>
        <h1>Checklists</h1>
      </header>

      ${setSwitcherHtml(app)}

      <div class="chip-row scroll-x">
        ${foilChipHtml("all", "All", app.filters.foilFilter)}
        ${foilChipHtml("foil", "Foils only", app.filters.foilFilter)}
        ${foilChipHtml("nonfoil", "Non-foils only", app.filters.foilFilter)}
        <button class="chip ${app.filters.countedOnly ? "active" : ""}" id="counted-chip">With counts</button>
      </div>

      ${
        kindsInSet.length > 1
          ? `<div class="chip-row scroll-x">
              ${kindsInSet.map((k) => kindChipHtml(k, app.filters.kindFilters[k])).join("")}
              ${
                kindsInSet.some((k) => app.filters.kindFilters[k])
                  ? `<button type="button" class="chip" id="kind-all-btn" data-on="false">Clear</button>`
                  : `<button type="button" class="chip" id="kind-all-btn" data-on="true">All</button>`
              }
            </div>`
          : ""
      }

      <div class="row-toolbar">
        <div class="kbd-hint-bar">
          <span><kbd>&uarr;</kbd><kbd>&darr;</kbd> Move</span>
          <span><kbd>&larr;</kbd><kbd>&rarr;</kbd> Count</span>
          <span><kbd>0&ndash;9</kbd> Set count</span>
          <span><kbd>Enter</kbd> Image</span>
          <span><kbd>F</kbd> Flip</span>
          <span><kbd>[</kbd><kbd>]</kbd> Switch set</span>
        </div>
        <div class="visible-label" id="visible-label"></div>
      </div>

      <div class="row-list" id="row-list"></div>

      <footer class="sticky-footer">
        <div>
          <div class="total-cards">${totals.tokens} token${totals.tokens === 1 ? "" : "s"} counted</div>
          <div class="muted total-value">across ${totals.sets} of ${codes.length} set${codes.length === 1 ? "" : "s"}</div>
        </div>
        <button class="btn-primary ${totals.tokens === 0 ? "disabled" : ""}" id="export-btn">Review &amp; Export</button>
      </footer>

      <div class="image-modal" id="image-modal" hidden>
        <button class="image-modal-backdrop" id="image-modal-close" aria-label="Close"></button>
        <figure class="image-modal-figure">
          <img class="image-modal-img" id="image-modal-img" alt="" referrerpolicy="no-referrer" hidden>
          <div class="token-card" id="token-card"></div>
          <figcaption class="image-modal-caption" id="image-modal-caption"></figcaption>
          <div class="stepper preview-stepper" id="preview-stepper">
            <button type="button" class="step-btn" data-preview-step="-1" aria-label="Decrease count">−</button>
            <div class="step-count" id="preview-step-count">0</div>
            <button type="button" class="step-btn" data-preview-step="1" aria-label="Increase count">+</button>
          </div>
        </figure>
      </div>
    </div>
  `;

  const rowListEl = root.querySelector<HTMLDivElement>("#row-list")!;
  const visibleLabelEl = root.querySelector<HTMLDivElement>("#visible-label")!;

  let currentVisible: RowVariant[] = [];

  function passesFilters(v: RowVariant, token: Token): boolean {
    const f = app.filters;
    if (f.foilFilter === "foil" && !v.foil) return false;
    if (f.foilFilter === "nonfoil" && v.foil) return false;
    if (f.countedOnly && app.getCount(activeCode, v.key) === 0) return false;
    // With only one kind in the set the kind chips are hidden, so don't filter on them.
    if (kindsInSet.length > 1 && !f.kindFilters[tokenKind(token)]) return false;
    return true;
  }

  function applyFocusVisual(): void {
    Array.from(rowListEl.children).forEach((child, i) => {
      child.classList.toggle("row-focused", i === focusedIndex);
    });
  }

  function moveFocus(newIndex: number): void {
    if (currentVisible.length === 0) return;
    focusedIndex = Math.min(Math.max(newIndex, 0), currentVisible.length - 1);
    applyFocusVisual();
    (rowListEl.children[focusedIndex] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
  }

  function renderRows(): void {
    if (app.catalogStatus === "loading" || !data) {
      rowListEl.innerHTML =
        app.catalogStatus === "error"
          ? `<p class="status-msg error">Couldn't load the token catalog.</p>`
          : `<p class="status-msg">Loading ${escapeHtml(activeCode)}…</p>`;
      visibleLabelEl.textContent = "";
      currentVisible = [];
      return;
    }

    const allRows = data.variants;
    currentVisible = allRows.filter((v) => passesFilters(v, data.tokens[v.tokenIndex]));
    visibleLabelEl.textContent = `${currentVisible.length} / ${allRows.length} rows`;
    rowListEl.innerHTML = currentVisible.length
      ? currentVisible.map((v) => rowHtml(v, data.tokens[v.tokenIndex])).join("")
      : `<p class="status-msg">No tokens match the current filters.</p>`;
    rowListEl.scrollTop = listScrollTop;
    if (focusedIndex >= currentVisible.length) focusedIndex = Math.max(0, currentVisible.length - 1);
    applyFocusVisual();
  }

  function rowHtml(v: RowVariant, token: Token): string {
    const count = app.getCount(activeCode, v.key);
    const kind = tokenKind(token);
    return `
      <div class="row${token.doubleFaced ? " row-dfc" : ""}">
        <div class="row-tap-area has-image">
          <div class="row-stripe" style="background:${KIND_STYLE[kind]}"></div>
          <div class="row-main">
            <div class="row-name">${nameHtml(token)}</div>
            <div class="row-meta">
              <span class="dim">#${escapeHtml(token.number)}</span>
              ${token.printingNote ? `<span class="printed-note" title="${printingNoteLabel(token.printingNote)} (Deckbox printing note)">${escapeHtml(token.printingNote)}</span>` : ""}
              <span class="dim">· ${escapeHtml(token.type)}</span>
              ${token.doubleFaced ? `<span class="dfc-tag">⇆ 2-sided</span>` : ""}
              ${v.foil ? `<span class="foil-tag">${foilStarSvg()}Foil</span>` : ""}
            </div>
          </div>
        </div>
        <div class="stepper">
          <button class="step-btn" data-step="-1" data-key="${escapeHtml(v.key)}" aria-label="Decrease count">−</button>
          <div class="step-count ${count > 0 ? "active" : ""}">${count}</div>
          <button class="step-btn" data-step="1" data-key="${escapeHtml(v.key)}" aria-label="Increase count">+</button>
        </div>
      </div>
    `;
  }

  renderRows();

  rowListEl.addEventListener("scroll", () => {
    listScrollTop = rowListEl.scrollTop;
  });

  root.querySelector("#back-btn")!.addEventListener("click", () => app.goToPicker());

  root.querySelector("#export-btn")!.addEventListener("click", () => {
    if (totals.tokens > 0) app.goToExport();
  });

  const switcherEl = root.querySelector<HTMLDivElement>("#set-switcher")!;

  function setSwitcherOpen(open: boolean): void {
    setMenuOpen = open;
    switcherEl.classList.toggle("open", open);
    switcherEl.querySelector("#set-switcher-btn")?.setAttribute("aria-expanded", String(open));
  }

  switcherEl.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const option = target.closest<HTMLElement>("[data-tab-index]");
    if (option) {
      setMenuOpen = false;
      app.setActiveTab(Number(option.dataset.tabIndex));
      return;
    }
    if (target.closest("#set-switcher-btn") && codes.length > 1) setSwitcherOpen(!setMenuOpen);
  });

  // Close the menu on any click outside it. The .screen element is rebuilt each render,
  // so this listener goes away with it.
  root.querySelector(".screen")!.addEventListener("click", (event) => {
    if (setMenuOpen && !switcherEl.contains(event.target as Node)) setSwitcherOpen(false);
  });

  root.querySelectorAll<HTMLElement>("[data-foil-filter]").forEach((btn) => {
    btn.addEventListener("click", () => app.setFoilFilter(btn.dataset.foilFilter as FoilFilter));
  });

  root.querySelector("#counted-chip")!.addEventListener("click", () => app.toggleCountedOnly());

  root.querySelectorAll<HTMLElement>("[data-kind-key]").forEach((btn) => {
    btn.addEventListener("click", () => app.toggleKindFilter(btn.dataset.kindKey as TokenKind));
  });

  root.querySelector<HTMLElement>("#kind-all-btn")?.addEventListener("click", (event) => {
    app.setAllKindFilters((event.currentTarget as HTMLElement).dataset.on === "true");
  });

  const modalEl = root.querySelector<HTMLDivElement>("#image-modal")!;
  const tokenCardEl = root.querySelector<HTMLDivElement>("#token-card")!;
  const modalImg = root.querySelector<HTMLImageElement>("#image-modal-img")!;
  // If Deckbox won't serve an image, fall back to the text card.
  modalImg.addEventListener("error", () => {
    modalImg.hidden = true;
    tokenCardEl.hidden = false;
  });
  const modalCaption = root.querySelector<HTMLElement>("#image-modal-caption")!;
  const modalStepCount = root.querySelector<HTMLElement>("#preview-step-count")!;

  /**
   * Show the focused row's card image from Deckbox (front, or back after a
   * flip), or a card-shaped text summary when there's no image.
   */
  function previewFocusedRow(): void {
    const row = currentVisible[focusedIndex];
    const token = row && data?.tokens[row.tokenIndex];
    if (!row || !token) {
      closePreview();
      return;
    }
    if (row.key !== previewKey) {
      previewKey = row.key;
      previewBack = false;
    }
    const count = app.getCount(activeCode, row.key);
    const faces = tokenFaces(token);
    const frontUrl = imageUrl(token.imageId);
    const backUrl = imageUrl(token.backImageId);
    const canFlip = !!backUrl;
    const showBack = canFlip && previewBack;
    const src = showBack ? backUrl : frontUrl;

    if (src) {
      if (modalImg.getAttribute("src") !== src) modalImg.src = src;
      const face = faces[showBack ? 1 : 0] ?? token.name;
      modalImg.alt = `${face}${canFlip ? (showBack ? " (back)" : " (front)") : ""}`;
      modalImg.hidden = false;
      tokenCardEl.hidden = true;
    } else {
      modalImg.hidden = true;
      modalImg.removeAttribute("src");
      tokenCardEl.hidden = false;
    }

    tokenCardEl.style.borderColor = KIND_STYLE[tokenKind(token)];
    tokenCardEl.innerHTML = `
      ${faces
        .map(
          (face, i) => `
        <div class="token-face">
          ${faces.length > 1 && token.doubleFaced ? `<div class="token-face-label">${i === 0 ? "Front" : "Back"}</div>` : ""}
          <div class="token-face-name">${escapeHtml(face)}</div>
        </div>`,
        )
        .join(`<div class="token-face-divider">${token.doubleFaced ? "⇆" : "/"}</div>`)}
      <div class="token-card-meta">
        <div>${escapeHtml(token.type)}</div>
        <div class="dim">${escapeHtml(token.edition)} · #${escapeHtml(token.number)}</div>
        ${token.printingNote ? `<div class="token-card-printed">${printingNoteLabel(token.printingNote)}: <b>${escapeHtml(token.printingNote)}</b></div>` : ""}
      </div>
    `;
    modalCaption.innerHTML = `
      <div class="preview-title">
        ${escapeHtml(token.name)}
        ${row.foil ? `<span class="foil-tag">${foilStarSvg()}Foil</span>` : ""}
        <span class="preview-count ${count > 0 ? "active" : ""}">&times;${count}</span>
      </div>
      <div class="preview-sub">
        #${escapeHtml(token.number)}${token.printingNote ? ` · ${printingNoteLabel(token.printingNote)} ${escapeHtml(token.printingNote)}` : ""}
        · <a class="token-card-link-inline" href="${escapeHtml(deckboxUrl(token))}" target="_blank" rel="noopener">Deckbox ↗</a>
      </div>
      ${canFlip ? `<button type="button" class="flip-btn" id="flip-btn">⇆ Show ${showBack ? "front" : "back"}</button>` : ""}
    `;
    modalStepCount.textContent = String(count);
    modalStepCount.classList.toggle("active", count > 0);
    modalEl.hidden = false;
    previewOpen = true;
  }

  function flipPreview(): void {
    const row = currentVisible[focusedIndex];
    const token = row && data?.tokens[row.tokenIndex];
    if (!token || !imageUrl(token.backImageId)) return;
    previewBack = !previewBack;
    previewFocusedRow();
  }

  function closePreview(): void {
    modalEl.hidden = true;
    previewOpen = false;
    previewKey = "";
  }

  // A count change re-renders the whole screen; reopen the preview so ←/→ can adjust it in place.
  if (previewOpen) previewFocusedRow();

  modalEl.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    // The −/+ stepper (touch screens only) adjusts the count, tapping the image or
    // the flip button turns a double-sided token over, links open; any other tap closes.
    const stepBtn = target.closest<HTMLElement>("[data-preview-step]");
    if (stepBtn) adjustFocusedCount(Number(stepBtn.dataset.previewStep));
    else if (target.closest("#flip-btn") || (target === modalImg && !!document.getElementById("flip-btn"))) flipPreview();
    else if (!target.closest("#preview-stepper") && !target.closest("a")) closePreview();
  });

  rowListEl.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const rowEl = target.closest<HTMLElement>(".row");
    if (rowEl) {
      const clickedIndex = Array.from(rowListEl.children).indexOf(rowEl);
      if (clickedIndex !== -1) {
        focusedIndex = clickedIndex;
        applyFocusVisual();
      }
    }

    const stepBtn = target.closest<HTMLButtonElement>("[data-step]");
    if (stepBtn) {
      const key = stepBtn.dataset.key!;
      const delta = Number(stepBtn.dataset.step);
      app.setCount(activeCode, key, app.getCount(activeCode, key) + delta);
      return;
    }

    // The tapped row was just focused above, so preview the focused row.
    if (target.closest(".row-tap-area")) previewFocusedRow();
  });

  function adjustFocusedCount(delta: number): void {
    const row = currentVisible[focusedIndex];
    if (!row) return;
    app.setCount(activeCode, row.key, app.getCount(activeCode, row.key) + delta);
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (app.view !== "checklist") return; // stale listener from a screen we've since left
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement;
    if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        moveFocus(focusedIndex + 1);
        if (previewOpen) previewFocusedRow();
        break;
      case "ArrowUp":
        event.preventDefault();
        moveFocus(focusedIndex - 1);
        if (previewOpen) previewFocusedRow();
        break;
      case "ArrowRight":
        event.preventDefault();
        adjustFocusedCount(1);
        break;
      case "ArrowLeft":
        event.preventDefault();
        adjustFocusedCount(-1);
        break;
      case "Enter":
        // Enter toggles the details card: a second press closes it.
        event.preventDefault();
        if (previewOpen) closePreview();
        else previewFocusedRow();
        break;
      case "f":
      case "F":
        if (previewOpen) {
          event.preventDefault();
          flipPreview();
        }
        break;
      case "Escape":
        if (previewOpen) {
          event.preventDefault();
          closePreview();
        } else if (setMenuOpen) {
          event.preventDefault();
          setSwitcherOpen(false);
        }
        break;
      case "[":
        if (app.activeTabIndex > 0) {
          event.preventDefault();
          app.setActiveTab(app.activeTabIndex - 1);
        }
        break;
      case "]":
        if (app.activeTabIndex < codes.length - 1) {
          event.preventDefault();
          app.setActiveTab(app.activeTabIndex + 1);
        }
        break;
      default:
        if (/^[0-9]$/.test(event.key)) {
          const row = currentVisible[focusedIndex];
          if (row) {
            event.preventDefault();
            app.setCount(activeCode, row.key, Number(event.key));
          }
        }
    }
  }

  activeKeydownHandler = handleKeydown;
  window.addEventListener("keydown", activeKeydownHandler);
}

/** "Spirit // Powerstone" with a dimmed separator so both faces read at a glance. */
function nameHtml(token: Token): string {
  return tokenFaces(token)
    .map((face) => escapeHtml(face))
    .join(` <span class="face-sep">//</span> `);
}

/** Dropdown for switching between the selected sets; trigger and options look like set-picker rows. */
function setSwitcherHtml(app: AppState): string {
  const codes = app.selectedSetCodes;
  const multiple = codes.length > 1;
  const activeCode = codes[app.activeTabIndex];

  const options = codes
    .map(
      (code, i) => `
        <button type="button" class="set-row set-switcher-option ${i === app.activeTabIndex ? "selected" : ""}" data-tab-index="${i}" role="option" aria-selected="${i === app.activeTabIndex}">
          ${setSummaryHtml(app, code)}
          ${app.hasAnyCounts(code) ? '<span class="dot" title="Has counts"></span>' : ""}
        </button>
      `,
    )
    .join("");

  return `
    <div class="set-switcher ${setMenuOpen && multiple ? "open" : ""}" id="set-switcher">
      <button type="button" class="set-row set-switcher-btn" id="set-switcher-btn" ${multiple ? `aria-haspopup="listbox" aria-expanded="${setMenuOpen}"` : "disabled"}>
        ${setSummaryHtml(app, activeCode)}
        ${multiple ? `<span class="set-switcher-count">${app.activeTabIndex + 1}/${codes.length}</span><span class="set-switcher-caret">${caretDownSvg()}</span>` : ""}
      </button>
      ${multiple ? `<div class="set-switcher-menu" role="listbox">${options}</div>` : ""}
    </div>
  `;
}

/** Set badge, name and "CODE · N tokens", falling back to just the code before the catalog loads. */
function setSummaryHtml(app: AppState, code: string): string {
  const set = app.getSet(code);
  return `
    ${setBadgeHtml(code, set?.name)}
    <div class="set-info">
      <div class="set-name">${escapeHtml(set?.name ?? code)}</div>
      <div class="set-meta">${escapeHtml(code)}${set ? ` · ${set.tokenCount} token${set.tokenCount === 1 ? "" : "s"}` : ""}</div>
    </div>
  `;
}

function foilChipHtml(value: FoilFilter, label: string, current: FoilFilter): string {
  return `<button class="chip ${current === value ? "active" : ""}" data-foil-filter="${value}">${label}</button>`;
}

function kindChipHtml(key: TokenKind, active: boolean): string {
  return `<button type="button" class="chip kind-chip ${active ? "active" : ""}" data-kind-key="${key}" aria-pressed="${active}"><span class="kind-dot" style="background:${KIND_STYLE[key]}"></span>${KIND_LABEL[key]}</button>`;
}
