# MTG Token Intake

Log the Magic: The Gathering tokens you own and get them into your
[Deckbox](https://deckbox.org) collection.

The token catalog comes from **Deckbox itself**, not Scryfall, because Deckbox
lists a double-sided token as a single card (e.g. `Spirit // Powerstone` in
`Extras: The Brothers' War`). Using Deckbox's own names and edition strings
means the exported CSV matches on import, double-sided tokens included.

Two pieces:

1. **`scripts/build_catalog.py`** reads every `Extras:` edition from
   Deckbox's editions page and writes `public/catalog.json`.
2. **The web app** (Vite + TypeScript, phone-first) works like the
   [MTG Checklist Builder](https://github.com/DaedalusAlpha/mtg-collection),
   but reads that catalog instead of Scryfall. Pick token sets, fill in a
   per-set checklist (regular and foil rows, `+`/`−` steppers), review, and
   export a Deckbox import CSV. Counts and selected sets are kept in
   `localStorage`, so a reload won't lose them.

   Or switch to **By name** to log tokens that aren't sorted by set: type a
   name ("Soldier") and every printing across all sets shows up, newest set
   first, with its picture, set and printed number. Add a set-name word, code
   or number to narrow it ("soldier 2021", "treasure 14"). Only one-sided
   tokens show unless **Double-sided too** is on. Counts land in the same
   store as the checklists, so Export includes them even for sets you never
   picked.

Later on: work out which tokens your built decks need.

## Build the catalog

Deckbox has no public API, so the script reads HTML pages. It waits between
requests (1.5 s by default) and caches pages in `scripts/.cache/`.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r scripts/requirements.txt
npm run catalog                                     # every Extras edition
python scripts/build_catalog.py --only TFDN TBLB    # just some sets
python scripts/build_catalog.py --refresh           # re-download
```

Commit the updated `public/catalog.json`. Re-run it when a new set comes out.

> **Status:** verified against live Deckbox on 2026-12-12: 229 `Extras:`
> editions, 8,181 tokens (3,871 double-sided; three Wilds of Eldraine role tokens named `A // B` print both halves on one face). The test fixtures in
> `scripts/tests/fixtures/` are real saved pages. Deckbox names tokens
> inconsistently (`Cat`, `Token: Ninja`, `Mercenary // Token: Meteorite`), and
> the catalog keeps those names exactly as Deckbox has them so imports match.
> Every set fits on one page today; the script warns if that changes.
>
> Each token also keeps Deckbox's **printing note** (`printingNote`), the
> hover note next to the card number on a set page. For double-sided tokens
> it's the numbers printed on each face, e.g. `#1 / #7` for Spirit //
> Powerstone (Deckbox #13). The app shows it; the CSV keeps Deckbox's own
> number, since that's what Deckbox matches on import.
>
> Each token also has Deckbox **image ids**: `imageId` (front, from the set
> page) and, for double-sided tokens, `backImageId` (from the token's own
> page, one extra request per double-sided token, about 2 hours for all of
> them the first time; cached after that). Images load in the browser from
> `https://s.deckbox.org/system/images/mtg/cards/<id>.jpg`.

## Run the app

```bash
npm install
npm run dev -- --host   # open the printed LAN URL on your phone
npm test                # TypeScript tests
python -m pytest -q     # catalog script tests
npm run build
```

## How the app is laid out

Same three screens and flow as mtg-collection:

- **Set picker** (`src/views/setPicker.ts`): every Deckbox `Extras:` edition,
  newest first, with chips for Main sets / Commander / Art Series / Secret
  Lair / Promos. Search matches set names and codes, and also token names,
  so typing `powerstone` lists every set that has one.
- **Checklist** (`src/views/checklist.ts`): a set switcher across the sets
  you picked, foil / non-foil / "with counts" chips, and kind chips
  (creatures, artifacts, double-sided, emblems, art cards, other) in place of
  mtg-collection's colour pips. Rows are in collector-number order and show
  the printed face numbers (e.g. `#1 / #7`) where Deckbox has them. Tap a row
  for the card image; a double-sided token shows its front and back side by
  side. If an image won't load, a text card with both
  faces shows instead, with a link to the token on Deckbox.
  Desktop keys match: ↑/↓ move, ←/→ or 0–9 set the count, Enter image,
  `[`/`]` switch set.
- **Export** (`src/views/exportView.ts`): per-set summary and the Deckbox CSV.

What's different from mtg-collection, because Deckbox's catalog doesn't have
it: no prices or colours, and no Manabox export (Manabox needs
Scryfall IDs). Both finishes are always offered, since Deckbox doesn't say
which tokens were printed in foil.

Data flow: `src/catalog.ts` loads `catalog.json` and builds sets and rows,
`src/state.ts` holds app state, `src/storage.ts` persists it (and moves over
counts saved by the earlier search-only version), `src/csv.ts` writes the
CSV.

## Import into Deckbox

Export the CSV from the app, then in Deckbox go to your Inventory, choose
Import, and upload the file. The columns are
`Count,Name,Edition,Card Number,Foil,Condition,Language`, the same format as
[mtg-collection](https://github.com/DaedalusAlpha/mtg-collection). Deckbox
lists any rows it couldn't match after the import.

## Deploy

`.github/workflows/deploy.yml` tests, builds and publishes the app to GitHub
Pages, like mtg-collection. The site will be at
https://daedalusalpha.github.io/mtg-tokens/.

GitHub Pages on a private repo needs a paid plan (and the site is public even
then), so one-time setup is:

1. Either make the repo public (Settings → General → Danger Zone → Change
   visibility), or have GitHub Pro.
2. Settings → Pages → Build and deployment → Source: **GitHub Actions**.
3. Actions → Deploy to GitHub Pages → **Run workflow** on `main`.

After that, every push to `main` redeploys while the repo is public. While
it's private, pushes skip the deploy and only a manual run publishes.
