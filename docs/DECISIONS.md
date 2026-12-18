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

## D5. No engine: accept the Lichess move or any checkmate

Shipping Stockfish would add size, a native or WASM dependency and battery cost for little gain, because Lichess puzzles are generated so that the solution is the only clearly winning move. The app accepts the expected move or any mate, like Lichess. Cost: rare strong alternatives that are not mate are marked wrong. Documented to users in PRODUCT.md.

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
