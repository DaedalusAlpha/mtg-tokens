"""Tests run against real Deckbox pages saved on 2026-12-12."""

from pathlib import Path

from build_catalog import Edition, Token, add_back_images, card_url, parse_card_images, parse_editions, parse_printings

FIX = Path(__file__).parent / "fixtures"


def test_parse_editions_keeps_only_extras():
    eds = parse_editions((FIX / "editions.html").read_text())
    assert len(eds) == 229
    assert all(e.name.startswith("Extras:") for e in eds)
    assert all(e.code for e in eds)
    by_code = {e.code: e for e in eds}
    assert by_code["TBRO"] == Edition("73708", "Extras: The Brothers' War", "TBRO")
    assert by_code["TFDN"] == Edition("73868", "Extras: Foundations", "TFDN")
    assert by_code["TOTJ"] == Edition("73831", "Extras: Outlaws of Thunder Junction", "TOTJ")


def test_parse_printings_tbro():
    ed = Edition("73708", "Extras: The Brothers' War", "TBRO")
    toks, next_url = parse_printings((FIX / "printings_tbro.html").read_text(), ed)
    assert next_url is None
    assert len(toks) == 28
    first = toks[0]
    assert (first.name, first.number, first.type, first.doubleFaced, first.printingId) == (
        "Spirit",
        "1",
        "Token Creature - Spirit",
        False,
        "70437",
    )
    saheeli = next(t for t in toks if t.printingId == "71080")
    assert saheeli.name == "Emblem: Saheeli, Filigree Master // Powerstone"
    assert saheeli.number == "22"
    assert saheeli.doubleFaced
    assert sum(t.doubleFaced for t in toks) >= 10
    assert all(t.edition == ed.name and t.editionCode == "TBRO" for t in toks)
    assert [t.number for t in toks] == [str(i) for i in range(1, 29)]


def test_parse_printings_totj_double_faced_names():
    ed = Edition("73831", "Extras: Outlaws of Thunder Junction", "TOTJ")
    toks, _ = parse_printings((FIX / "printings_totj.html").read_text(), ed)
    names = {(t.number, t.name) for t in toks}
    assert ("17", "Token: Meteorite") in names
    assert ("56", "Mercenary // Token: Meteorite") in names


def test_parse_printings_reads_printing_notes():
    ed = Edition("73708", "Extras: The Brothers' War", "TBRO")
    toks, _ = parse_printings((FIX / "printings_tbro.html").read_text(), ed)
    by_id = {t.printingId: t for t in toks}
    assert by_id["71070"].name == "Spirit // Powerstone"
    assert by_id["71070"].printingNote == "#1 / #7"
    assert by_id["71072"].printingNote == "#2 / #7"
    assert by_id["70437"].printingNote == ""  # plain Spirit has no note
    assert by_id["72559"].printingNote == "KR Promo"  # not every note is face numbers
    assert sum(bool(t.printingNote) for t in toks) == 14


def test_parse_printings_totj_printing_notes():
    ed = Edition("73831", "Extras: Outlaws of Thunder Junction", "TOTJ")
    toks, _ = parse_printings((FIX / "printings_totj.html").read_text(), ed)
    notes = {t.printingNote for t in toks}
    assert "9 OTJ / 20 OTJ" in notes
    assert sum(bool(t.printingNote) for t in toks) == 75


def test_parse_printings_reads_front_image_ids():
    ed = Edition("73708", "Extras: The Brothers' War", "TBRO")
    toks, _ = parse_printings((FIX / "printings_tbro.html").read_text(), ed)
    by_id = {t.printingId: t for t in toks}
    assert by_id["71070"].imageId == "2033730"
    assert by_id["71072"].imageId == "2033731"
    assert all(t.imageId.isdigit() for t in toks)
    assert all(t.backImageId == "" for t in toks)  # backs come from token pages


def test_parse_card_images_front_and_back():
    assert parse_card_images((FIX / "card_tbro_71070.html").read_text()) == ("2033730", "2037917")
    assert parse_card_images("<html></html>") == ("", "")


def test_card_url_quotes_double_faced_names():
    t = Token("Spirit // Powerstone", "Extras: The Brothers' War", "TBRO", "13", "Token", True, "71070")
    assert card_url(t) == "https://deckbox.org/mtg/Spirit%20%2F%2F%20Powerstone?printing=71070"


def test_add_back_images_marks_tokens_without_a_back_one_sided():
    card = (FIX / "card_tbro_71070.html").read_text()
    dfc = Token("Spirit // Powerstone", "Extras: The Brothers' War", "TBRO", "13", "Token", True, "71070", imageId="2033730")
    role = Token("Monster // Sorcerer", "Extras: Wilds of Eldraine", "TWOE", "15", "Token", True, "1")
    single = Token("Spirit", "Extras: The Brothers' War", "TBRO", "1", "Token Creature - Spirit", False, "70437")

    class FakeFetcher:
        urls: list[str] = []

        def get(self, url, *, refreshable=True):
            self.urls.append(url)
            return card if "71070" in url else "<html></html>"

    fetcher = FakeFetcher()
    add_back_images(fetcher, [dfc, role, single])
    assert (dfc.backImageId, dfc.doubleFaced) == ("2037917", True)
    assert (role.backImageId, role.doubleFaced) == ("", False)
    assert len(fetcher.urls) == 2  # single-faced tokens aren't fetched
