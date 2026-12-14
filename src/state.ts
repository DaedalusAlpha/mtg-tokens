import { buildSets, buildVariants, fetchCatalog, tokensForSet } from "./catalog.ts";
import {
  clearCounts,
  loadCounts,
  loadSelectedSets,
  migrateLegacyCounts,
  saveCounts,
  saveSelectedSets,
} from "./storage.ts";
import { KIND_FILTER_KEYS } from "./types.ts";
import type {
  ChecklistFilters,
  CountsStore,
  FoilFilter,
  RowVariant,
  Token,
  TokenKind,
  TokenSet,
} from "./types.ts";

export type ViewName = "picker" | "checklist" | "search" | "export";

export interface SetTokenData {
  tokens: Token[];
  variants: RowVariant[];
}

function defaultKindFilters(): Record<TokenKind, boolean> {
  const filters = {} as Record<TokenKind, boolean>;
  for (const key of KIND_FILTER_KEYS) filters[key] = true;
  return filters;
}

export class AppState {
  view: ViewName = "picker";

  allTokens: Token[] = [];
  allSets: TokenSet[] = [];
  catalogStatus: "loading" | "loaded" | "error" = "loading";
  catalogDate: string | null = null;

  selectedSetCodes: string[] = loadSelectedSets();
  private setData = new Map<string, SetTokenData>();
  activeTabIndex = 0;

  counts: CountsStore = loadCounts();

  filters: ChecklistFilters = {
    foilFilter: "all",
    countedOnly: false,
    kindFilters: defaultKindFilters(),
  };

  expandedExportSets: Record<string, boolean> = {};
  exportDone = false;
  /** Where Export's back button goes: the checklist or search-by-name. */
  exportReturnView: "checklist" | "search" = "checklist";

  private renderFn: () => void = () => {};

  onRender(fn: () => void): void {
    this.renderFn = fn;
  }

  private update(): void {
    this.renderFn();
  }

  async init(): Promise<void> {
    try {
      const catalog = await fetchCatalog();
      this.allTokens = catalog.tokens;
      this.allSets = buildSets(catalog.tokens);
      this.catalogDate = catalog.generatedAt;
      this.catalogStatus = "loaded";

      // Bring over anything logged in the old search-only app, and select its sets.
      for (const code of migrateLegacyCounts(this.counts, this.allTokens)) {
        if (!this.selectedSetCodes.includes(code)) this.selectedSetCodes.push(code);
      }
      // Drop selections for sets that are no longer in the catalog.
      const known = new Set(this.allSets.map((s) => s.code));
      this.selectedSetCodes = this.selectedSetCodes.filter((c) => known.has(c));
      saveSelectedSets(this.selectedSetCodes);
    } catch (err) {
      this.catalogStatus = "error";
      console.error("Failed to load catalog", err);
    }
    this.update();
  }

  getSet(code: string): TokenSet | undefined {
    return this.allSets.find((s) => s.code === code);
  }

  /** Tokens and rows for a set, built on first use. */
  getSetData(code: string): SetTokenData {
    let data = this.setData.get(code);
    if (!data) {
      const tokens = tokensForSet(this.allTokens, code);
      data = { tokens, variants: buildVariants(tokens) };
      this.setData.set(code, data);
    }
    return data;
  }

  // --- Set picker ---

  toggleSetSelection(code: string): void {
    const index = this.selectedSetCodes.indexOf(code);
    if (index === -1) this.selectedSetCodes.push(code);
    else this.selectedSetCodes.splice(index, 1);
    saveSelectedSets(this.selectedSetCodes);
    this.update();
  }

  /** Select every one of these sets, or deselect them all when they're all selected already. */
  toggleSetsSelection(codes: string[]): void {
    const allSelected = codes.length > 0 && codes.every((c) => this.selectedSetCodes.includes(c));
    if (allSelected) {
      const drop = new Set(codes);
      this.selectedSetCodes = this.selectedSetCodes.filter((c) => !drop.has(c));
    } else {
      for (const c of codes) if (!this.selectedSetCodes.includes(c)) this.selectedSetCodes.push(c);
    }
    saveSelectedSets(this.selectedSetCodes);
    this.update();
  }

