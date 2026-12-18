import io
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import build_db  # noqa: E402
from tacticlab_pipeline.core import (  # noqa: E402
    BottomK,
    Filters,
    allocate,
    parse_row,
    passes_filters,
    read_csv,
    sample_key,
    select,
    validate,
)

FIXTURE_CSV = Path(__file__).resolve().parent.parent.parent / "test" / "fixtures" / "puzzles-fixture.csv"

ROW = {
    "PuzzleId": "00sHx",
    "FEN": "q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17",
    "Moves": "e8d7 a2e6 d7d8 f7f8",
    "Rating": "1760",
    "RatingDeviation": "80",
    "Popularity": "83",
    "NbPlays": "72",
    "Themes": "mate mateIn2 middlegame short",
    "GameUrl": "https://lichess.org/yyznGmXs/black#34",
    "OpeningTags": "Italian_Game Italian_Game_Classical_Variation",
}


def test_parse_and_validate_documented_example():
    p = parse_row(ROW)
    assert p.moves == ("e8d7", "a2e6", "d7d8", "f7f8")
    assert p.themes[0] == "mate"
    assert validate(p) is None


def test_validate_rejects_bad_puzzles():
    p = parse_row(ROW)
    assert validate(p.__class__(**{**p.__dict__, "moves": ("e8d7", "a2a3")})).startswith("illegal_move")
    assert validate(p.__class__(**{**p.__dict__, "moves": ("e8d7", "a2e6", "d7d8")})) == "mate_not_checkmate"
    assert validate(p.__class__(**{**p.__dict__, "fen": "garbage"})).startswith("invalid_fen")


def test_filters():
    p = parse_row(ROW)
    assert passes_filters(p, Filters()) == "few_plays"
    assert passes_filters(p, Filters(min_plays=0, min_popularity=0)) is None
    assert passes_filters(p, Filters(min_plays=0, max_rating_dev=50)) == "high_rating_deviation"


def test_read_csv_with_and_without_header():
    header = ",".join(ROW.keys())
    line = ",".join(ROW.values())
    assert list(read_csv(io.StringIO(f"{header}\n{line}\n")))[0]["PuzzleId"] == "00sHx"
    assert list(read_csv(io.StringIO(f"{line}\n")))[0]["Moves"] == ROW["Moves"]


def test_sample_key_is_deterministic_and_seeded():
    assert sample_key("s", "abc") == sample_key("s", "abc")
    assert sample_key("s", "abc") != sample_key("t", "abc")


def test_bottom_k_keeps_smallest():
    h = BottomK(2)
    p = parse_row(ROW)
    for k in [5, 1, 9, 3]:
        h.offer(k, p.__class__(**{**p.__dict__, "id": str(k)}))
    assert [k for k, _ in h.items()] == [1, 3]


def test_allocate_water_fills():
    assert allocate(10, {1: 100, 2: 100}) == {1: 5, 2: 5}
    assert allocate(10, {1: 2, 2: 100}) == {1: 2, 2: 8}
    assert allocate(1000, {1: 3, 2: 4}) == {1: 3, 2: 4}


def test_select_is_deterministic_and_respects_count():
    rows = list(read_csv(FIXTURE_CSV.open()))
    f = Filters(min_plays=0, max_rating_dev=500, min_popularity=-100)
    a = select(rows, 100, "seed", f, theme_min=5)
    b = select(rows, 100, "seed", f, theme_min=5)
    c = select(rows, 100, "other", f, theme_min=5)
    assert len(a.puzzles) == 100
    assert [p.id for p in a.puzzles] == [p.id for p in b.puzzles]
    assert [p.id for p in a.puzzles] != [p.id for p in c.puzzles]
    assert all(validate(p) is None for p in a.puzzles)


def test_build_db_end_to_end(tmp_path):
    out = tmp_path / "p.db"
    rc = build_db.main([
        "--source", str(FIXTURE_CSV), "--out", str(out), "--count", "50", "--theme-min", "3",
        "--min-plays", "0", "--no-app-info",
    ])
    assert rc == 0
    con = sqlite3.connect(out)
    assert con.execute("SELECT COUNT(*) FROM puzzles").fetchone()[0] == 50
    assert con.execute("SELECT COUNT(*) FROM themes").fetchone()[0] > 5
    meta = dict(con.execute("SELECT key, value FROM meta").fetchall())
    assert meta["count"] == "50" and len(meta["source_sha256"]) == 64
    assert (tmp_path / "p.report.json").exists()
