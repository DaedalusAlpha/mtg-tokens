import type { Token } from "./types.ts";

/** Case-insensitive match on every word against name, type, edition and set code. */
export function filterTokens(tokens: Token[], query: string, dfcOnly = false): Token[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return tokens.filter((t) => {
    if (dfcOnly && !t.doubleFaced) return false;
    const hay = `${t.name} ${t.type} ${t.edition} ${t.editionCode}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