  goToChecklist(): void {
    if (this.selectedSetCodes.length === 0) return;
    this.view = "checklist";
    if (this.activeTabIndex >= this.selectedSetCodes.length) this.activeTabIndex = 0;
    this.update();
  }

  goToPicker(): void {
    this.view = "picker";
    this.update();
  }

  goToSearch(): void {
    this.view = "search";
    this.update();
  }

  /** Leave Export the way you came in. */
  leaveExport(): void {
    if (this.exportReturnView === "search") this.goToSearch();
    else this.goToChecklist();
  }

  goToExport(from: "checklist" | "search" = "checklist"): void {
    this.exportReturnView = from;
    this.view = "export";
    this.exportDone = false;
    this.update();
  }

  // --- Checklist ---

  setActiveTab(index: number): void {
    this.activeTabIndex = index;
    this.update();
  }

  getCount(setCode: string, variantKey: string): number {
    return this.counts[setCode]?.[variantKey] ?? 0;
  }

  hasAnyLoggedCounts(): boolean {
    return this.totalLoggedCount() > 0;
  }

  totalLoggedCount(): number {
    let total = 0;
    for (const setCounts of Object.values(this.counts)) {
      for (const qty of Object.values(setCounts)) total += qty;
    }
    return total;
  }

  /** Pass render: false when the caller updates the screen itself (search-by-name does, to keep its scroll and images). */
  setCount(setCode: string, variantKey: string, value: number, render = true): void {
    const clamped = Math.max(0, value);
    if (!this.counts[setCode]) this.counts[setCode] = {};
    if (clamped === 0) delete this.counts[setCode][variantKey];
    else this.counts[setCode][variantKey] = clamped;
    if (Object.keys(this.counts[setCode]).length === 0) delete this.counts[setCode];
    saveCounts(this.counts);
    if (render) this.update();
  }

  /**
   * Sets to export: the selected sets first, then any other set with counts
   * (search-by-name logs tokens from sets that were never picked), in catalog order.
   */
  exportSetCodes(): string[] {
    const codes = [...this.selectedSetCodes];
    const extra = new Set(Object.keys(this.counts).filter((c) => !codes.includes(c) && this.hasAnyCounts(c)));
    for (const s of this.allSets) if (extra.has(s.code)) codes.push(s.code);
    return codes;
  }

  hasAnyCounts(setCode: string): boolean {
    const setCounts = this.counts[setCode];
    if (!setCounts) return false;
    return Object.values(setCounts).some((qty) => qty > 0);
  }

  setFoilFilter(target: FoilFilter): void {
    if (target === "all") this.filters.foilFilter = "all";
    else this.filters.foilFilter = this.filters.foilFilter === target ? "all" : target;
    this.update();
  }

  toggleCountedOnly(): void {
    this.filters.countedOnly = !this.filters.countedOnly;
    this.update();
  }

  toggleKindFilter(key: TokenKind): void {
    this.filters.kindFilters[key] = !this.filters.kindFilters[key];
    this.update();
  }

  setAllKindFilters(on: boolean): void {
    for (const key of KIND_FILTER_KEYS) this.filters.kindFilters[key] = on;
    this.update();
  }

  /** Tokens counted in the selected sets, and how many of those sets have any. */
  totalAcrossSelectedSets(): { tokens: number; sets: number } {
    let tokens = 0;
    let sets = 0;
    for (const code of this.selectedSetCodes) {
      const setCounts = this.counts[code];
      if (!setCounts) continue;
      let n = 0;
      for (const qty of Object.values(setCounts)) n += qty;
      tokens += n;
      if (n > 0) sets += 1;
    }
    return { tokens, sets };
  }

  // --- Export ---

  toggleExportExpanded(code: string): void {
    this.expandedExportSets[code] = !this.expandedExportSets[code];
    this.update();
  }

  markExportDone(): void {
    this.exportDone = true;
    this.update();
  }

  resetForNewChecklist(): void {
    this.counts = {};
    clearCounts();
    this.selectedSetCodes = [];
    saveSelectedSets([]);
    this.activeTabIndex = 0;
    this.expandedExportSets = {};
    this.exportDone = false;
    this.view = "picker";
    this.update();
  }
}
