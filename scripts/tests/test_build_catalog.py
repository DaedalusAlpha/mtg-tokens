from pathlib import Path

from build_catalog import Edition, parse_editions, parse_printings

FIX = Path(__file__).parent / "fixtures"


def test_parse_editions_keeps_only_extras():
    eds = parse_editions((FIX / "editions.html").read_text())
    assert [(e.id, e.name, e.code) for e in eds] == [
        ("73868", "Extras: Foundations", "TFDN"),
        ("73708", "Extras: The Brothers' War", "TBRO"),
    ]


def test_parse_printings_rows_and_double_faced():
    ed = Edition("73708", "Extras: The Brothers' War", "TBRO")
    toks, next_url = parse_printings((FIX / "printings_tbro.html").read_text(), ed)
    assert next_url is None
    assert [(t.name, t.number, t.type, t.doubleFaced, t.printingId) for t in toks] == [
        ("Spirit", "1", "Token Creature - Spirit", False, "70437"),
        ("Emblem: Saheeli, Filigree Master", "12", "Emblem", False, "70448"),
        ("Spirit // Powerstone", "13", "Token", True, "71070"),
    ]
    assert all(t.edition == "Extras: The Brothers' War" for t in toks)
