/** One row of public/catalog.json, written by scripts/build_catalog.py. */
export interface Token {
  name: string;
  edition: string;
  editionCode: string;
  number: string;
  type: string;
  doubleFaced: boolean;
  printingId: string;
}

export interface Catalog {
  generatedAt: string | null;
  tokens: Token[];
}

/** Owned counts keyed by `${printingId}|${foil ? "F" : "N"}`. */
export type Counts = Record<string, number>;

export const countKey = (t: Token, foil: boolean) => `${t.printingId}|${foil ? "F" : "N"}`;
