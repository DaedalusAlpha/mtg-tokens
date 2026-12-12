import { describe, expect, it } from "vitest";
import { buildDeckboxCsv } from "./csv.ts";
import { filterTokens } from "./search.ts";
import type { Token } from "./types.ts";

const dfc: Token = {
  name: "Spirit // Powerstone", edition: "Extras: The Brothers' War", editionCode: "TBRO",
  number: "13", type: "Token", doubleFaced: true, printingId: "71070",
};
const spirit: Token = { ...dfc, name: "Spirit", number: "1", type: "Token Creature - Spirit", doubleFaced: false, printingId: "70437" };

describe("buildDeckboxCsv", () => {
  it("writes Deckbox names, editions and a foil row per owned finish", () => {
    const csv = buildDeckboxCsv([dfc, spirit], { "71070|N": 2, "71070|F": 1 });
    expect(csv.split("\n")).toEqual([
      "Count,Name,Edition,Card Number,Foil,Condition,Language",
      `2,"Spirit // Powerstone","Extras: The Brothers' War",13,,Near Mint,English`,
      `1,"Spirit // Powerstone","Extras: The Brothers' War",13,Foil,Near Mint,English`,
    ]);
  });
});

describe("filterTokens", () => {
  it("matches every word and can limit to double-sided", () => {
    expect(filterTokens([dfc, spirit], "spirit power")).toEqual([dfc]);
    expect(filterTokens([dfc, spirit], "tbro", true)).toEqual([dfc]);
  });
});
