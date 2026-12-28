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
| `src/__tests__/domain.test.ts`           | 24    | Rating (expected score, K factor, direction, clamping, convergence simulation), spaced repetition (creation, intervals, hinted reviews, graduation, priority), stats (local days, streaks, smoothing), theme categories, workout sizing and planning, Rush rules, rated modes, settings sanitising, export format round trip, rejection messages and rejection of unreadable values.                                                                                                                                                                                                                                                                          |
| `src/__tests__/puzzleController.test.ts` | 7     | The React hook that drives a puzzle, with fake timers: setup move animation, solving, wrong-move flash and take-back, opponent reply, switching puzzles mid-flash (the Rush flow), reveal animation.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `src/__tests__/boardPieces.test.ts`      | 4     | Board geometry for both orientations, piece identity tracking through moves, captures, castling and promotion, invalid FEN handling.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `test/integration/trainer.test.ts`       | 21    | Real SQLite (`node:sqlite`) with the 400-puzzle fixture: every fixture puzzle replayed to the end, indexes, selection by rating and theme, bounds and exclusions, window widening, match counts, idempotent migrations, attempt recording and rating persistence, unrated repeats and modes, adaptive difficulty following performance, review scheduling, theme and custom filters, daily workout (including skips), bookmarks, streaks, personal bests, weak themes, export and import round trip, reset, transaction serialisation, skipping puzzles missing from the dataset, Rush excluded from average solve time, recovery from corrupt stored values. |
| `test/integration/dataset.test.ts`       | 5     | The shipped 50,000-puzzle database: checksum matches `datasetInfo.ts`, metadata, every puzzle replayed with chess.js and correctly oriented, coverage of every rating band from 600 to 2500 (at least 1,500 each) and every theme category (at least 150 each), average selection time under 5 ms.                                                                                                                                                                                                                                                                                                                                                            |
| `src/__tests__/engine.test.ts`           | 15    | Engine service against a scripted engine: handshake, job queue, stale output, cancellation, preemption, watchdog, restart, suspend and resume.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `src/__tests__/analysisDomain.test.ts`   | 20    | Scores, move tree, material counting, comparison verdicts, explanations and their evidence.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `test/integration/analysis.test.ts`      | 17    | The shipped Stockfish build running in Node: forced mates, promotion, castling, en passant, comparison, cache, isolation from training data, schema 1 upgrade, engine page without external references.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `src/__tests__/gameDomain.test.ts`       | 41    | Game rules and endings, clocks, draw offers, strength mapping, gameplay rating, move classes, accuracy, review tree, PGN, openings, statistics and filters.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/__tests__/walkthrough.test.ts`      | 15    | Game review: the move under review before and after, exploring and returning to the exact position, refutations that repeat game moves, explored lines, mistake navigation for both players.                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/__tests__/evalPerspective.test.ts`  | 11    | Evaluations: explanations against the board in both perspectives, labels, no side selected, words for a position, move quality against position, one convention for live, stored and cached results, late results.                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `src/__tests__/gameController.test.ts`   | 11    | One running game with a scripted opponent: turns, late answers, takebacks, pause and resume, time, draws, failed saves.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `test/integration/games.test.ts`         | 17    | Real SQLite and the shipped engine: upgrade from schema 2, rating stored once, backup with games, PGN, bounded analysis, strength switching, cancellation, a game against the bot, interrupted and resumed full analysis.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `pipeline/tests/test_core.py`            | 9     | CSV parsing with and without header, validation, filters, deterministic seeded keys, bottom-k, water-filling allocation, deterministic selection, end-to-end database build.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Latest results

### Gameplay feature, 2026-12-19

`npm run check`: TypeScript, ESLint and Prettier clean, **Jest 12 suites, 198 tests passed** in 32 s. Before the feature it was 9 suites and 128 tests; all of those still pass. The pipeline did not change and its tests were not rerun.

#### Size

| Measured                             | Before (main) | After         | Difference |
| ------------------------------------ | ------------- | ------------- | ---------- |
| iOS device archive, uncompressed app | 57,592 KB     | 58,292 KB     | +700 KB    |
| Android APK, signed, all four ABIs   | 115,207,963 B | 115,880,679 B | +672,716 B |
| JavaScript bundle (part of both)     | 4,370,386 B   | 5,085,369 B   | +714,983 B |

The iOS "after" archive is unsigned and the "before" one is signed, which accounts for a few tens of KB.

#### Engine performance (iPhone 17 Pro simulator, Release build)

