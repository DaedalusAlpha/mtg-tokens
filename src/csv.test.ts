import { describe, expect, it } from "vitest";
import { buildDeckboxCsv } from "./csv.ts";

describe("buildDeckboxCsv", () => {
  it("writes Deckbox names and editions, one row per finish", () => {
    const csv = buildDeckboxCsv([
      { name: "Spirit // Powerstone", edition: "Extras: The Brothers' War", number: "13", foil: false, qty: 2 },
      { name: "Spirit // Powerstone", edition: "Extras: The Brothers' War", number: "13", foil: true, qty: 1 },
      { name: 'Token: "Quoted"', edition: "Extras: Test", number: "1", foil: false, qty: 1 },
    ]);
    expect(csv.split("\n")).toEqual([
      "Count,Name,Edition,Card Number,Foil,Condition,Language",
      `2,"Spirit // Powerstone","Extras: The Brothers' War",13,,Near Mint,English`,
      `1,"Spirit // Powerstone","Extras: The Brothers' War",13,Foil,Near Mint,English`,
      `1,"Token: ""Quoted""","Extras: Test",1,,Near Mint,English`,
    ]);
  });
});
