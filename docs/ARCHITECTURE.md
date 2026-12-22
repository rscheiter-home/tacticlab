# Architecture

## Overview

```
 Expo Router screens (src/app)
        |  useApp(): trainer, settings, player, colors
        v
 AppContext (src/state)  ---- opens databases at boot, owns settings and theme
        |
        v
 Trainer (src/services/trainer.ts)  ---- application service: puzzle choice, recording, workouts, export
        |                    \
        v                     v
 PuzzleRepo            ProgressRepo           (src/data)
        \                    /
         v                  v
   Sql interface (src/data/sql.ts)
     app: expo-sqlite (expoDb.ts)      tests: node:sqlite (test/helpers/nodeSql.ts)

 Pure domain (src/domain): puzzle, puzzleSession, rating, srs, themes, stats, training, settings, exportFormat
 UI (src/ui): Board, usePuzzleController, components, charts, theme, feedback (sound/haptics)
```

Rules that keep this testable:

- `src/domain` is pure TypeScript with no React Native imports. Chess rules come from `chess.js`.
- Repositories only see the small async `Sql` interface. The same SQL runs on expo-sqlite in the app and on Node's built-in `node:sqlite` in integration tests, against the real fixture and production puzzle databases.
- The `Trainer` takes `now` and `random` functions, so tests can control time and randomness.
- Screens hold UI state only. Anything persisted goes through the `Trainer`.

## Databases

Two SQLite files, so progress is fully separate from puzzle data:

- `progress.db`: the user's data. Opened read-write in WAL mode with foreign keys on. Versioned with `PRAGMA user_version` and forward-only migrations (`src/data/migrations.ts`). Opening a database from a newer app version fails with a clear error instead of corrupting it.
- `puzzles-<dataset version>.db`: the bundled puzzle database, attached to the progress connection as schema `pz`, read-only in practice. On first launch (and after an app update that ships a new dataset version) the asset is copied to the app's SQLite directory through a temporary file and then renamed, so an interrupted copy never leaves a half-written database. Older dataset files are deleted. Progress refers to puzzles by Lichess id, so it survives dataset updates; puzzles that are no longer in the dataset are simply skipped.

All transactions on the shared connection go through a queue (`transactionQueue` in `src/data/sql.ts`) because SQLite has no nested transactions and independent async callers (for example the last Rush attempt and the Rush result) could otherwise interleave.

### Puzzle database schema

```sql
puzzles(id TEXT PRIMARY KEY, fen, moves, rating, rating_dev, popularity, nb_plays,
        themes, game_url, opening_tags, rnd INTEGER)        -- rnd: seeded random key
INDEX puzzles_rating_rnd ON puzzles(rating, rnd)
puzzle_themes(theme, rating, puzzle_id, PRIMARY KEY(theme, rating, puzzle_id)) WITHOUT ROWID
themes(theme PRIMARY KEY, count, min_rating, max_rating, avg_rating)
meta(key PRIMARY KEY, value)   -- dataset version, source checksum, seed, filters, build time
```

`fen` and `moves` are exactly as in the Lichess CSV: the position before the opponent's setup move, and UCI moves starting with that setup move.

### Puzzle selection

`PuzzleRepo.findOne` picks a puzzle near a target rating, optionally restricted to themes and a hard rating range, excluding recent ids, preferring puzzles the player has never attempted:

1. Try rating windows of 1x, 2x, 4x and 8x the requested width around the target.
2. Within a window, pick a random pivot on the `rnd` column and take the first matching row at or after it (wrapping around), which gives a uniform random choice using the `(rating, rnd)` index instead of `ORDER BY RANDOM()`.
3. If nothing matches, fall back to the nearest ratings.

Theme filters use `puzzle_themes`, keyed by `(theme, rating)`. Composite categories (for example "mate in three or more") expand to several tags. On the production database, selection averages well under 5 ms in the integration tests.

### Progress database schema (version 3)

