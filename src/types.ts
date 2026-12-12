/** One row of public/catalog.json, written by scripts/build_catalog.py. */
export interface Token {
  name: string;
  edition: string;
  editionCode: string;
  number: string;
  type: string;
  doubleFaced: boolean;
  printingId: string;
  /**
   * Deckbox's printing note: for double-sided tokens usually the numbers
   * printed on each face ("#1 / #7", "9 OTJ / 20 OTJ"), sometimes other text
   * ("KR Promo"). Empty or missing when Deckbox has none.
   */
  printingNote?: string;
  /** Deckbox image id of the front face; see imageUrl() in catalog.ts. */
  imageId?: string;
  /** Deckbox image id of the back face of a double-sided token. */
  backImageId?: string;
}

export interface Catalog {
  generatedAt: string | null;
  tokens: Token[];
}

/** Which kind of Extras edition a set is, for the set picker's chips. */
export type SetGroup = "main" | "commander" | "art" | "secret-lair" | "promo";

/** One Deckbox "Extras:" edition, built from the catalog. */
export interface TokenSet {
  code: string;
  /** Deckbox's edition string, e.g. "Extras: The Brothers' War". */
  edition: string;
  /** Edition without the "Extras: " prefix, for display. */
  name: string;
  group: SetGroup;
  tokenCount: number;
  dfcCount: number;
  /** Catalog order, which is Deckbox's editions-page order (newest first). */
  order: number;
}

/** What a token is, used for the row stripe and the checklist's kind filter. */
export type TokenKind = "dfc" | "creature" | "artifact" | "emblem" | "art" | "other";

export const KIND_FILTER_KEYS: TokenKind[] = ["creature", "artifact", "dfc", "emblem", "art", "other"];

/** A checklist row: one finish (regular or foil) of one token. */
export interface RowVariant {
  /** Stable across catalog rebuilds: `${printingId}-n` or `${printingId}-f`. */
  key: string;
  tokenIndex: number;
  foil: boolean;
}

export type FoilFilter = "all" | "foil" | "nonfoil";

export interface ChecklistFilters {
  foilFilter: FoilFilter;
  countedOnly: boolean;
  kindFilters: Record<TokenKind, boolean>;
}

/** setCode -> variantKey -> quantity */
export type CountsStore = Record<string, Record<string, number>>;
