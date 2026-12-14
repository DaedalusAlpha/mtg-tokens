import { describe, expect, it } from "vitest";
import { buildSets } from "./catalog.ts";
import { groupByName, plainName, searchByName } from "./nameSearch.ts";
import type { Token } from "./types.ts";

const t = (over: Partial<Token>): Token => ({
  name: "Soldier", edition: "Extras: Core Set 2021", editionCode: "TM21", number: "1",
  type: "Token Creature - Soldier", doubleFaced: false, printingId: String(Math.random()), ...over,
});

const m21Soldier = t({ number: "3" });
const broSoldier = t({ edition: "Extras: The Brothers' War", editionCode: "TBRO", number: "2" });
const human = t({ name: "Human Soldier", number: "7" });
const ninja = t({ name: "Token: Ninja", type: "Token Creature - Ninja", number: "9" });
const dfc = t({ name: "Soldier // Treasure", type: "Token", doubleFaced: true, number: "12", printingNote: "#4 / #14" });
const selfless = t({ name: "Selfless Spirit", number: "20" });
// Catalog order is newest first, so BRO is listed before M21.
const tokens = [broSoldier, m21Soldier, human, ninja, dfc, selfless];
const sets = buildSets(tokens);
const one = { includeDoubleFaced: false };

describe("searchByName", () => {
  it("puts the exact name first, every printing newest set first, then longer names", () => {
    const groups = searchByName(tokens, sets, "soldier", one);
    expect(groups.map((g) => g.name)).toEqual(["Soldier", "Human Soldier"]);
    expect(groups[0].tokens).toEqual([broSoldier, m21Soldier]);
  });

  it("matches word starts, not the middle of words", () => {
    expect(searchByName(tokens, sets, "sold", one).map((g) => g.name)).toEqual(["Soldier", "Human Soldier"]);
    expect(searchByName(tokens, sets, "elf", one)).toEqual([]);
  });

  it("ignores Deckbox's Token: prefix", () => {
    expect(searchByName(tokens, sets, "ninja", one)[0].name).toBe("Ninja");
    expect(searchByName(tokens, sets, "token", one)).toEqual([]);
  });

  it("leaves double-sided tokens out unless asked", () => {
    const all = searchByName(tokens, sets, "treasure", { includeDoubleFaced: true });
    expect(all.map((g) => g.name)).toEqual(["Soldier // Treasure"]);
    expect(searchByName(tokens, sets, "treasure", one)).toEqual([]);
  });

  it("narrows by set code (with or without the T), set name, or number", () => {
    expect(searchByName(tokens, sets, "soldier m21", one)[0].tokens).toEqual([m21Soldier]);
    expect(searchByName(tokens, sets, "soldier tbro", one)[0].tokens).toEqual([broSoldier]);
    expect(searchByName(tokens, sets, "soldier brothers", one)[0].tokens).toEqual([broSoldier]);
    expect(searchByName(tokens, sets, "soldier 3", one)[0].tokens).toEqual([m21Soldier]);
    expect(searchByName(tokens, sets, "soldier 14", { includeDoubleFaced: true })[0].tokens).toEqual([dfc]);
  });

  it("needs a name word: a set code alone finds nothing", () => {
    expect(searchByName(tokens, sets, "m21", one)).toEqual([]);
    expect(searchByName(tokens, sets, "  ", one)).toEqual([]);
  });
});

describe("groupByName", () => {
  it("groups alphabetically by plain name", () => {
    expect(groupByName([ninja, m21Soldier, broSoldier], sets).map((g) => [g.name, g.tokens.length])).toEqual([
      ["Ninja", 1],
      ["Soldier", 2],
    ]);
    expect(plainName(t({ name: "Mercenary // Token: Meteorite" }))).toBe("Mercenary // Meteorite");
  });
});
