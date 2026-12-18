"""Core, side-effect-free pieces of the puzzle pipeline (unit tested)."""

from __future__ import annotations

import csv
import hashlib
import heapq
import io
from dataclasses import dataclass, field
from typing import Iterable, Iterator

import chess

COLUMNS = [
    "PuzzleId",
    "FEN",
    "Moves",
    "Rating",
    "RatingDeviation",
    "Popularity",
    "NbPlays",
    "Themes",
    "GameUrl",
    "OpeningTags",
]

# Theme tags that the app exposes as training categories. Each gets a
# guaranteed minimum number of puzzles in the final selection (when the
# source has enough). Keep in sync with src/domain/themes.ts.
TRACKED_TAGS = [
    "fork", "pin", "skewer", "discoveredAttack", "doubleCheck", "sacrifice",
    "defensiveMove", "deflection", "attraction", "hangingPiece", "trappedPiece",
    "intermezzo", "quietMove", "clearance", "interference", "xRayAttack",
    "capturingDefender", "zugzwang", "promotion", "underPromotion", "advancedPawn",
    "kingsideAttack", "exposedKing", "mateIn1", "mateIn2", "mateIn3", "mateIn4",
    "mateIn5", "backRankMate", "smotheredMate", "mate", "opening", "middlegame",
    "endgame", "rookEndgame", "pawnEndgame", "crushing", "equality", "oneMove",
    "long", "veryLong", "enPassant", "castling",
]


@dataclass(frozen=True)
class Puzzle:
    id: str
    fen: str
    moves: tuple[str, ...]
    rating: int
    rating_dev: int
    popularity: int
    nb_plays: int
    themes: tuple[str, ...]
    game_url: str
    opening_tags: tuple[str, ...]


@dataclass(frozen=True)
class Filters:
    min_plays: int = 200
    max_rating_dev: int = 80
    min_popularity: int = 85
    min_rating: int = 400
    max_rating: int = 3200
    max_moves: int = 16


def parse_row(row: dict[str, str]) -> Puzzle:
    return Puzzle(
        id=row["PuzzleId"],
        fen=row["FEN"],
        moves=tuple(row["Moves"].split()),
        rating=int(row["Rating"]),
        rating_dev=int(row["RatingDeviation"]),
        popularity=int(row["Popularity"]),
        nb_plays=int(row["NbPlays"]),
        themes=tuple(row["Themes"].split()),
        game_url=row["GameUrl"],
        opening_tags=tuple((row.get("OpeningTags") or "").split()),
    )


def read_csv(stream: io.TextIOBase) -> Iterator[dict[str, str]]:
    """Stream rows as dicts; tolerates files with or without a header."""
    reader = csv.reader(stream)
    first = next(reader, None)
    if first is None:
        return
    header = first if first and first[0] == "PuzzleId" else None
    cols = header or COLUMNS + ["DailyDate"]
    if header is None:
        yield dict(zip(cols, first))
    for values in reader:
        if values:
            yield dict(zip(cols, values))


def passes_filters(p: Puzzle, f: Filters) -> str | None:
    """Return None if the puzzle passes the cheap quality filters, else a reason."""
    if p.nb_plays < f.min_plays:
        return "few_plays"
    if p.rating_dev > f.max_rating_dev:
        return "high_rating_deviation"
    if p.popularity < f.min_popularity:
        return "low_popularity"
    if not (f.min_rating <= p.rating <= f.max_rating):
        return "rating_out_of_range"
    if len(p.moves) < 2 or len(p.moves) > f.max_moves:
        return "move_count"
    if not p.themes:
        return "no_themes"
    return None


def validate(p: Puzzle) -> str | None:
    """Full chess validation with python-chess. Returns None if valid."""
    try:
        board = chess.Board(p.fen)
    except ValueError as e:
        return f"invalid_fen:{e}"
    if not board.is_valid():
        return "illegal_position"
    for i, uci in enumerate(p.moves):
        try:
            move = chess.Move.from_uci(uci)
        except ValueError:
            return f"bad_uci:{uci}"
        if not board.is_legal(move):
            return f"illegal_move:{i}:{uci}"
        board.push(move)
    if "mate" in p.themes and not board.is_checkmate():
        return "mate_not_checkmate"
    # Setup move + player/opponent pairs ending on a player move = an even
    # total number of moves, which Lichess guarantees.
    if len(p.moves) % 2 != 0:
        return "odd_move_count"
    return None


def sample_key(seed: str, puzzle_id: str) -> int:
    """Deterministic pseudo-random 64-bit key for bottom-k sampling."""
    h = hashlib.blake2b(f"{seed}:{puzzle_id}".encode(), digest_size=8).digest()
    return int.from_bytes(h, "big")


def rnd_key(seed: str, puzzle_id: str) -> int:
    """31-bit value stored in the DB for cheap random selection in the app."""
    h = hashlib.blake2b(f"rnd:{seed}:{puzzle_id}".encode(), digest_size=4).digest()
    return int.from_bytes(h, "big") & 0x7FFFFFFF


