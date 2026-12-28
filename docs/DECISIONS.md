# Decisions

Each entry: the decision, why, and what it costs. Newest last.

## D1. Expo (SDK 58) with Expo Router and strict TypeScript

Required by the brief. Expo Router gives file-based navigation with typed routes. TypeScript runs with `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride` and `noFallthroughCasesInSwitch`.

## D2. Develop in Expo Go, defer a native dev build

Generating the iOS project (`expo prebuild` / `expo run:ios`) needs CocoaPods, which is not installed on the development machine, and the brief rules out global installs without approval. Every module the app uses (expo-sqlite, expo-audio, expo-haptics, expo-file-system, expo-sharing, expo-document-picker, Reanimated, SVG) is available in Expo Go, so development and simulator testing run there. A standalone build only needs CocoaPods (or EAS) and no code changes; see the README. Cost: the app has not yet been run as a standalone binary, and Expo Go's developer menu button overlaps the top-right corner in screenshots.

## D3. A custom board instead of a chess board library

The available React Native chess board packages are either unmaintained, tied to older Reanimated versions, or do not support everything required (tap and drag, promotion picker, last-move and check highlights, hint arrows, piece animation across positions, themes). The board is about 500 lines on top of `react-native-svg`, Reanimated and the responder system, and is fully under our control. Cost: we own its bugs; geometry and piece tracking are unit tested.

## D4. chess.js for rules in the app, python-chess only in the pipeline

chess.js (BSD-2) is small, well tested and handles legality, castling, en passant, promotion and mate detection. python-chess is GPL-3.0; it is used only by the offline build script and is never distributed with the app, so the app is not affected by its license.

## D5. Solving does not use an engine: accept the Lichess move or any checkmate

An engine in the solving loop would add delay and battery cost for little gain, because Lichess puzzles are generated so that the solution is the only clearly winning move. The app accepts the expected move or any mate, like Lichess. Cost: rare strong alternatives that are not mate are marked wrong. Documented to users in PRODUCT.md. Analysis mode (D18) now shows when an alternative was as good, but it never changes the result.

## D6. A failed first try counts as a failure even if the player keeps trying

Matches Lichess and keeps the rating honest. The wrong move is shown briefly and taken back so the player can still find the solution for learning value.

## D7. Bundle a 50,000 puzzle SQLite database and commit it

About 17 MB, which is acceptable for an app download and gives instant offline access. The database is committed (rather than built on install) so a fresh clone runs immediately; it is deterministic and rebuildable from the dump with one command, and the dump itself (300 MB) stays out of Git. If the repository grows uncomfortable, Git LFS is the next step.

## D8. Flat rating distribution with theme minimums

Lichess puzzle ratings cluster around 1000 to 1900. Sampling in proportion would starve beginners and strong players, so the pipeline spreads 50,000 puzzles evenly over 100-point bands from 500 to 2500 (about 2,100 to 3,000 per band; the 400 and 2600+ bands keep all the good puzzles that exist) and guarantees at least 400 puzzles for each tracked theme where that many exist.

## D9. Quality filters

At least 200 plays, rating deviation at most 80 and popularity at least 85. This keeps puzzles whose rating is reliable and which players liked, and still leaves 2.5 million eligible puzzles to sample from.

## D10. Progress in a separate database, attached at runtime

The puzzle database can be replaced on update without touching progress, and progress export never includes puzzle data. Attaching both to one connection allows joins (for example "prefer unseen puzzles") without copying data.

## D11. Elo-style rating with experience-based K

Simple, explainable and well understood. Treating hinted solves as half a point rewards finishing without fully rewarding help. Only the first attempt of a puzzle is rated, so reviews and retries cannot farm points. The rating is labelled as an internal estimate everywhere.

## D12. SM-2 variant for mistake review

Proven, simple, and tunable. Puzzles graduate after four consecutive successes at a 21-day interval so the queue does not grow forever. Hinted reviews count as weak successes.

## D13. Puzzle Rush is unrated and does not feed the review queue

