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
2. **The web app** (Vite + TypeScript, phone-first) loads that catalog. You
   search, tap `+` for each token you own (regular or foil), and export a
   Deckbox import CSV. Counts are kept in `localStorage`, so a reload won't
   lose them.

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

> **Status:** the parser was written against a text view of Deckbox's pages,
> and the test fixtures in `scripts/tests/fixtures/` are hand-written
> approximations. It has not been run against the live site yet. When you first
> run it, save a real editions page and printings page over the fixtures, then
> fix the parser if the tests fail. The committed `catalog.json` only holds
> three sample rows until then.

## Run the app

```bash
npm install
npm run dev -- --host   # open the printed LAN URL on your phone
npm test                # TypeScript tests
python -m pytest -q     # catalog script tests
npm run build
```

## Import into Deckbox

Export the CSV from the app, then in Deckbox go to your Inventory, choose
Import, and upload the file. The columns are
`Count,Name,Edition,Card Number,Foil,Condition,Language`, the same format as
[mtg-collection](https://github.com/DaedalusAlpha/mtg-collection). Deckbox
lists any rows it couldn't match after the import.

## Deploy

`.github/workflows/deploy.yml` builds the app and publishes it to GitHub
Pages. It only runs manually for now, because Pages on a private repo needs a
paid GitHub plan. If you make the repo public, turn on Settings → Pages →
Source: GitHub Actions, and add the `push` trigger back to the workflow.
