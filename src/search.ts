import type { Token, TokenSet } from "./types.ts";

function words(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

export interface SetMatch {
  set: TokenSet;
  /** Names of the set's tokens that match the query, when the set itself didn't. */
  tokenHits: string[];
}

/**
 * Set-picker search: a set matches on its own name or code, or because some
 * of its tokens match (so "powerstone" finds every set with a Powerstone).
 */
export function searchSets(sets: TokenSet[], tokens: Token[], query: string): SetMatch[] {
  const ws = words(query);
  if (ws.length === 0) return sets.map((set) => ({ set, tokenHits: [] }));

  const hitsByCode = new Map<string, Set<string>>();
  for (const t of tokens) {
    const hay = `${t.name} ${t.type}`.toLowerCase();
    if (!ws.every((w) => hay.includes(w))) continue;
    let names = hitsByCode.get(t.editionCode);
    if (!names) hitsByCode.set(t.editionCode, (names = new Set()));
    names.add(t.name);
  }

  const matches: SetMatch[] = [];
  for (const set of sets) {
    const hay = `${set.name} ${set.code}`.toLowerCase();
    if (ws.every((w) => hay.includes(w))) matches.push({ set, tokenHits: [] });
    else if (hitsByCode.has(set.code)) matches.push({ set, tokenHits: [...hitsByCode.get(set.code)!] });
  }
  return matches;
}
