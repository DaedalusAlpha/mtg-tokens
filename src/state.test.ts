import { beforeEach, describe, expect, it } from "vitest";
import { buildSets } from "./catalog.ts";
import { AppState } from "./state.ts";
import type { Token } from "./types.ts";

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
  removeItem(k: string) { this.data.delete(k); }
  clear() { this.data.clear(); }
}

const tok = (code: string, id: string): Token => ({
  name: "Soldier", edition: `Extras: ${code}`, editionCode: code, number: "1",
  type: "Token Creature - Soldier", doubleFaced: false, printingId: id,
});

describe("exportSetCodes", () => {
  beforeEach(() => {
    (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
  });

  it("exports selected sets plus any other set with counts, in catalog order", () => {
    const app = new AppState();
    const tokens = [tok("TA", "1"), tok("TB", "2"), tok("TC", "3"), tok("TD", "4")];
    app.allTokens = tokens;
    app.allSets = buildSets(tokens);
    app.selectedSetCodes = ["TC"];
    // Counted from search by name, in sets that were never picked.
    app.setCount("TD", "4-n", 2, false);
    app.setCount("TA", "1-f", 1, false);
    app.setCount("TB", "2-n", 1, false);
    app.setCount("TB", "2-n", 0, false);
    expect(app.exportSetCodes()).toEqual(["TC", "TA", "TD"]);
  });
});