```sql
kv(key PRIMARY KEY, value)                        -- settings (JSON), player.rating, player.games, player.onboarded
attempts(id, puzzle_id, mode, started_at, duration_ms, outcome, hints, revealed, rated,
         puzzle_rating, rating_before, rating_after, local_day,
         wrong_moves JSON)                        -- v2: [{ply, uci}], null before v2
attempt_themes(attempt_id -> attempts.id ON DELETE CASCADE, theme)   -- for per-theme stats
review_items(puzzle_id PRIMARY KEY, due_at, interval_days, ease, reps, lapses, graduated, created_at, updated_at)
bookmarks(puzzle_id PRIMARY KEY, created_at)
personal_bests(mode PRIMARY KEY, score, achieved_at)
rush_runs(id, started_at, score, strikes)
workouts(day PRIMARY KEY, minutes, puzzle_ids JSON, completed_ids JSON, created_at)
analysis_cache(key PRIMARY KEY, entry JSON, used_at)   -- v2: engine results, bounded, not exported

-- v3: gameplay. New tables only; nothing above changed.
games(id, source 'app'|'import', status 'active'|'finished', mode, original_mode, rated, player_color,
      strength, bot JSON, initial_fen, current_fen, moves JSON, plies, time_initial_ms, time_increment_ms,
      clock_w, clock_b, takebacks, draw_offer_ply, started_at, updated_at, finished_at, active_ms,
      result, reason, eco, opening, headers JSON, analysis_state, summary JSON)
      UNIQUE INDEX on rated WHERE status = 'active' AND rated = 1        -- one unfinished rated game
game_ratings(id, game_id UNIQUE, completed_at, opponent_rating, expected, score, k,
             rating_before, rating_after, rating_change, provisional, player_color, time controls)
game_analysis(game_id PRIMARY KEY -> games.id ON DELETE CASCADE, engine_id, data JSON, updated_at)
                                                      -- engine results, bounded, not exported
```

`local_day` is the device-local calendar day (`YYYY-MM-DD`) at the time of the attempt, so streaks and daily activity follow the user's own days.

## Solving engine

`src/domain/puzzle.ts` parses a Lichess record and applies the setup move. `src/domain/puzzleSession.ts` is an immutable state machine:

- phases: `playing`, `opponent` (waiting for the scripted reply), `solved`, `failedReveal`
- `playMove(state, uci)` returns `illegal`, `wrong`, `correct` or `solved`. A move is correct if it equals the expected solution move (castling is normalised so `e1h1` and `e1g1` both work) or if it gives checkmate. A wrong move does not change the position; it sets `failed`.
- `playOpponent`, `requestHint` (two levels), `revealSolution`, `replayFens`, `outcome` (`solved`, `solvedWithHelp`, `failed`)

`src/ui/usePuzzleController.ts` wraps it for React: it animates the setup move, schedules the opponent's reply, flashes and takes back wrong moves, animates a reveal, and plays sounds and haptics. All timers are cleared when the puzzle changes.

## Analysis mode

```
 analysis screen (src/app/analysis.tsx) + panels, EvalBar (src/ui/analysis)
        |  useEngine, useLiveAnalysis, useComparison      (lifetime, debounce, stale checks)
        v
 Analyzer (src/engine/Analyzer.ts)     White-relative scores, SAN lines, cache, attempt vs solution
        |                       \
        v                        v
 EngineService                 AnalysisCacheRepo (src/data)
 (src/engine: UCI, job queue)
        |  EngineTransport: start, send, dispose
        v
 app: EngineHost (hidden WebView > Web Worker > Stockfish WASM)      tests: child process, same files

 Pure domain (src/domain/analysis): score, position, moveTree, puzzleTree, material, compare, explain
```

- **Engine files.** `vendor/stockfish/` holds the unmodified npm build and its provenance. `node scripts/build_engine_html.mjs` embeds it in `assets/engine/engine.html`, one page with no external references and a content security policy that blocks all network access. The page starts the worker from blob URLs and passes UCI lines through in batches.
- **EngineService** owns one engine: handshake, version, hash size, job queue, cancellation, suspend and resume, a watchdog for hung searches, and restart after a crash. A search takes a FEN plus moves, MultiPV, `searchmoves`, and a time and/or depth limit. Urgent searches (the board position) interrupt background ones (the comparison), which are then run again.
- **Scores** are converted once, in `Analyzer`, from side-to-move to White's point of view. Whose view is displayed is decided in `perspective.ts` (`EvalView`). Mates are a separate kind and never turned into centipawns for display.
- **Move tree** (`moveTree.ts`): immutable, branches on a different move, never deletes. It is seeded with the solution as the main line and each recorded wrong move as a variation.
- **Cache key:** engine build, MultiPV, `searchmoves`, the position after the last capture or pawn move, and the moves since then (older history cannot matter for repetition). A result from a longer search also answers a shorter one.
- **Isolation:** the screen reads puzzles and recorded wrong moves and writes only to `analysis_cache`. Time spent in analysis is subtracted from the solving time of an unfinished puzzle.
- **Tuning:** all limits are in `src/engine/engineInfo.ts`.

Lifecycle: the engine starts when the screen opens and is destroyed when it closes. Going to the background cancels all searches; returning issues them again.

