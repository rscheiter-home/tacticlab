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

| Suite                                    | Tests | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/__tests__/puzzleSession.test.ts`    | 16    | Setup move and orientation for both colours, malformed puzzles, validation, mate in one, multi-move solutions with opponent replies, wrong and illegal moves, alternative checkmates, underpromotion, castling (including king-takes-rook UCI), en passant, hint levels, reveal, replay positions. Uses real Lichess puzzles.                                                                                                                                                                                                                                                                                                                                 |
| `src/__tests__/domain.test.ts`           | 23    | Rating (expected score, K factor, direction, clamping, convergence simulation), spaced repetition (creation, intervals, hinted reviews, graduation, priority), stats (local days, streaks, smoothing), theme categories, workout sizing and planning, Rush rules, rated modes, settings sanitising, export format round trip, rejection messages and rejection of unreadable values.                                                                                                                                                                                                                                                                          |
| `src/__tests__/puzzleController.test.ts` | 7     | The React hook that drives a puzzle, with fake timers: setup move animation, solving, wrong-move flash and take-back, opponent reply, switching puzzles mid-flash (the Rush flow), reveal animation.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `src/__tests__/boardPieces.test.ts`      | 4     | Board geometry for both orientations, piece identity tracking through moves, captures, castling and promotion, invalid FEN handling.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `test/integration/trainer.test.ts`       | 21    | Real SQLite (`node:sqlite`) with the 400-puzzle fixture: every fixture puzzle replayed to the end, indexes, selection by rating and theme, bounds and exclusions, window widening, match counts, idempotent migrations, attempt recording and rating persistence, unrated repeats and modes, adaptive difficulty following performance, review scheduling, theme and custom filters, daily workout (including skips), bookmarks, streaks, personal bests, weak themes, export and import round trip, reset, transaction serialisation, skipping puzzles missing from the dataset, Rush excluded from average solve time, recovery from corrupt stored values. |
| `test/integration/dataset.test.ts`       | 5     | The shipped 50,000-puzzle database: checksum matches `datasetInfo.ts`, metadata, every puzzle replayed with chess.js and correctly oriented, coverage of every rating band from 600 to 2500 (at least 1,500 each) and every theme category (at least 150 each), average selection time under 5 ms.                                                                                                                                                                                                                                                                                                                                                            |
| `src/__tests__/engine.test.ts`           | 15    | Engine service against a scripted engine: handshake, job queue, stale output, cancellation, preemption, watchdog, restart, suspend and resume.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `src/__tests__/analysisDomain.test.ts`   | 20    | Scores, move tree, material counting, comparison verdicts, explanations and their evidence.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `test/integration/analysis.test.ts`      | 17    | The shipped Stockfish build running in Node: forced mates, promotion, castling, en passant, comparison, cache, isolation from training data, schema 1 upgrade, engine page without external references.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `pipeline/tests/test_core.py`            | 9     | CSV parsing with and without header, validation, filters, deterministic seeded keys, bottom-k, water-filling allocation, deterministic selection, end-to-end database build.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Latest results

Analysis feature, 2026-12-18: TypeScript, ESLint and Prettier clean, **Jest 9 suites, 128 tests passed**. The pipeline did not change and its tests were not rerun.

### Analysis performance (Release builds, 2026-12-18)

Measured with a temporary screen (since removed) that ran five positions. Physical iPhone 17 and iPhone 17 Pro simulator, one run each after the last optimisation.

| Measurement                                   | iPhone 17                | Simulator                |
| --------------------------------------------- | ------------------------ | ------------------------ |
| Engine start, first time                      | 301 ms (529 ms earlier)  | 687 ms                   |
| Engine start, later                           | 177 to 182 ms            | 525 to 533 ms            |
| First useful evaluation (depth 8)             | 61 to 62 ms              | 61 to 62 ms              |
| Depth 14 reached                              | 62 to 402 ms             | 62 to 180 ms             |
| Initial analysis, three lines                 | 801 ms, depth 16 to 18   | 803 ms, depth 17 to 19   |
| Move comparison complete                      | 2.05 to 2.11 s           | 2.04 to 2.08 s           |
| Speed                                         | 1.06 to 1.25 million n/s | 1.18 to 1.44 million n/s |
| Cancel until the next position's first result | 67 to 98 ms              | 70 to 105 ms             |
| Longest JavaScript stall during a search      | 48 ms (405 ms before)    | 37 ms (240 ms before)    |
| Frames per second during a search             | 58 (50 before)           | 59 (54 before)           |

"Before" is the same test before engine updates were limited to five per second and lines to 16 half-moves.

- Memory, simulator only, during the benchmark (before the optimisation): app 335 MB, engine's WebKit process 466 MB resident. Not measured on the phone.
- Size: the installed iPhone app grew from 62.2 MB to 66.8 MB (+4.5 MB); the engine page is 2.5 MB of that.

### Analysis on the simulator (Release build)

Verified: upgrade of a copy of a real progress database (123 attempts, rating, reviews and workouts unchanged); wrong move, analysis, return and solve, with the rating unchanged, one attempt recorded and analysis time not counted; History, including attempts without recorded moves; flip with arrows; knight promotion through the picker; license screen. Found and fixed here: arrows did not turn with a flipped board; "N pawns ahead" described a change in material, not the balance. An intermittent test failure led to a third: when time ran out mid-iteration, the two compared moves could be one depth apart (3 of 40 searches in a direct probe); results now come from the last iteration both moves finished.

Not tested: airplane mode, the engine error and retry screen, dark mode on the release build, VoiceOver in analysis, Puzzle Rush by hand since this change, and Android.

### Earlier results

Run on 2026-12-17, macOS (Darwin 25.6), Node 24.18, Python 3.14.6.

- `npm run check`: TypeScript clean, ESLint clean, Prettier clean, **Jest 6 suites, 76 tests passed** in about 18 s.
- `npm run test:pipeline`: **9 passed**.
- Full pipeline build from the Lichess dump (6,217,718 rows): 26.5 s, 2,483,947 eligible, 50,000 selected, 0 invalid candidates.
- Determinism: rebuilding into a scratch file gave the same 50,000 puzzles with identical moves and ratings as the committed database (SHA-256 of the ordered `id, moves, rating` rows matched: `c6c30e1b…`). The file checksum itself differs between builds only because the build time is stored in `meta`.

## Independent code review

A separate review agent read the core logic (solving, trainer, repositories, controller, session and Rush screens, import) on 2026-12-17. It found no SQL injection and no transaction nesting, and confirmed five bugs, all now fixed with regression tests where testable:

1. Review, bookmark and workout sessions ended early if a referenced puzzle was missing from the dataset (now skipped).
2. The auto-advance timer was never cancelled, so tapping Next quickly could load two puzzles; rapid Skip taps could too (now cancelled, and stale loads are ignored).
3. Rush attempts were stored with a 1 ms duration, skewing workout sizing (real duration now, and Rush is excluded from the average).
4. A hand-edited import could store an unparseable rating, date or workout list (now rejected on import, and tolerated on read).
5. A pending Rush timer from a finished run could replace the first puzzle of the next run (now cancelled per run).

Smaller fixes: the wrong-move marker no longer stays visible after Reveal, and Retry clears the previous rating badge. Two latent issues were noted and left as documented limitations (see PROGRESS.md).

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

Bugs found on the simulator and fixed (each with a regression test where possible): Rush crashed on an empty placeholder position; concurrent transactions when a Rush run ended; hinted solves showed as "0 solved"; route params caused a render loop; selection returned nothing for out-of-range targets; workout skips did not count.

### Standalone Release build

On 2026-12-17, with CocoaPods 1.17.0 installed, `npx expo run:ios --configuration Release` built the app with 0 errors (app bundle about 100 MB uncompressed on the simulator, mostly the puzzle database and the Hermes engine). It installed and ran on the iPhone 17 Pro simulator without Expo Go or a dev server. On first launch it copied the bundled puzzle database, showed onboarding, and served an adaptive puzzle.

### Physical device and TestFlight upload

On 2026-12-17 a Release build was signed with the owner's paid team, installed on a physical iPhone 17 with `xcrun devicectl`, and launched. Build 1.0.0 (1) was archived and uploaded to App Store Connect (upload succeeded; dSYM warnings for prebuilt React Native frameworks only). Build 2 (new icon) was uploaded and installed on the same iPhone the same day. Note: Homebrew's `rsync` on PATH breaks `xcodebuild -exportArchive` with "Copy failed"; run it with `/usr/bin` first on PATH.

### Android release APK (emulator)

On 2026-12-17 the signed release APK (1.0.0, versionCode 1, 108 MB, all four ABIs) was installed on an Android 16 emulator (Pixel 7 profile, Google APIs arm64 image). It launched in about 1.4 s and showed onboarding; an adaptive puzzle rendered flipped for Black with the setup move highlighted; Solution revealed the line (rating -17); Retry and tapping the moves solved it, with the opponent's reply played automatically; Next loaded a new puzzle; Rush started with timer and strikes; Explore, Review (missed puzzle scheduled), Progress (rating, streak, chart) and Settings rendered; the Android back button returned home; the adaptive launcher icon displayed correctly. Logcat showed no crashes or JavaScript errors. Not tested: a physical Android phone, drag moves, sound and haptics, export and import on Android.

### Not yet verified

- Importing a progress file through the document picker (the import logic is covered by the integration round-trip test, but the picker flow was not exercised)
- Sound and haptics (the simulator does not produce haptics; sound output was not checked)
- VoiceOver navigation
- Using the app on the physical iPhone beyond launch, and any physical Android phone
- End-to-end UI automation: no Maestro or Detox setup yet (neither is installed; adding one is a future step)
