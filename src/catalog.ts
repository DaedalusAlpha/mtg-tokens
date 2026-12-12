import type { Catalog, RowVariant, SetGroup, Token, TokenKind, TokenSet } from "./types.ts";

/** Load the token catalog that ships with the app (public/catalog.json). */
export async function fetchCatalog(): Promise<Catalog> {
  const res = await fetch("./catalog.json");
  if (!res.ok) throw new Error(`Failed to load catalog.json: ${res.status}`);
  return (await res.json()) as Catalog;
}

const EXTRAS_PREFIX = "Extras: ";

const PROMO_EDITIONS = /\b(Judge|League|Friday Night Magic|Player Rewards|Promos?|Prerelease|Release|Arena|Game Day|Store Championship|Convention|Heroes of the Realm)\b/i;

export function setGroup(edition: string): SetGroup {
  if (/Art Series/i.test(edition)) return "art";
  if (/Secret Lair/i.test(edition)) return "secret-lair";
  if (/Commander/i.test(edition)) return "commander";
  if (PROMO_EDITIONS.test(edition)) return "promo";
  return "main";
}

export const SET_GROUP_LABEL: Record<SetGroup, string> = {
  main: "Main sets",
  commander: "Commander",
  art: "Art Series",
  "secret-lair": "Secret Lair",
  promo: "Promos",
};

export const SET_GROUP_ORDER: SetGroup[] = ["main", "commander", "art", "secret-lair", "promo"];

/** Group the catalog into one TokenSet per Deckbox edition, keeping catalog (newest first) order. */
export function buildSets(tokens: Token[]): TokenSet[] {
  const byCode = new Map<string, TokenSet>();
  for (const t of tokens) {
    let set = byCode.get(t.editionCode);
    if (!set) {
      set = {
        code: t.editionCode,
        edition: t.edition,
        name: t.edition.startsWith(EXTRAS_PREFIX) ? t.edition.slice(EXTRAS_PREFIX.length) : t.edition,
        group: setGroup(t.edition),
        tokenCount: 0,
        dfcCount: 0,
        order: byCode.size,
      };
      byCode.set(t.editionCode, set);
    }
    set.tokenCount += 1;
    if (t.doubleFaced) set.dfcCount += 1;
  }
  return [...byCode.values()];
}

export function tokenKind(t: Token): TokenKind {
  if (/Art Series/i.test(t.edition) || /\bArt\b/.test(t.type)) return "art";
  if (t.doubleFaced) return "dfc";
  if (t.type.startsWith("Emblem")) return "emblem";
  if (t.type.includes("Creature")) return "creature";
  if (t.type.includes("Artifact")) return "artifact";
  return "other";
}

export const KIND_LABEL: Record<TokenKind, string> = {
  creature: "Creatures",
  artifact: "Artifacts",
  dfc: "Double-sided",
  emblem: "Emblems",
  art: "Art cards",
  other: "Other",
};

/** Row stripe colour per kind, in the same muted palette as mtg-collection's colour stripes. */
export const KIND_STYLE: Record<TokenKind, string> = {
  creature: "#1e6e3e",
  artifact: "#6c6c6c",
  dfc: "#1a5276",
  emblem: "#b7950b",
  art: "#6c3483",
  other: "#922b21",
};

/** A set's tokens in collector-number order ("2" before "10", "1a" after "1"). */
export function tokensForSet(tokens: Token[], code: string): Token[] {
  return tokens
    .filter((t) => t.editionCode === code)
    .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }) || a.name.localeCompare(b.name));
}

/**
 * Two rows per token, regular then foil. Deckbox doesn't say which tokens
 * were printed in foil, so both finishes are always offered (the foil filter
 * chips hide whichever you don't need).
 */
export function buildVariants(tokens: Token[]): RowVariant[] {
  return tokens.flatMap((t, tokenIndex) => [
    { key: variantKey(t, false), tokenIndex, foil: false },
    { key: variantKey(t, true), tokenIndex, foil: true },
  ]);
}

export function variantKey(t: Token, foil: boolean): string {
  return `${t.printingId}-${foil ? "f" : "n"}`;
}

/** "Spirit // Powerstone" -> ["Spirit", "Powerstone"]. */
export function tokenFaces(t: Token): string[] {
  return t.name.split(" // ");
}

/** Link to the token's own Deckbox page. */
export function deckboxUrl(t: Token): string {
  return `https://deckbox.org/mtg/${encodeURIComponent(t.name)}?printing=${encodeURIComponent(t.printingId)}`;
}

/** Label for a token's printing note: face numbers ("#1 / #7") read as "Printed", anything else as "Note". */
export function printingNoteLabel(note: string): string {
  return /\d/.test(note) && note.includes("/") ? "Printed" : "Note";
}

/** Deckbox's card image for an image id, or null when there isn't one. */
export function imageUrl(imageId: string | undefined): string | null {
  return imageId && /^\d+$/.test(imageId) ? `https://s.deckbox.org/system/images/mtg/cards/${imageId}.jpg` : null;
}
