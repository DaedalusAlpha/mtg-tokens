import type { ExportLine } from "../csv.ts";
import { buildDeckboxCsv, triggerDownload } from "../csv.ts";
import { escapeHtml } from "../dom.ts";
import { checkFatSvg, chevronDownSvg, chevronLeftSvg, downloadIconSvg, foilStarSvg } from "../icons.ts";
import type { AppState } from "../state.ts";
import { setBadgeHtml } from "./setBadge.ts";

interface SetSummary {
  code: string;
  name: string;
  count: number;
  lines: ExportLine[];
}

export function renderExport(root: HTMLElement, app: AppState): void {
  const perSet = app.catalogStatus === "loaded" ? app.selectedSetCodes.map((code) => buildSetSummary(app, code)) : [];
  const withCounts = perSet.filter((s) => s.count > 0);
  const totalCards = withCounts.reduce((sum, s) => sum + s.count, 0);

  if (totalCards === 0) {
    // Nothing logged yet — an empty export screen isn't useful, go back.
    app.goToChecklist();
    return;
  }

  root.innerHTML = `
    <div class="screen">
      <header class="header-row">
        <button class="icon-btn" id="back-btn" aria-label="Back to checklist">${chevronLeftSvg()}</button>
        <h1>Export</h1>
      </header>
      <p class="subtitle indent">Ready to import into Deckbox</p>

      <div class="scroll-body">
        <div class="set-summary-card">
          ${withCounts.map((s) => setSummaryHtml(s, !!app.expandedExportSets[s.code])).join("")}
          <div class="total-row">
            <span>${totalCards} token${totalCards === 1 ? "" : "s"} total</span>
            <span class="total-value">${withCounts.length} set${withCounts.length === 1 ? "" : "s"}</span>
          </div>
        </div>

        <p class="footnote">Rows default to Near Mint / English — adjust condition after import. In Deckbox, open your Inventory, choose Import, and upload the file.</p>

        <div class="export-actions">
          <button class="btn-export deckbox ${app.exportDone ? "done" : ""}" id="deckbox-btn">
            ${app.exportDone ? `${checkFatSvg()} Saved — Deckbox_Tokens.csv` : `${downloadIconSvg()} Download Deckbox CSV`}
          </button>
        </div>

        <button class="btn-secondary" id="new-checklist-btn">Start New Checklist</button>
      </div>
    </div>
  `;

  root.querySelector("#back-btn")!.addEventListener("click", () => app.goToChecklist());

  root.querySelectorAll<HTMLElement>("[data-set-toggle]").forEach((el) => {
    el.addEventListener("click", () => app.toggleExportExpanded(el.dataset.setToggle!));
  });

  root.querySelector("#deckbox-btn")!.addEventListener("click", () => {
    void (async () => {
      const lines = withCounts.flatMap((s) => s.lines);
      await triggerDownload(`Deckbox_Tokens_${dateStamp()}.csv`, buildDeckboxCsv(lines));
      app.markExportDone();
    })();
  });

  root.querySelector("#new-checklist-btn")!.addEventListener("click", () => {
    const ok = window.confirm("Start over? This clears every logged token and your selected sets.");
    if (ok) app.resetForNewChecklist();
  });
}

function dateStamp(): string {
  return new Date().toISOString().slice(0, 10).replace(/-/g, "");
}

/** Export lines for one set, in checklist order (collector number, regular before foil). */
export function exportLinesForSet(app: AppState, code: string): ExportLine[] {
  const data = app.getSetData(code);
  const lines: ExportLine[] = [];
  for (const variant of data.variants) {
    const qty = app.getCount(code, variant.key);
    if (qty <= 0) continue;
    const token = data.tokens[variant.tokenIndex];
    lines.push({ edition: token.edition, number: token.number, name: token.name, foil: variant.foil, qty });
  }
  return lines;
}

function buildSetSummary(app: AppState, code: string): SetSummary {
  const lines = exportLinesForSet(app, code);
  return {
    code,
    name: app.getSet(code)?.name ?? code,
    count: lines.reduce((sum, l) => sum + l.qty, 0),
    lines,
  };
}

function setSummaryHtml(s: SetSummary, expanded: boolean): string {
  return `
    <div class="export-set">
      <button type="button" class="export-set-header" data-set-toggle="${escapeHtml(s.code)}" aria-expanded="${expanded}">
        ${setBadgeHtml(s.code, s.name)}
        <div class="export-set-info">
          <div class="set-name">${escapeHtml(s.name)}</div>
          <div class="set-meta">${s.count} token${s.count === 1 ? "" : "s"}</div>
        </div>
        ${chevronDownSvg(expanded)}
      </button>
      ${expanded ? exportItemsHtml(s.lines) : ""}
    </div>
  `;
}

function exportItemsHtml(lines: ExportLine[]): string {
  return `
    <div class="export-items">
      ${lines
        .map(
          (l) => `
        <div class="export-item">
          <span class="export-item-name">
            <span class="dim">${l.qty}×</span>
            ${escapeHtml(l.name)}
            ${l.foil ? foilStarSvg() : ""}
          </span>
          <span class="dim">#${escapeHtml(l.number)}</span>
        </div>
      `,
        )
        .join("")}
    </div>
  `;
}
