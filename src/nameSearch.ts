import { tokenFaces } from "./catalog.ts";
import type { Token, TokenSet } from "./types.ts";
import { badgeText } from "./views/setBadge.ts";

/** "Token: Ninja" -> "Ninja". Deckbox adds the prefix to some token names and not others. */
export function plainFace(face: string): string {
  return face.replace(/^Token:\s*/i, "").trim();
}

/** A token's name as people say it: "Mercenary // Token: Meteorite" -> "Mercenary // Meteorite". */
export function plainName(t: Token): string {
  return tokenFaces(t).map(plainFace).join(" // ");
}

function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}']+/u)
    .filter(Boolean);
}

export interface NameGroup {
  /** Plain name shared by every printing in the group, e.g. "Soldier". */
  name: string;
  tokens: Token[];
  /** 0 = a face is exactly the searched name, 1 = a face starts with it, 2 = other. */
  rank: number;
}

export interface NameSearchOptions {
  includeDoubleFaced: boolean;
}

/**
 * Search-by-name intake: every printing, across all sets, whose name matches
 * the query, grouped by name. Each query word must start a word of the
 * token's name, or name its set (code with or without Deckbox's "T", the badge
 * the app shows, or a word of the set name), or be its Deckbox number or a printed number. So
 * "soldier" finds Soldier, Human Soldier, Kor Soldier; "soldier m21" or
 * "soldier 3" narrows that down.
 *
 * Groups with a face that is exactly the name searched for come first, then
 * names that start with it, then the rest; printings inside a group run
 * newest set first, then by number.
 */
export function searchByName(tokens: Token[], sets: TokenSet[], query: string, opts: NameSearchOptions): NameGroup[] {
  const qWords = wordsOf(query);
  if (qWords.length === 0) return [];
  const setByCode = new Map(sets.map((s) => [s.code, s]));

  const groups = new Map<string, NameGroup>();
  for (const t of tokens) {
    if (t.doubleFaced && !opts.includeDoubleFaced) continue;
    const faces = tokenFaces(t).map(plainFace);
    const nameWords = faces.flatMap(wordsOf);
    const set = setByCode.get(t.editionCode);
    const code = t.editionCode.toLowerCase();
    const setWords = [code, ...(code.length > 3 && code.startsWith("t") ? [code.slice(1)] : []), badgeText(t.editionCode, set?.name).toLowerCase(), ...wordsOf(set?.name ?? "")];
    const numbers = [t.number.toLowerCase(), ...(t.printingNote ? wordsOf(t.printingNote) : [])];

    const nameHits: string[] = [];
    let ok = true;
    for (const w of qWords) {
      if (nameWords.some((nw) => nw.startsWith(w))) nameHits.push(w);
      else if (!setWords.some((sw) => sw.startsWith(w)) && !numbers.includes(w)) {
        ok = false;
        break;
      }
    }
    // At least one word has to be about the name; "m21" alone isn't a name search.
    if (!ok || nameHits.length === 0) continue;

    const wanted = nameHits.join(" ");
    const faceKeys = faces.map((f) => wordsOf(f).join(" "));
    const rank = faceKeys.includes(wanted) ? 0 : faceKeys.some((f) => f.startsWith(wanted)) ? 1 : 2;

    const name = faces.join(" // ");
    let g = groups.get(name);
    if (!g) groups.set(name, (g = { name, tokens: [], rank }));
    g.rank = Math.min(g.rank, rank);
    g.tokens.push(t);
  }

  return sortGroups([...groups.values()], setByCode);
}

/** Group tokens by plain name with no search, e.g. to review everything counted. Alphabetical. */
export function groupByName(tokens: Token[], sets: TokenSet[]): NameGroup[] {
  const groups = new Map<string, NameGroup>();
  for (const t of tokens) {
    const name = plainName(t);
    let g = groups.get(name);
    if (!g) groups.set(name, (g = { name, tokens: [], rank: 0 }));
    g.tokens.push(t);
  }
  const result = sortGroups([...groups.values()], new Map(sets.map((s) => [s.code, s])));
  return result.sort((a, b) => a.name.localeCompare(b.name));
}

function sortGroups(groups: NameGroup[], setByCode: Map<string, TokenSet>): NameGroup[] {
  const order = (t: Token) => setByCode.get(t.editionCode)?.order ?? Number.MAX_SAFE_INTEGER;
  for (const g of groups) {
    g.tokens.sort((a, b) => order(a) - order(b) || a.number.localeCompare(b.number, undefined, { numeric: true }));
  }
  return groups.sort((a, b) => a.rank - b.rank || b.tokens.length - a.tokens.length || a.name.localeCompare(b.name));
}