| Measurement                                     | Result                         |
| ----------------------------------------------- | ------------------------------ |
| Full analysis of a 17-move game (34 positions)  | 21.7 s from opening the review |
| Full analysis of a 4-move game (9 positions)    | about 11 s                     |
| Scan depth at 300 ms per position, 17-move game | 15 at least, median 20         |
| Detailed comparisons needed in the 17-move game | 4 of 33 moves                  |

One run each. Not measured on a physical phone: expect similar depth on a recent iPhone (see the analysis measurements below) and less on older or Android devices.

#### Opponent strength

`scripts/calibrate_bot.mjs`, 120 games per pairing, with the shipped engine. These are differences between this app's own levels, not ratings against people.

| Pairing with the engine at 1320 | Measured | Label says |
| ------------------------------- | -------- | ---------- |
| 600                             | −512     | −720       |
| 800                             | −470     | −520       |
| 1000                            | −274     | −320       |
| 1200                            | −101     | −120       |
| 1320, approximated              | +3       | 0          |

| Neighbours     | Measured | Label says |
| -------------- | -------- | ---------- |
| 800 over 600   | 158      | 200        |
| 1000 over 800  | 223      | 200        |
| 1200 over 1000 | 137      | 200        |
| 1320 over 1200 | 86       | 120        |
| 1500 over 1320 | 199      | 180        |
| 1700 over 1500 | 211      | 200        |

With 120 games a difference has an uncertainty of roughly 60 to 100 points, more for lopsided pairings. Levels above 1700 were not measured.

#### On the iOS simulator (Release build)

Verified by hand on a copy of a real progress database:

