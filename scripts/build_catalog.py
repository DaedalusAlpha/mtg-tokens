#!/usr/bin/env python3
"""Build public/catalog.json from Deckbox's "Extras:" editions.

Deckbox has no public API, so this reads its HTML pages:

1. https://deckbox.org/editions lists every edition. Token sets are the ones
   whose name starts with "Extras:" (e.g. "Extras: Foundations (TFDN)"), each
   linking to /games/mtg/printings?f=z<id>.
2. Each edition's printings page is a table of Name | Ed./Nr. | Price | Type.
   Double-sided tokens are a single row named "Front // Back", which is the
   whole reason we use Deckbox rather than Scryfall.

3. Card images: each row's link carries the front image id (data-tt). The
   back image is only on the token's own page, so for double-sided tokens the
   script also fetches that page (one request per double-sided token; skip
   with --no-backs). Images are served from
   https://s.deckbox.org/system/images/mtg/cards/<id>.jpg.

The names and numbers written to the catalog are Deckbox's own, so the CSV the
web app exports matches what Deckbox's importer expects.

Usage:
    pip install -r scripts/requirements.txt
    python scripts/build_catalog.py                  # all Extras editions
    python scripts/build_catalog.py --only TFDN TBLB # just these set codes
    python scripts/build_catalog.py --refresh        # re-download set pages
    python scripts/build_catalog.py --no-backs       # skip back-image lookups

Fetched pages are cached in scripts/.cache/ so re-runs don't hit Deckbox
again. --refresh re-downloads the editions and set pages but keeps cached
token pages, since a printing's images don't change. Requests are spaced out (--delay) to be polite.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urljoin, urlparse

import requests
from bs4 import BeautifulSoup, Tag

BASE = "https://deckbox.org"
EDITIONS_URL = f"{BASE}/editions"
ROOT = Path(__file__).resolve().parent.parent
CACHE_DIR = Path(__file__).resolve().parent / ".cache"
OUT_PATH = ROOT / "public" / "catalog.json"
USER_AGENT = "mtg-tokens-catalog/0.1 (personal collection tool)"


@dataclass
class Edition:
    id: str  # Deckbox's f=z<id> value, without the "z"
    name: str  # e.g. "Extras: Foundations"
    code: str  # e.g. "TFDN" (may be empty)


@dataclass
class Token:
    name: str  # Deckbox card name, e.g. "Spirit // Powerstone"
    edition: str  # Deckbox edition name, e.g. "Extras: The Brothers' War"
    editionCode: str
    number: str  # Deckbox "Ed./Nr." value
    type: str  # e.g. "Token Creature - Spirit" or "Token"
    doubleFaced: bool
    printingId: str  # Deckbox ?printing= id, for linking back
    # Deckbox's printing note, shown as a hover note by the card number. For
    # double-sided tokens it's usually the numbers printed on each face, e.g.
    # "#1 / #7" or "9 OTJ / 20 OTJ"; sometimes other text ("KR Promo"). "" if none.
    printingNote: str = ""
    # Deckbox image ids: https://s.deckbox.org/system/images/mtg/cards/<id>.jpg.
    # imageId is the front (from the set page); backImageId is the back of a
    # double-sided token (from its own page). "" if unknown.
    imageId: str = ""
    backImageId: str = ""


# ---------------------------------------------------------------- fetching


class Fetcher:
    def __init__(self, delay: float, refresh: bool) -> None:
        self.delay = delay
        self.refresh = refresh
        self.session = requests.Session()
        self.session.headers["User-Agent"] = USER_AGENT
        self._last = 0.0

    def get(self, url: str, *, refreshable: bool = True) -> str:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        key = hashlib.sha1(url.encode()).hexdigest()[:16]
        path = CACHE_DIR / f"{key}.html"
        if path.exists() and not (self.refresh and refreshable):
            return path.read_text(encoding="utf-8")
        wait = self.delay - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        resp = self.session.get(url, timeout=30)
        self._last = time.monotonic()
        resp.raise_for_status()
        path.write_text(resp.text, encoding="utf-8")
        return resp.text


# ----------------------------------------------------------------- parsing

_EDITION_HREF = re.compile(r"/games/mtg/printings\?f=z(\d+)")
_CODE = re.compile(r"\(([A-Z0-9_]+)\)")


def parse_editions(html: str) -> list[Edition]:
    """Return every "Extras:" edition linked from the editions index."""
    soup = BeautifulSoup(html, "html.parser")
    seen: dict[str, Edition] = {}
    for a in soup.find_all("a", href=_EDITION_HREF):
        name = a.get_text(" ", strip=True)
        if not name.startswith("Extras:"):
            continue
        m = _EDITION_HREF.search(a["href"])
        assert m
        # The set code sits right after the link, e.g. "Extras: Foundations (TFDN)".
        trailing = a.next_sibling if isinstance(a.next_sibling, str) else ""
        parent_text = a.parent.get_text(" ", strip=True) if a.parent else ""
        code_match = _CODE.search(trailing) or _CODE.search(parent_text)
        seen.setdefault(m.group(1), Edition(m.group(1), name, code_match.group(1) if code_match else ""))
    return list(seen.values())


def _printing_id(href: str) -> str:
    return parse_qs(urlparse(href).query).get("printing", [""])[0]


def parse_printings(html: str, edition: Edition) -> tuple[list[Token], str | None]:
    """Parse one printings page. Returns (tokens, next_page_url_or_None)."""
    soup = BeautifulSoup(html, "html.parser")
    tokens: list[Token] = []
    for a in soup.find_all("a", href=re.compile(r"/mtg/[^?]+\?printing=\d+")):
        row = a.find_parent("tr")
        if not isinstance(row, Tag):
            continue
        cells = row.find_all("td")
        if len(cells) < 2:
            continue
        name = a.get_text(" ", strip=True) or unquote(urlparse(a["href"]).path.split("/mtg/", 1)[1])
        texts = [c.get_text(" ", strip=True) for c in cells]
        # The Ed./Nr. cell holds a set-symbol SVG plus <span class="note">NUMBER</span>.
        note = cells[1].find("span", class_="note")
        number = note.get_text(strip=True) if isinstance(note, Tag) else ""
        if not number:
            number = next((t for t in texts[1:] if re.fullmatch(r"[0-9]+[a-zA-Z]?", t)), "")
        note_icon = cells[1].find(class_="s_note")
        printing_note = str(note_icon.get("data-title", "")).strip() if isinstance(note_icon, Tag) else ""
        image_id = str(a.get("data-tt", "")).strip()
        # Columns: Name | Ed./Nr. | Price | Type | Mana Cost
        type_line = texts[3] if len(texts) > 3 else ""
        tokens.append(
            Token(
                name=name,
                edition=edition.name,
                editionCode=edition.code,
                number=number,
                type=type_line,
                doubleFaced=" // " in name,
                printingId=_printing_id(a["href"]),
                printingNote=printing_note,
                imageId=image_id if image_id.isdigit() else "",
            )
        )
    pages = re.search(r"Page\s+(\d+)\s+of\s+(\d+)", soup.get_text(" "))
    next_link = soup.find("a", string=re.compile(r"^\s*(Next|›|»)\s*$"))
    next_url = urljoin(BASE, next_link["href"]) if isinstance(next_link, Tag) and next_link.get("href") else None
    if pages and not next_url and int(pages.group(1)) < int(pages.group(2)):
        print(f"WARNING: {edition.name} has {pages.group(2)} pages but no Next link was found", file=sys.stderr)
    return tokens, next_url


_IMAGE_ID = re.compile(r"/system/images/mtg/cards/(\d+)\.jpg")


def parse_card_images(html: str) -> tuple[str, str]:
    """Return (front_image_id, back_image_id) from a token's own Deckbox page."""
    soup = BeautifulSoup(html, "html.parser")

    def image_id(el_id: str) -> str:
        img = soup.find("img", id=el_id)
        m = _IMAGE_ID.search(str(img.get("src", ""))) if isinstance(img, Tag) else None
        return m.group(1) if m else ""

    return image_id("card_image"), image_id("card_image_back")