Rush is played under time pressure and moves on after one mistake; using it for rating or reviews would add noise and flood the queue. Its personal best is tracked separately.

## D14. A small `Sql` interface so integration tests use real SQLite

Integration tests run the exact repository SQL against `node:sqlite` with the fixture and production databases, without mocking the database and without native modules in Jest.

## D15. Serialize transactions on the shared connection

Found on the simulator: when a Rush run ended, recording the last attempt and the Rush result started two transactions on the same connection at once. All transactions now go through a promise queue. Transactions must not start another transaction from inside (none do).

## D16. Generated sounds and Cburnett pieces

Sounds are synthesized by `scripts/make_sounds.py`, so there is no licensing question. Pieces are the Cburnett set (BSD license), the standard set on Lichess and Wikipedia, embedded as SVG strings.

## D17. Lint with eslint-config-expo, including React Compiler rules

The React Compiler rules found real problems (reading refs during render to decide whether the Rush board was movable). Remaining suppressions are deliberate and commented: the puzzle controller's reset effect (it owns external timers), fetch-on-mount in the session screen, and four tab screens that list `dataVersion` as a dependency only to refetch when progress changes.

## D18. Analysis runs Stockfish 19 (lite, single-threaded WASM) in a hidden WebView

Options considered:

| Option                                                | Result                                                                                                                                                                                                              |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stockfish` npm 19.0.2, lite single-threaded, WebView | **Chosen.** 1.9 MB, full speed WASM in WebKit, works in Expo Go, no native code of ours. Proven on the simulator before anything was built on it.                                                                   |
| Same package, full network                            | 99 MB. Much stronger, but far beyond what puzzle analysis needs.                                                                                                                                                    |
| Multi-threaded WASM                                   | Needs `SharedArrayBuffer` and cross-origin isolation headers, which a page loaded from a local string cannot have.                                                                                                  |
| WASM inside Hermes                                    | Hermes has no WebAssembly support.                                                                                                                                                                                  |
| Native module (Objective-C++ / JNI around Stockfish)  | Fastest and could use several threads, but needs our own native code on two platforms, ends Expo Go development, and links GPL code directly into the app binary. The measured WASM speed makes it unnecessary now. |

The engine runs in a Web Worker in WebKit's own process, so a search never blocks the app's JavaScript or UI thread. `EngineTransport` is the only thing that knows about the WebView; a native engine could replace it without touching anything else. Cost: the engine can be stopped by the system (handled by restarting), and its memory is outside the app process.

## D19. Both candidate moves are searched together

The attempt and the solution are compared with one `go searchmoves <attempt> <solution>` search with a line for each. The attempt is therefore always evaluated explicitly, and both scores come from the same depth and the same time, which two separate searches cannot guarantee. If the unrestricted search prefers a third move, the comparison is repeated with that move included.

Differences are judged by estimated winning chances (the curve Lichess publishes), not raw centipawns: half a pawn matters in an equal position and not when a rook up. Under 5 points is "as good as the solution".

## D20. Explanations are rules over verified lines, not generated text

Every sentence comes from an engine score, a captured piece or a chess.js fact, and quotes the line it rests on. Material is counted only up to a quiet point of the line, so a capture whose recapture is not shown is never reported as a win. If no rule applies, the app shows the continuation and nothing more. `Explainer` in `src/domain/analysis/explain.ts` is the extension point for an optional tutor; none is included and nothing calls a network service.

## D21. One engine job at a time, with a barrier

UCI output does not say which position it belongs to. `EngineService` therefore never starts a search until the previous one has sent `bestmove` and then answered `isready`. Late output cannot be attributed to a newer position. The UI adds a second check: results are keyed by position and shown only for the position on the board.

## D22. Wrong moves are stored with the attempt; engine results are a disposable cache

Wrong moves are the player's data: they are in `attempts`, exported and imported. Engine results are derived data: they live in a bounded table (2,000 rows, least recently used dropped) that is not exported and is cleared by "Reset progress".

## D23. One new tab, and Progress split in two

Play is the only new top-level entry. History, setup, review and import are pushed from it. Gameplay statistics live in the existing Progress tab behind a Puzzles / Gameplay switch, with Puzzles first, so the puzzle screens keep their place and content.

## D24. The puzzle analysis system is reused, not copied

Games use the same `Board`, engine page, `EngineService`, `Analyzer`, comparison, explanations and move tree as puzzle analysis. New code is limited to what puzzles do not have: clocks, game rules beyond a single position, the opponent, and the full-game pass. `EngineSlot` mounts one engine, and only while a game screen has focus, so there are never two.

## D25. Opponent strength: Stockfish's limit from 1320, an approximation below

Stockfish's `UCI_Elo` starts at 1320. From there up to 3000 the app uses `UCI_LimitStrength` with `UCI_Elo`. Below 1320 it scores the moves with a depth 1 search at full strength and picks one at random, strongly preferring better scores (softmax; the temperature falls as the strength rises). Alternatives rejected: random legal moves (absurd blunders, nothing to learn from), and depth limits alone (depth 1 is already stronger than 600 and there is nothing below it).

The temperatures were set by engine matches (`scripts/calibrate_bot.mjs`, results in TESTING.md). The order of the levels and roughly even steps were confirmed. The gap to the engine's own 1320 is smaller than the label at the bottom: 600 behaves more like 800. The labels are this app's scale, and the UI never equates them with Lichess, Chess.com or FIDE.

Review, hints and draw decisions always run at full strength. The service sets the strength options with each search, so a limited search can never leak into analysis.

## D26. Gameplay rating: plain Elo, whole numbers, stored exactly once

K is 40 for the first ten rated games (shown as provisional) and 20 afterwards; the floor is 100. It is simple enough to show the exact win, draw and loss change before a game. Glicko-2 was considered: its rating deviation would be better founded, but against opponents whose strengths are themselves estimates the extra precision would not be real.

It shares nothing with the puzzle rating: separate code, keys and tables. `game_ratings` has a unique `game_id` and is written in the same transaction that finishes the game, so closing the app at any moment cannot rate a game twice or lose the change.

## D27. A rated game stays rated only without help

Taking a move back, a hint, the evaluation bar or exploring the position asks first and then makes the game unrated for good. The flag can only go from rated to unrated, and the original mode is kept so the history can say "unrated". Only one rated game can be unfinished, enforced by a unique index.

Leaving is always allowed: the clock stops, also in the background. This is a training tool against a computer, so a pause harms nobody, and losing on time because of a phone call would be worse than the small loophole.

## D28. Draws: what is automatic, what is claimed, what is offered

Automatic: stalemate, insufficient material, fivefold repetition, 75 moves. Claimable by the player: threefold repetition, 50 moves. The computer never claims.

Draw offers follow a fixed policy: possible on your turn from move 21 (40 half-moves), and again after 10 more half-moves. The computer accepts exactly when a depth 12 full-strength search says it is at most 0.20 pawns better. The same position always gets the same answer; there is no randomness and no mood. The app shows when an offer is possible.

When time runs out, the game is drawn if the other side could not mate by any sequence of legal moves, judged by material as Lichess does (`canWinOnTime` in `rules.ts`).

## D29. Full-game analysis in two passes

Every position gets the same 300 ms search. Moves that seem to lose at least 4 points of winning chances are then searched again for 1 second together with the best move, at equal depth. Only the second pass is used for mistakes and explanations. This puts the time where it matters: a 17-move game takes about 22 s instead of the 66 s that two seconds per position would need. Results are saved as they arrive, so leaving or closing the app never restarts the work.

Labels use loss of estimated winning chances: inaccuracy from 5 points, mistake from 10, blunder from 20, plus missed wins and missed mates. Accuracy follows the method Lichess documents. Both are called estimates in the app, and short searches can judge a borderline move differently from one run to the next.

## D30. Stored results are bounded

Moves, results and ratings are the player's data: kept, exported and imported. Engine results are derived: the 300 most recently analysed games keep theirs, they are not exported, and Settings > Clear analysis data deletes them. Older games keep a small summary (accuracy and error counts) for the statistics. Clearing removes the summaries too.

## D31. Opening names by position

A list of move orders would miss transpositions, so names are looked up by a hash of the position. The data comes from the CC0 `lichess-org/chess-openings` set (3,865 named positions), is generated by `scripts/build_openings.mjs` (which checks that hashes are unique), and is parsed on first use.

## D32. Personal puzzles from games: designed, not built

See "Puzzles from your own games" in ARCHITECTURE.md. It needs its own validation (one clearly best move) and must not mix with the rated Lichess puzzles, so it is left for a separate step.

## D33. One review walkthrough, one score per position

The first version had a guided list of mistakes per player next to free navigation, so the line under the board could judge the previous move while the text explained the next one. Now there is one position in the game and one move under review, for both players' mistakes.

Explanations used to quote scores for the player ("+0.62 for you") while the board showed White's (-0.62), which looked like two results for one position when the user had Black. In game review every number is now White's. Puzzle analysis keeps the player's view, which it labels.

## D34. Scores are stored as White's and shown from the player's side

Replaces the display part of D33. White's score everywhere was consistent, but a player with Black had to read a minus as good news. Plus now means the player is better, in puzzles and games alike, and a global setting restores White's side. The evaluation bar stays physical: the light part is White's share, at White's end of the board, so the player's share already grows from their own side.

Colors never follow the setting: green is good for the player. Classes never do either: they are computed from the side that moved.

An imported game has one side, the one it is reviewed from. A separate "review side" next to "the side I played" would have been two nearly identical choices.

## D35. A miss is stored when it happens, not when the puzzle ends

D6 promised that a failed first try counts, but the attempt was written only at the end of the puzzle. Closing the puzzle, or iOS ending the app in the background, erased the miss, and a workout then served the same puzzle for full credit. Now the first wrong move settles outcome, rating, review schedule and workout slot in one transaction (`AttemptRecorder`), and the end of the puzzle only adds solving time, hints and further wrong moves to that row.

Cost: the rating in the header changes at the wrong move instead of at the end. Turned down: storing the miss when the puzzle is closed, which would still lose it when the app is ended from outside. A hint without a wrong move is still forgotten when the puzzle is closed.

## D36. Four tabs, with Themes and Settings on the stack

The tabs are Train, Play, Review and Progress. Themes opens from Train, Settings from a button at the top of every tab, both as pushed screens. Each function has one home, and extra links are only next steps, such as practicing a weak theme from Progress. Replaces the part of D23 about top-level entries; gameplay statistics stay in Progress.

Why: six tabs crowd a phone, and two of them were a duplicate and a rarely used screen. Cost: new store pictures, `/explore` ends, and themes and saved puzzles take longer from some places. Turned down: six tabs with fewer links, five tabs with Themes, three tabs. See [the research](research/2026-12-28-navigation-redesign.md).

After a reset the player is refreshed first and the stack closed second, because the tabs lead to the welcome screen only when they are in front.

## D37. Words in the app

- American spelling: practice, color, analyze.
- **Solved cleanly** is without a wrong move or a hint. "Solved" alone may include hints. A **miss** is a wrong move or a shown solution.
- **Saved puzzles**, matching the Save button. "Bookmark" is only used in code.
- A rating is always called puzzle rating or gameplay rating, or stands next to the word. No "Elo".
- A search that may still change is a **first estimate**, not "preliminary". "Depth" and PGN are explained where they appear.
- Texts say only what the code does. The puzzles were selected by a script, so they are not "hand-picked".

## D38. Both ways to start a game are on the New game card

The card shows the settings it would use, with **Play now** and **Change settings** next to each other. Before, the whole card started a game and a gray button below it, easy to miss, opened the settings. Turned down: always opening the settings, which adds a tap to every game. Until the first rated game has set a level, the card has one button, "Set up your first game". Start stays in view on the settings screen.
