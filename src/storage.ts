import type { CountsStore, Token } from "./types.ts";

const COUNTS_KEY = "mtg-tokens:counts:v2";
const SELECTED_SETS_KEY = "mtg-tokens:selected-sets:v1";
const SET_GROUP_FILTER_KEY = "mtg-tokens:set-group-filter:v1";
/** Flat `${printingId}|N|F` counts from the first search-only version of the app. */
const LEGACY_COUNTS_KEY = "mtg-tokens:counts";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or unavailable — this just won't persist.
  }
}

export function loadCounts(): CountsStore {
  return readJson<CountsStore>(COUNTS_KEY, {});
}

export function saveCounts(counts: CountsStore): void {
  writeJson(COUNTS_KEY, counts);
}

export function clearCounts(): void {
  try {
    localStorage.removeItem(COUNTS_KEY);
  } catch {
    // ignore
  }
}

/**
 * Fold counts saved by the old search-only app into the per-set store, so
 * nothing logged there is lost. Runs once: the legacy key is removed after.
 * Returns the codes of sets that gained counts.
 */
export function migrateLegacyCounts(counts: CountsStore, tokens: Token[]): string[] {
  const legacy = readJson<Record<string, number> | null>(LEGACY_COUNTS_KEY, null);
  if (!legacy) return [];
  const byPrinting = new Map(tokens.map((t) => [t.printingId, t]));
  const touched = new Set<string>();
  for (const [key, qty] of Object.entries(legacy)) {
    const [printingId, finish] = key.split("|");
    const token = byPrinting.get(printingId);
    if (!token || !(qty > 0)) continue;
    const variant = `${printingId}-${finish === "F" ? "f" : "n"}`;
    const setCounts = (counts[token.editionCode] ??= {});
    setCounts[variant] = (setCounts[variant] ?? 0) + qty;
    touched.add(token.editionCode);
  }
  saveCounts(counts);
  try {
    localStorage.removeItem(LEGACY_COUNTS_KEY);
  } catch {
    // ignore
  }
  return [...touched];
}

export function loadSelectedSets(): string[] {
  return readJson<string[]>(SELECTED_SETS_KEY, []);
}

export function saveSelectedSets(codes: string[]): void {
  writeJson(SELECTED_SETS_KEY, codes);
}

export function loadSetGroupFilter(): string[] {
  return readJson<string[]>(SET_GROUP_FILTER_KEY, []);
}

export function saveSetGroupFilter(groups: string[]): void {
  writeJson(SET_GROUP_FILTER_KEY, groups);
}