## Gameplay

```
 play, game-setup, game, game-review, games, import-game (src/app)      Progress > Gameplay
        |                    |                     |
        v                    v                     v
 GameController         useGameAnalysis       GameService (src/services/games.ts)
 (one running game:     (full-game pass)      (start, save, rate, PGN, preferences)
  turns, clock, bot)         |                     |
        |                    v                     v
        v              analyzeGame            GameRepo (src/data/gameRepo.ts)
   EngineBot           (src/engine)
        \                    /
         v                  v
     EngineService, Analyzer: the same as in puzzle analysis

 Pure domain (src/domain/game): game, rules, clock, strength, gameRating, classify, review, pgn, openings, gameStats
```

- **A game** is an immutable record (`game.ts`): every action returns a new one or null. The controller holds the current one, runs the clock and asks the bot for moves.
- **Persistence:** the game is saved after every move, takeback, pause and result, so it survives the app being closed at any moment. Saves are queued in order. If one fails, the screen says so and offers to retry.
- **The result and the rating** are written in one transaction, and `game_ratings.game_id` is unique, so finishing twice rates once.
- **Late engine answers:** a bot search is tied to the position it was asked for and is cancelled by a takeback, a pause, the end of the game or leaving. `EngineService` adds its own barrier (D21).
- **Clock:** counted from timestamps, not ticks. Starts with the first move and stops in the background or when the screen is left.
- **Engine lifetime:** `EngineSlot` mounts the hidden engine page while a game screen has focus, and only then.
- **Full-game analysis** (`gameAnalysis.ts`): a scan of every position, then a detailed comparison of suspicious moves, worst first. The state is plain data, stored as it grows and resumed from there. The position on the board always has priority.
- **Review tree:** the same `moveTree` as puzzle analysis. Nodes 0 to N are the game and can never change; anything with a higher id is a variation.
- **Walkthrough** (`walkthrough.ts`): what the review is about at any time, either a move of the game (board before or after it) or an exploration with the place to return to. Exploring is explicit state, not derived from the node, because a refutation often starts with the moves of the game.
- **Displayed perspective:** `evalView(setting, side)` gives the side a plus stands for, the user's side and a label. `formatScore` and `explain` require the side, so a score cannot be shown without choosing one. Nothing stored or cached depends on it.
- **Evaluation perspective:** engine output becomes White's score in one place, `toWhite`, for live and cached results alike; the cache keeps the raw engine score together with the position. Stored game analysis is White's. Only quality (`classify.ts`, `compare.ts`) looks at it from the mover's side.
- **Extension points:** strength mapping in `strength.ts`, limits in `engineInfo.ts`, opponents behind the `Bot` interface in `bot.ts`.

### Puzzles from your own games (planned, not built)

The data needed already exists: `game_analysis` keeps, for every mistake, the position, the best move with its line, the second line's score and the loss. A later version could:

1. Collect mistakes of at least 10 points where the best line wins material or mates (`explain.ts` facts).
2. Keep only positions with one clearly best move: search again with two lines, at depth, and require a gap of at least 20 points at every move of the player.
3. Build a record in the existing puzzle shape (the position before the opponent's last move, then the moves), so `puzzleSession`, the board and analysis work unchanged.
4. Store it in a new `own_puzzles` table in progress.db with a link to the game, never in the bundled puzzle database, and leave it out of the puzzle rating: such puzzles have no measured rating.
5. Offer it as one entry in Review ("From your games") using the existing spaced repetition.

## Board

`src/ui/board/Board.tsx` is a custom board drawn with `react-native-svg` (squares, highlights, legal-move dots, check marker, hint arrows, coordinates) with each piece as an absolutely positioned view animated by Reanimated. Pieces keep stable ids across positions (`reconcilePieces` in `pieces.ts`), so a move animates the piece that moved, captures fade, and castling and promotion animate correctly. Input uses the React Native responder system: tap-tap and drag-and-drop share one code path, legal moves come from `chess.js`, and promotions open a picker. An invalid FEN (for example while a puzzle is loading) renders an empty, inert board.

## Training logic

- **Rating** (`rating.ts`): Elo with K = 40 / 24 / 16 by experience, clamped to 400..3200. Only the first attempt of a puzzle in a rated mode changes the rating.
- **Spaced repetition** (`srs.ts`): SM-2 variant. See the header comment for the exact rules.
- **Adaptive target** (`training.ts`): player rating plus the difficulty offset (-150, 0, +150) plus a small random jitter.
- **Daily workout** (`training.ts`, `Trainer.buildWorkout`): size from the time budget and average solve time; up to 40% due reviews, about a third weak themes, rest adaptive. Stored per day so it can be resumed.
- **Puzzle Rush** (`training.ts`): target rating starts below the player's level and rises with each puzzle; ends at 3 strikes or 3 minutes. Attempts are recorded as `rush` (unrated, not added to reviews).
- **Stats** (`stats.ts`): local-day streaks, accuracy smoothed towards a 60% prior with weight 5, weakness score per theme.

## Puzzle pipeline

`pipeline/` is a small Python project managed with `uv` (it creates a local `.venv`; nothing is installed globally).

```bash
cd pipeline && uv run python build_db.py --download
```

Steps:

1. Stream `data/raw/lichess_db_puzzle.csv.zst` (downloaded from `https://database.lichess.org/lichess_db_puzzle.csv.zst` with `--download`; its SHA-256 is recorded). Rows are parsed one at a time; the 6.2 million row dump takes under 30 seconds and little memory.
2. Filter: at least 200 plays, rating deviation at most 80, popularity at least 85, rating 400 to 3200, at most 16 moves.
3. Sample deterministically: every candidate gets a key from `blake2b(seed:id)`. A bounded bottom-k heap per 100-point rating band (and per tracked theme) keeps the lowest keys, so the result depends only on the dump and the seed, not on row order, and memory stays small.
4. Validate the candidates with `python-chess` (legal setup move and solution, an even number of moves so the player makes the last move, mate tags actually end in mate). Invalid candidates are skipped and counted in the report.
5. Allocate band quotas by water-filling, so bands with few puzzles keep everything they have and the rest is spread evenly. Then top up tracked themes that have fewer than `--theme-min` (400) puzzles from their own lowest-key candidates, fill any shortfall from the remaining lowest keys, and trim any excess by removing the highest keys (never a theme top-up).
6. Write the SQLite database (schema above), `VACUUM` it, and write `assets/db/puzzles.report.json` (source, checksum, seed, filters, counts per band and theme, rejections) and `src/data/datasetInfo.ts` (version and SHA-256 the app and tests use).

Options: `--count`, `--seed`, `--theme-min`, `--min-plays`, `--max-rating-dev`, `--min-popularity`, `--limit-rows` (quick runs), `--out`, `--no-app-info`, `--export-csv`. The test fixture (`test/fixtures/puzzles-fixture.db`, 400 puzzles) is built with the same script from the first 300,000 rows and seed `fixture`.

Dataset version format: `lichess-<first 8 hex of source sha256>-<seed>-<count>`.

## Progress export format

A UTF-8 JSON file, written by `buildExport` and read by `parseExport` in `src/domain/exportFormat.ts`:

```json
{
  "format": "tacticlab-progress",
  "version": 1,
  "exportedAt": "2026-12-17T10:00:00.000Z",
  "app": { "name": "TacticLab", "version": "1.0.0", "schemaVersion": 3 },
  "puzzleDataset": "lichess-5ca83388-tacticlab-v1-50000",
  "tables": {
    "kv": [
      { "key": "player.rating", "value": "1174" },
      { "key": "settings", "value": "{...}" }
    ],
    "attempts": [{ "id": 1, "puzzle_id": "kMlXL", "mode": "adaptive", "...": "..." }],
    "attempt_themes": [],
    "review_items": [],
    "bookmarks": [],
    "personal_bests": [],
    "rush_runs": [],
    "workouts": [],
    "games": [],
    "game_ratings": []
  }
}
```

- `tables` holds every progress table except `analysis_cache` and `game_analysis`, one object per row, with the column names of the schema above.
- `format` must be `tacticlab-progress`. `version` is the file format version (currently 1). `app.schemaVersion` is the progress database schema version that produced it.
- Import rejects files with the wrong format, a newer format or schema version, missing required tables (`kv`, `attempts`, `review_items`, `bookmarks`) or malformed rows, and explains why. A valid import replaces all progress in one transaction. Files from schema version 1 import normally; their attempts simply have no recorded wrong moves. Files from before version 3 have no `games` or `game_ratings`; both are optional.

## Configuration and permissions

- `app.json`: bundle id and Android package `io.tacticlab.app`, automatic light/dark, `usesNonExemptEncryption: false`, microphone permission disabled for `expo-audio`, Android `RECORD_AUDIO` blocked.
- `metro.config.js` adds `.db`, `.html` and `.txt` as asset extensions for the puzzle database, the engine page and the engine license.
- No network access is used at runtime. The only links out are "Open on Lichess" and the dataset credit, which open the browser.