def rating_band(rating: int, width: int = 100) -> int:
    return (rating // width) * width


class BottomK:
    """Keeps the k items with the smallest keys (deterministic sampling)."""

    def __init__(self, k: int) -> None:
        self.k = k
        self._heap: list[tuple[int, str, Puzzle]] = []  # max-heap via negated key

    def offer(self, key: int, p: Puzzle) -> None:
        if self.k <= 0:
            return
        item = (-key, p.id, p)
        if len(self._heap) < self.k:
            heapq.heappush(self._heap, item)
        elif -self._heap[0][0] > key:
            heapq.heapreplace(self._heap, item)

    def items(self) -> list[tuple[int, Puzzle]]:
        return sorted(((-nk, p) for nk, _, p in self._heap), key=lambda t: t[0])

    def __len__(self) -> int:
        return len(self._heap)


def allocate(target: int, available: dict[int, int]) -> dict[int, int]:
    """Water-filling: spread `target` across bands as evenly as availability allows."""
    alloc = {b: 0 for b in available}
    remaining = target
    open_bands = {b for b, n in available.items() if n > 0}
    while remaining > 0 and open_bands:
        share = max(1, remaining // len(open_bands))
        progressed = False
        for b in sorted(open_bands):
            if remaining <= 0:
                break
            take = min(share, available[b] - alloc[b], remaining)
            if take > 0:
                alloc[b] += take
                remaining -= take
                progressed = True
        open_bands = {b for b in open_bands if alloc[b] < available[b]}
        if not progressed:
            break
    return alloc


@dataclass
class Selection:
    puzzles: list[Puzzle]
    stats: dict = field(default_factory=dict)


def select(
    rows: Iterable[dict[str, str]],
    count: int,
    seed: str,
    filters: Filters,
    theme_min: int,
    band_share: float = 0.9,
) -> Selection:
    """
    Single streaming pass. Rating bands of 100 points are sampled evenly
    (flattened distribution, so every skill level has enough puzzles), then
    tracked themes below `theme_min` are topped up. Over-sampling leaves
    room to drop puzzles that fail full validation.
    """
    stats: dict = {"rows": 0, "rejected": {}, "eligible": 0, "invalid": {}}
    bands: dict[int, BottomK] = {}
    eligible_per_band: dict[int, int] = {}
    n_bands_guess = (filters.max_rating - filters.min_rating) // 100 + 1
    band_cap = int(count * 2 / n_bands_guess) + 50
    theme_heaps = {t: BottomK(theme_min * 2) for t in TRACKED_TAGS}

    for row in rows:
        stats["rows"] += 1
        try:
            p = parse_row(row)
        except (KeyError, ValueError):
            stats["rejected"]["malformed"] = stats["rejected"].get("malformed", 0) + 1
            continue
        reason = passes_filters(p, filters)
        if reason:
            stats["rejected"][reason] = stats["rejected"].get(reason, 0) + 1
            continue
        stats["eligible"] += 1
        key = sample_key(seed, p.id)
        b = rating_band(p.rating)
        eligible_per_band[b] = eligible_per_band.get(b, 0) + 1
        bands.setdefault(b, BottomK(band_cap)).offer(key, p)
        for t in p.themes:
            h = theme_heaps.get(t)
            if h is not None:
                h.offer(key, p)

    # Validate candidates once (each puzzle may sit in several heaps).
    validity: dict[str, str | None] = {}

    def ok(p: Puzzle) -> bool:
        if p.id not in validity:
            validity[p.id] = validate(p)
            if validity[p.id]:
                kind = validity[p.id].split(":")[0]
                stats["invalid"][kind] = stats["invalid"].get(kind, 0) + 1
        return validity[p.id] is None

    band_valid = {b: [(k, p) for k, p in h.items() if ok(p)] for b, h in bands.items()}
    alloc = allocate(int(count * band_share), {b: len(v) for b, v in band_valid.items()})
    chosen: dict[str, tuple[int, Puzzle]] = {}
    for b, items in band_valid.items():
        for k, p in items[: alloc[b]]:
            chosen[p.id] = (k, p)

    # Theme top-up.
    protected: set[str] = set()
    for t, heap in theme_heaps.items():
        have = sum(1 for _, p in chosen.values() if t in p.themes)
        for k, p in heap.items():
            if have >= theme_min:
                break
            if p.id in chosen or not ok(p):
                continue
            chosen[p.id] = (k, p)
            protected.add(p.id)
            have += 1

    # Fill up to `count` from remaining band candidates, then trim any excess
    # (largest keys first, never removing theme top-ups).
    if len(chosen) < count:
        spare = sorted(
            ((k, p) for items in band_valid.values() for k, p in items if p.id not in chosen),
            key=lambda t: t[0],
        )
        for k, p in spare[: count - len(chosen)]:
            chosen[p.id] = (k, p)
    if len(chosen) > count:
        removable = sorted(
            (v for v in chosen.values() if v[1].id not in protected), key=lambda t: -t[0]
        )
        for k, p in removable[: len(chosen) - count]:
            del chosen[p.id]

    puzzles = sorted((p for _, p in chosen.values()), key=lambda p: p.id)
    stats["eligible_per_band"] = dict(sorted(eligible_per_band.items()))
    stats["selected"] = len(puzzles)
    return Selection(puzzles=puzzles, stats=stats)