def card_url(token: Token) -> str:
    return f"{BASE}/mtg/{quote(token.name, safe='')}?printing={token.printingId}"


def add_back_images(fetcher: Fetcher, tokens: list[Token]) -> None:
    """Fetch each double-sided token's page for its back image (and front, if missing)."""
    todo = [t for t in tokens if t.doubleFaced]
    started = time.monotonic()
    missing = 0
    one_sided: list[Token] = []
    for i, t in enumerate(todo, 1):
        try:
            front, back = parse_card_images(fetcher.get(card_url(t), refreshable=False))
        except requests.RequestException as err:
            print(f"WARNING: {t.edition} #{t.number} {t.name}: {err}", file=sys.stderr)
            missing += 1
            continue
        t.imageId = t.imageId or front
        t.backImageId = back
        if not back:
            # A "//" name with no back image is one card with two halves on the
            # same face (e.g. Wilds of Eldraine's "Monster // Sorcerer" role
            # token, printed head-to-tail), not a double-sided token.
            t.doubleFaced = False
            one_sided.append(t)
        if i % 100 == 0 or i == len(todo):
            mins = (time.monotonic() - started) / 60
            print(f"  back images: {i}/{len(todo)} ({mins:.0f} min)", file=sys.stderr, flush=True)
    if missing:
        print(f"WARNING: {missing} token pages couldn't be fetched", file=sys.stderr)
    if one_sided:
        names = ", ".join(f"{t.editionCode} #{t.number} {t.name}" for t in one_sided)
        print(f"{len(one_sided)} '//' tokens have no back, so they're marked one-sided: {names}", file=sys.stderr)


# -------------------------------------------------------------------- main


def build(fetcher: Fetcher, only: set[str] | None, backs: bool = True) -> list[Token]:
    editions = parse_editions(fetcher.get(EDITIONS_URL))
    if only:
        editions = [e for e in editions if e.code in only]
    print(f"{len(editions)} Extras editions", file=sys.stderr)
    out: list[Token] = []
    for i, ed in enumerate(editions, 1):
        url: str | None = f"{BASE}/games/mtg/printings?f=z{ed.id}"
        count = 0
        pages = 0
        while url and pages < 50:
            toks, url = parse_printings(fetcher.get(url), ed)
            out.extend(toks)
            count += len(toks)
            pages += 1
        print(f"[{i}/{len(editions)}] {ed.name} ({ed.code}): {count}", file=sys.stderr)
    if backs:
        add_back_images(fetcher, out)
    return out


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--only", nargs="*", help="limit to these Deckbox set codes, e.g. TFDN")
    p.add_argument("--delay", type=float, default=1.5, help="seconds between requests (default 1.5)")
    p.add_argument("--refresh", action="store_true", help="re-download instead of using the cache")
    p.add_argument("--no-backs", action="store_true", help="don't fetch token pages for back images")
    p.add_argument("--out", type=Path, default=OUT_PATH)
    args = p.parse_args(argv)

    tokens = build(Fetcher(args.delay, args.refresh), set(args.only) if args.only else None, not args.no_backs)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    payload = {"generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "tokens": [asdict(t) for t in tokens]}
    args.out.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    dfc = sum(t.doubleFaced for t in tokens)
    print(f"Wrote {len(tokens)} tokens ({dfc} double-sided) to {args.out}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
