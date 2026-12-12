import { describe, expect, it } from "vitest";
import { buildSets, buildVariants, deckboxUrl, imageUrl, printingNoteLabel, setGroup, tokenKind, tokensForSet } from "./catalog.ts";
import { searchSets } from "./search.ts";
import type { Token } from "./types.ts";
import { badgeText } from "./views/setBadge.ts";

const base: Token = {
  name: "Spirit", edition: "Extras: The Brothers' War", editionCode: "TBRO",
  number: "1", type: "Token Creature - Spirit", doubleFaced: false, printingId: "70437",
};
const dfc: Token = { ...base, name: "Spirit // Powerstone", number: "13", type: "Token", doubleFaced: true, printingId: "71070" };
const ten: Token = { ...base, name: "Powerstone", number: "10", type: "Token Artifact - Powerstone", printingId: "70440" };
const two: Token = { ...base, name: "Soldier", number: "2", printingId: "70438" };
const otj: Token = { ...base, name: "Mercenary // Token: Meteorite", edition: "Extras: Outlaws of Thunder Junction", editionCode: "TOTJ", number: "10", type: "Token", doubleFaced: true, printingId: "9" };
const tokens = [otj, dfc, ten, base, two];

describe("buildSets", () => {
  it("groups by edition in catalog order with token and double-sided counts", () => {
    expect(buildSets(tokens)).toEqual([
      { code: "TOTJ", edition: otj.edition, name: "Outlaws of Thunder Junction", group: "main", tokenCount: 1, dfcCount: 1, order: 0 },
      { code: "TBRO", edition: base.edition, name: "The Brothers' War", group: "main", tokenCount: 4, dfcCount: 1, order: 1 },
    ]);
  });
});

describe("setGroup", () => {
  it("sorts editions into picker groups", () => {
    expect(setGroup("Extras: The Brothers' War Art Series")).toBe("art");
    expect(setGroup("Extras: Star Trek Commander")).toBe("commander");
    expect(setGroup("Extras: Goblin Storm Secret Lair")).toBe("secret-lair");
    expect(setGroup("Extras: Friday Night Magic")).toBe("promo");
    expect(setGroup("Extras: Star Trek")).toBe("main");
  });
});

describe("tokenKind", () => {
  it("classifies tokens for the stripe and kind filter", () => {
    expect(tokenKind(base)).toBe("creature");
    expect(tokenKind(dfc)).toBe("dfc");
    expect(tokenKind(ten)).toBe("artifact");
    expect(tokenKind({ ...base, type: "Emblem - Liliana" })).toBe("emblem");
    expect(tokenKind({ ...base, type: "Token - Art" })).toBe("art");
    expect(tokenKind({ ...dfc, edition: "Extras: Dominaria United Art Series" })).toBe("art");
    expect(tokenKind({ ...base, type: "Stickers" })).toBe("other");
  });
});

describe("tokensForSet / buildVariants", () => {
  it("sorts by collector number numerically and gives regular + foil rows with stable keys", () => {
    const set = tokensForSet(tokens, "TBRO");
    expect(set.map((t) => t.number)).toEqual(["1", "2", "10", "13"]);
    expect(buildVariants(set.slice(0, 1))).toEqual([
      { key: "70437-n", tokenIndex: 0, foil: false },
      { key: "70437-f", tokenIndex: 0, foil: true },
    ]);
  });
});

describe("searchSets", () => {
  it("matches sets by name or code, and by the tokens inside them", () => {
    const sets = buildSets(tokens);
    expect(searchSets(sets, tokens, "").length).toBe(2);
    expect(searchSets(sets, tokens, "brothers").map((m) => [m.set.code, m.tokenHits])).toEqual([["TBRO", []]]);
    expect(searchSets(sets, tokens, "meteorite").map((m) => [m.set.code, m.tokenHits])).toEqual([
      ["TOTJ", ["Mercenary // Token: Meteorite"]],
    ]);
    expect(searchSets(sets, tokens, "powerstone")[0].tokenHits).toEqual(["Spirit // Powerstone", "Powerstone"]);
  });
});

describe("badgeText", () => {
  it("drops the token T, and uses initials for internal codes", () => {
    expect(badgeText("TBRO")).toBe("BRO");
    expect(badgeText("TTRK")).toBe("TRK");
    expect(badgeText("SUNF")).toBe("SUNF");
    expect(badgeText("EX_SL_GS", "Goblin Storm Secret Lair")).toBe("GSSL");
    expect(badgeText("EX_145", "Magic Player Rewards")).toBe("MPR");
  });
});

describe("deckboxUrl", () => {
  it("links to the printing on Deckbox", () => {
    expect(deckboxUrl(dfc)).toBe("https://deckbox.org/mtg/Spirit%20%2F%2F%20Powerstone?printing=71070");
  });
});

describe("printingNoteLabel", () => {
  it("calls face numbers Printed and anything else a Note", () => {
    expect(printingNoteLabel("#1 / #7")).toBe("Printed");
    expect(printingNoteLabel("9 OTJ / 20 OTJ")).toBe("Printed");
    expect(printingNoteLabel("KR Promo")).toBe("Note");
  });
});

describe("imageUrl", () => {
  it("builds Deckbox image URLs and ignores missing ids", () => {
    expect(imageUrl("2033730")).toBe("https://s.deckbox.org/system/images/mtg/cards/2033730.jpg");
    expect(imageUrl("")).toBeNull();
    expect(imageUrl(undefined)).toBeNull();
  });
});
