import { countKey, type Counts, type Token } from "./types.ts";

function csvEscape(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

/**
 * Deckbox import CSV. Same columns as mtg-collection's export, but Name and
 * Edition are Deckbox's own strings from the catalog (e.g. "Spirit // Powerstone"
 * in "Extras: The Brothers' War"), so double-sided tokens match on import.
 */
export function buildDeckboxCsv(tokens: Token[], counts: Counts): string {
  const header = "Count,Name,Edition,Card Number,Foil,Condition,Language";
  const rows: string[] = [];
  for (const t of tokens) {
    for (const foil of [false, true]) {
      const qty = counts[countKey(t, foil)] ?? 0;
      if (qty <= 0) continue;
      rows.push(
        [qty, csvEscape(t.name), csvEscape(t.edition), t.number, foil ? "Foil" : "", "Near Mint", "English"].join(","),
      );
    }
  }
  return [header, ...rows].join("\n");
}

/** Prefer the native share sheet (iOS keeps the filename that way), else a download link. */
export async function saveCsv(filename: string, content: string): Promise<void> {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const file = new File([blob], filename, { type: "text/csv" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