- Upgrade to schema 3: 124 attempts and the puzzle rating unchanged.
- Setup: modes, presets, color, time, match-up label, win, draw and loss preview; last settings remembered.
- Rated game as White and as Black, by tap and drag; computer replies; captured pieces; app killed and resumed mid-game; resignation; rematch.
- Takeback in a rated game: the confirmation, both answers, one pair of moves removed, permanently unrated, rating unchanged at the end.
- Promotion picker and win by checkmate in a rated game (position placed in the simulator's database): +20, stored once.
- Assisted game with 5 + 3: clock with increment, evaluation bar, two-step hint, takeback, exploring and returning. 20 s in the background cost no clock time.
- Review: progress, graph and jumping by tapping it, accuracy, critical moments, mistakes with explanation and Retry, variations, return to the game, "Compare with the game move", engine lines.
- PGN import by typing, PGN export to the share sheet; history and the result filter; gameplay statistics; clearing analysis (games, ratings and attempts stayed) and analysing again; dark mode on Progress and the history filter.
- Puzzles after the change: adaptive puzzle, hints, a drag move, solution, rating change; the gameplay rating did not move.
- No network: neither the app nor its engine process had an open connection while playing and analysing, and the source contains no network calls.

Found and fixed here: a drag begun during the computer's turn could play a wrong move when the reply landed (also affected the puzzle board; the exact case was repeated and is now ignored); typed PGN was rejected because iOS writes curly quotes; unreadable PGN showed parser jargon; exported files were renamed to `.pgn.txt`; the rating caption ran off the statistics card.

#### Android

The signed release APK builds and its signature verifies. **It was not installed or run**: no Android phone was connected and no emulator image is installed. The shared logic is covered by the tests above; screens, the engine in Android's WebView, the share sheet and the file picker are unverified there.

#### Not tested

A physical iPhone with this feature, airplane mode, drawing by offer or claim and losing on time in the running app (covered by unit tests), deleting a game, choosing a PGN file, importing several games at once, the failed-save and engine-error notices, VoiceOver, large text sizes, sound and haptics.

### Analysis feature, 2026-12-18

TypeScript, ESLint and Prettier clean, **Jest 9 suites, 128 tests passed**.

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

## Game review walkthrough (2026-12-22)

`npm run check` steps: TypeScript, ESLint and Prettier clean, **14 suites, 216 tests passed**.

Checked by hand in Expo Go on the iPhone 17 Pro simulator (iOS 26.5, dark mode) with two short imported games, the user playing Black: starting position, next mistake (own and opponent's), board before and after a mistake, both actions, own move inside a variation, Return to Game from an "after" position, game-only move list with explored lines, details, Retry with the best move, and puzzle analysis. A test first reproduced the +0.62 and -0.62 mismatch.

The "Only stop at my mistakes" switch was checked too. A signed Release build of this branch was installed on the physical iPhone 17 over the existing app. The phone was locked, so launching it and using the review there are still open.

Not checked by hand: a game played in the app, an unfinished assisted game, light mode, small screens, VoiceOver, Android.

## Evaluation perspective (2026-12-22)

TypeScript, ESLint and Prettier clean, **14 suites, 222 tests passed**.

Checked by hand in Expo Go on the iPhone 17 Pro simulator with an imported game: reviewed as Black and with no side (board, bar, graph, mistake card, engine lines in a variation, a best move in a lost position), the setting in both positions, and a puzzle played as Black in both. White's side was checked in light mode, the player's side in dark mode.

Not checked by hand: the bar during a game against the computer, comparing a wrong puzzle move, Retry with the new wording, small screens.

## Only stop at my mistakes (2026-12-22)

Reported by the owner after using the review on the iPhone 17: with the switch on, Forward still went move by move. It had only filtered Previous and Next. Forward and Back now follow it. **14 suites, 224 tests passed**; walked through forward to the end and one step back on the simulator, and with the switch off.

## Release checks for 1.1.0 (2026-12-22)

By hand in Expo Go: comparing a wrong puzzle move as Black, the evaluation bar in an assisted game as Black, and on an iPhone SE (3rd generation) simulator the review and Retry with a weak move. On the SE the two mistake actions need a short scroll. The owner used the review on a physical iPhone 17 before the release.

Not tested: VoiceOver, and 1.1.0 on Android. The signed APK (1.1.0, versionCode 2, 115,899,235 B) was only checked as a file: signature, same signing key as the earlier APKs, version, and the bundled database and engine. **It was not installed or run.** The owner chose to share it with two family testers that way on 2026-12-22.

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

### iPad layout

On 2026-12-24 the app was checked on the iPad Pro 13-inch (M5) simulator, iOS 26.5. In Expo Go: Train, game, puzzle, analysis and game review in portrait and landscape; the new game card in portrait; Play, Explore, Progress, Settings, game history and the game menu in landscape. Moves by drag and by tap worked on the large board, and turning the device kept the place in a game review. In a Release build: onboarding and Puzzle Rush, turned during a run. Game, review, puzzle and game history were checked again on the iPhone 17 Pro simulator. Not tested: a real iPad, an iPad mini (only its board sizes, in unit tests), two apps side by side, an attached keyboard, Android tablets.

### Not yet verified

- Importing a progress file through the document picker (the import logic is covered by the integration round-trip test, but the picker flow was not exercised)
- Sound and haptics (the simulator does not produce haptics; sound output was not checked)
- VoiceOver navigation
- Using the app on the physical iPhone beyond launch, and any physical Android phone
- End-to-end UI automation: no Maestro or Detox setup yet (neither is installed; adding one is a future step)

## Release checks for 1.2.0 (2026-12-24)

On the release commit: TypeScript, ESLint, Prettier and all 237 tests passed (177 unit, 60 integration). The archive contains version 1.2.0 (7) for iPhone and iPad.

Checked by eye on the iPad Pro 13-inch simulator only. Not tested: a real iPad, smaller iPads, two apps side by side, VoiceOver, and build 7 on an iPhone.

### Physical iPad and Android build (2026-12-25)

- iOS 1.2.0 (7), built from tag `v1.2.0-build7`, installs and starts on a 12.9-inch iPad Pro (2nd generation, iPadOS 17.7.12). Only the install and the running process were checked, not the screens.
- Android 1.2.0 (3) is built and signed, with the privacy policy link and without the foreground service permission. It has not run on a device. Unit (177) and integration (60) tests pass.

## Lost miss and level picker (2026-12-28)

- `npm run check` parts: types, ESLint and Prettier clean; 177 unit and 65 integration tests passed. Five new ones cover the stored miss: app closed after a wrong move, solved after a miss, same result as one write at the end, "Solution" during the flash, and a failed first write.
- iPad Pro 13-inch simulator (iOS 26.5), release JavaScript in the existing native build. Workout, wrong move, app ended one second later: miss, rating change (1200 to 1178), review and workout slot were stored, and the workout went on with the next puzzle. Wrong moves followed by solving: one attempt, one rating change, both wrong moves kept.
- "Set my level": all five levels and Cancel are shown, Cancel changes nothing, a choice changes the rating and keeps the history.
- Not tested: a physical device, and Android. The level picker was the Android bug, so check it there before the next release.

## Four tabs and wording, 1.3.0 (2026-12-28)

- Types, ESLint and Prettier clean; 177 unit and 65 integration tests passed. There are no automated screen tests.
- iPhone 17 Pro Max simulator (iOS 26.5): the four tabs, the Settings button, Themes with the back swipe, a weak theme from Progress opening a session, reset from Settings leading to the welcome screen and back to Train. Finished puzzle, Retry (nothing recorded), Review, Progress and game setup were read with the new texts.
- Not tested: Android, iPad, import from the moved Settings, small phones, VoiceOver, and the new texts in analysis, game review and Puzzle Rush on a screen.
