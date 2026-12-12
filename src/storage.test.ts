import { beforeEach, describe, expect, it } from "vitest";
import { loadCounts, migrateLegacyCounts } from "./storage.ts";
import type { Token } from "./types.ts";

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
  removeItem(k: string) { this.data.delete(k); }
  clear() { this.data.clear(); }
}

const token: Token = {
  name: "Spirit", edition: "Extras: The Brothers' War", editionCode: "TBRO",
  number: "1", type: "Token Creature - Spirit", doubleFaced: false, printingId: "70437",
};

beforeEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
});

describe("migrateLegacyCounts", () => {
  it("moves the old flat counts into the per-set store once", () => {
    localStorage.setItem("mtg-tokens:counts", JSON.stringify({ "70437|N": 2, "70437|F": 1, "999|N": 4 }));
    const counts = loadCounts();
    expect(migrateLegacyCounts(counts, [token])).toEqual(["TBRO"]);
    expect(counts).toEqual({ TBRO: { "70437-n": 2, "70437-f": 1 } });
    expect(loadCounts()).toEqual(counts);
    expect(localStorage.getItem("mtg-tokens:counts")).toBeNull();
    expect(migrateLegacyCounts(counts, [token])).toEqual([]);
  });
});
