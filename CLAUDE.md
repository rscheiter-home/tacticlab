# TacticLab: notes for Claude and other coding agents

Read [AGENTS.md](AGENTS.md) for general Expo guidance (Expo changes every SDK; check the versioned docs before touching an Expo API). This file covers this project.

## What this is

An offline chess tactics trainer: Expo SDK 58, React Native 0.88, Expo Router, strict TypeScript, expo-sqlite, chess.js. 50,000 Lichess puzzles are bundled in `assets/db/puzzles.db`. Start with [README.md](README.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Ground rules

- No network, accounts, analytics or telemetry. Do not add any.
- The puzzle rating is an internal estimate. Never present it as a Lichess or FIDE rating.
- Keep `src/domain` free of React Native imports. Business rules go there or in `src/services/trainer.ts`, with tests.
- Repositories use the `Sql` interface only, so integration tests can run them on `node:sqlite`.
- Never start a transaction from inside another transaction: transactions share one connection and are queued.
- Progress schema changes need a new entry in `src/data/migrations.ts` (append only) and an update to the export format docs if tables change.
- Do not edit `src/data/datasetInfo.ts` or `src/ui/board/pieceSvgs.ts` by hand; they are generated.
- The raw Lichess dump lives in `data/raw/` and must never be committed.
- Development runs in Expo Go. Do not add libraries with native code that Expo Go lacks without discussing it: that forces a dev build, which needs CocoaPods or EAS.
- Analysis mode must never write training data. Only `AnalysisCacheRepo` is written from it.
- All engine output goes through `EngineService` (one job at a time, `isready` barrier) and all engine moves through `playLine` (chess.js). Do not show raw engine moves or scores.
- Never edit `assets/engine/engine.html` or `vendor/stockfish/*` by hand. After replacing the vendored engine run `node scripts/build_engine_html.mjs`, and update `SOURCE.md` and `ENGINE_ID`.
- The app is GPL-3.0 and its source is public. Before a build is shared, push and tag its exact source (docs/LICENSES.md). Never commit secrets, signing files or personal data.
- No em dashes in docs or UI text.

## Before calling a change done

```bash
npm run check
```

That runs `tsc`, ESLint, Prettier and Jest. For pipeline changes also run `npm run test:pipeline`. For UI changes, run the app on the iOS Simulator (`npx expo start --ios`) and check the screen you changed. Record real results in `docs/TESTING.md` and status in `docs/PROGRESS.md`; never claim something was tested if it was not.

## Useful facts

- Puzzle FENs are the position before the opponent's setup move (`moves[0]`). `preparePuzzle` applies it; the player solves from the resulting position.
- `Trainer` takes `now` and `random` for deterministic tests. The integration helper `testDb()` gives an in-memory progress DB with the 400-puzzle fixture attached as `pz`.
- `test/helpers/nodeEngine.ts` runs the shipped Stockfish build in Node, so engine behaviour can be tested without a phone.
- Fast Refresh while the analysis screen is open can leave native state behind; restart the app when something looks stuck.
- Board rendering: `src/ui/board/Board.tsx`; puzzle timing and feedback: `src/ui/usePuzzleController.ts`.
- Rebuild puzzles: `npm run build:puzzles`. Regenerate icons: `python3 scripts/make_icons.py`. Regenerate sounds: `python3 scripts/make_sounds.py`.
- Commit messages end with a `Co-Authored-By` line when written by an agent. Do not push without the owner's permission.
