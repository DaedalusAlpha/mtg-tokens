import { escapeHtml } from "../dom.ts";

const SKIP_WORDS = new Set(["the", "of", "and", "a", "an", "in", "to", "for", "&"]);

/**
 * Short text for a set's badge. Deckbox token codes are usually the main set's
 * code with a "T" in front (TBRO, TOTJ), so the "T" is dropped. Some editions
 * only have internal codes (EX_145, EX_SL_GS); those use the name's initials.
 */
export function badgeText(code: string, name?: string): string {
  if (!code.startsWith("EX_") && code.length <= 5) {
    return code.length > 3 && code.startsWith("T") ? code.slice(1) : code;
  }
  if (!name) return code.replace(/^EX_/, "").slice(0, 4);
  const initials = name
    .replace(/[^\p{L}\p{N}\s&]/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !SKIP_WORDS.has(w.toLowerCase()))
    .map((w) => (/^\d+$/.test(w) ? w : w[0].toUpperCase()))
    .join("");
  return initials.slice(0, 4) || code.slice(0, 4);
}

/**
 * Deckbox has no set icons we can use, so each set gets a text badge in the
 * same tile mtg-collection uses for Scryfall's set icons.
 */
export function setBadgeHtml(code: string, name?: string): string {
  const text = badgeText(code, name);
  return `<div class="set-icon set-badge${text.length > 4 ? " long" : ""}" aria-hidden="true">${escapeHtml(text)}</div>`;
}
