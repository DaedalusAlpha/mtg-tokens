export interface ExportLine {
  /** Deckbox's own edition string, e.g. "Extras: The Brothers' War". */
  edition: string;
  number: string;
  /** Deckbox's own name, e.g. "Spirit // Powerstone" or "Token: Ninja". */
  name: string;
  foil: boolean;
  qty: number;
}

function csvEscape(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

/**
 * Deckbox import CSV — same columns as mtg-collection's export. Name and
 * Edition are Deckbox's own strings from the catalog, so double-sided tokens
 * match as one card on import.
 */
export function buildDeckboxCsv(lines: ExportLine[]): string {
  const header = "Count,Name,Edition,Card Number,Foil,Condition,Language";
  const rows = lines.map((l) =>
    [l.qty, csvEscape(l.name), csvEscape(l.edition), l.number, l.foil ? "Foil" : "", "Near Mint", "English"].join(","),
  );
  return [header, ...rows].join("\n");
}

/**
 * Save a CSV to the device. iOS Safari frequently ignores the `download`
 * attribute's suggested filename on blob: URLs, but honors the real filename
 * when a File goes through the native Share Sheet, so prefer that path.
 */
export async function triggerDownload(filename: string, content: string): Promise<void> {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const file = new File([blob], filename, { type: "text/csv" });

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return; // user cancelled
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
