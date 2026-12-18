# Testing

## How to run

```bash
npm run check          # typecheck + lint + prettier check + all Jest tests
```

```bash
npm test               # Jest only
```

```bash
npm run test:pipeline  # Python pipeline tests (uv creates pipeline/.venv on first run)
```

## What is covered

| Suite                                    | Tests | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/__tests__/puzzleSession.test.ts`    | 16    | Setup move and orientation for both colours, malformed puzzles, validation, mate in one, multi-move solutions with opponent replies, wrong and illegal moves, alternative checkmates, underpromotion, castling (including king-takes-rook UCI), en passant, hint levels, reveal, replay positions. Uses real Lichess puzzles.                                                                                                                                                                                                          |
| `src/__tests__/domain.test.ts`           | 22    | Rating (expected score, K factor, direction, clamping, convergence simulation), spaced repetition (creation, intervals, hinted reviews, graduation, priority), stats (local days, streaks, smoothing), theme categories, workout sizing and planning, Rush rules, rated modes, settings sanitising, export format round trip and rejection messages.                                                                                                                                                                                   |
| `src/__tests__/puzzleController.test.ts` | 7     | The React hook that drives a puzzle, with fake timers: setup move animation, solving, wrong-move flash and take-back, opponent reply, switching puzzles mid-flash (the Rush flow), reveal animation.                                                                                                                                                                                                                                                                                                                                   |
| `src/__tests__/boardPieces.test.ts`      | 4     | Board geometry for both orientations, piece identity tracking through moves, captures, castling and promotion, invalid FEN handling.                                                                                                                                                                                                                                                                                                                                                                                                   |
| `test/integration/trainer.test.ts`       | 18    | Real SQLite (`node:sqlite`) with the 400-puzzle fixture: every fixture puzzle replayed to the end, indexes, selection by rating and theme, bounds and exclusions, window widening, match counts, idempotent migrations, attempt recording and rating persistence, unrated repeats and modes, adaptive difficulty following performance, review scheduling, theme and custom filters, daily workout (including skips), bookmarks, streaks, personal bests, weak themes, export and import round trip, reset, transaction serialisation. |
| `test/integration/dataset.test.ts`       | 5     | The shipped 50,000-puzzle database: checksum matches `datasetInfo.ts`, metadata, every puzzle replayed with chess.js and correctly oriented, coverage of every rating band from 600 to 2500 (at least 1,500 each) and every theme category (at least 150 each), average selection time under 5 ms.                                                                                                                                                                                                                                     |
| `pipeline/tests/test_core.py`            | 9     | CSV parsing with and without header, validation, filters, deterministic seeded keys, bottom-k, water-filling allocation, deterministic selection, end-to-end database build.                                                                                                                                                                                                                                                                                                                                                           |

## Latest results

Run on 2026-12-17, macOS (Darwin 25.6), Node 24.18, Python 3.14.6.

- `npm run check`: TypeScript clean, ESLint clean, Prettier clean, **Jest 6 suites, 72 tests passed** in about 18 s.
- `npm run test:pipeline`: **9 passed**.
- Full pipeline build from the Lichess dump (6,217,718 rows): 26.5 s, 2,483,947 eligible, 50,000 selected, 0 invalid candidates.
- Determinism: rebuilding into a scratch file gave the same 50,000 puzzles with identical moves and ratings as the committed database (SHA-256 of the ordered `id, moves, rating` rows matched: `c6c30e1b…`). The file checksum itself differs between builds only because the build time is stored in `meta`.

## Manual testing on the iOS Simulator

Expo Go on an iPhone 17 Pro simulator (iOS 26.5), driven through the simulator's accessibility tree and screenshots. Verified working:

- First launch onboarding and starting level; Train home with rating, streak, workout and mode tiles
- Adaptive puzzle as Black (board flipped), setup move animated and highlighted
- Tap-to-move with legal-move dots and capture rings, drag and drop, opponent auto-reply
- Hint level 1 (piece) and level 2 (arrow); "solved with a hint" outcome and rating change
- Mate with check highlight and success state; themes shown after solving
- Reveal solution animation, rating change on failure, replay Back
- Mistake appears in Review as scheduled for tomorrow
- Daily workout start (17 puzzles for 10 minutes) and skip counting
- Theme session (Skewers): a two-move solve with the opponent reply, +18 rating
- Custom session builder: difficulty range shown, theme chips, length, live match count (1,339 for Mate in two at My level), session starts with a 0 / 5 counter
- Promotion: hint arrow, pawn to the last rank opens the picker (queen, knight, rook, bishop), queen promotion gives mate and the puzzle is solved
- Puzzle Rush: start, setup moves, a correct solve (score 1), strikes, end after 3 strikes, new personal best shown and persisted on the Train tile
- Explore list with counts, Progress screen with charts, Settings (dark mode, board themes and preview), export to the share sheet (4 KB JSON)
- Progress persists across app restarts

Bugs found this way and fixed (each with a regression test where possible): Rush crashed on an empty placeholder position; concurrent transactions when a Rush run ended; hinted solves showed as "0 solved"; route params caused a render loop; selection returned nothing for out-of-range targets; workout skips did not count.

### Not yet verified

- Importing a progress file through the document picker (the import logic is covered by the integration round-trip test, but the picker flow was not exercised)
- Sound and haptics (the simulator does not produce haptics; sound output was not checked)
- VoiceOver navigation
- Any physical iPhone, a standalone (non Expo Go) build, and Android
- End-to-end UI automation: no Maestro or Detox setup yet (neither is installed; adding one is a future step)
