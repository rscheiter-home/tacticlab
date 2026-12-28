# TacticLab

An offline chess trainer for iPhone, iPad and Android: tactics puzzles, games against the computer and game review. Built with Expo and React Native. It ships with 50,000 curated puzzles from the [Lichess open puzzle database](https://database.lichess.org/#puzzles) (CC0) and keeps all progress on the device. No accounts, no network, no analytics.

- Adaptive training that follows an internal puzzle rating
- Theme training (forks, pins, skewers, mates in 1/2/3+, endgames and more), custom sessions, bookmarks
- Play the computer from 600 to 3000: rated, friendly or assisted, with or without a clock, and a separate gameplay rating
- Full game review on the device: graph, mistakes with retry, free exploration, openings, PGN import and export
- Offline analysis with Stockfish: why a move was wrong, what the opponent's best reply was, and free exploration of any line
- Mistake review on a spaced repetition schedule
- Daily workout (5/10/15 minutes) and Puzzle Rush (3 minutes, 3 strikes)
- Progress: rating history, accuracy by theme, streaks, daily activity, weaknesses
- Tap or drag to move, promotion picker, hints, reveal, replay, sound and haptics, light and dark themes, four board themes
- Export and import progress as a JSON file

See [docs/PRODUCT.md](docs/PRODUCT.md) for the full feature description.

## Quick start (iOS Simulator)

Requirements: macOS with Xcode and an iOS Simulator, Node 20+ (tested with Node 24). Python and `uv` are only needed to rebuild the puzzle database.

```bash
npm install
```

```bash
npx expo start --ios
```

This opens the app in **Expo Go** on the simulator (Expo Go is installed on the simulator automatically). Everything the app uses is available in Expo Go, so no native build is needed for development.

## Commands

| Command                           | What it does                                                              |
| --------------------------------- | ------------------------------------------------------------------------- |
| `npm start`                       | Start the Metro dev server                                                |
| `npm run ios`                     | Start and open on the iOS Simulator                                       |
| `npm test`                        | Jest: domain, controller, integration and dataset tests                   |
| `npm run typecheck`               | `tsc --noEmit` (strict)                                                   |
| `npm run lint`                    | ESLint (`eslint-config-expo`, includes React Compiler rules)              |
| `npm run format` / `format:check` | Prettier                                                                  |
| `npm run check`                   | Typecheck, lint, format check and tests                                   |
| `npm run test:pipeline`           | Python pipeline tests (pytest, via `uv`)                                  |
| `npm run build:puzzles`           | Download the Lichess dump (if missing) and rebuild `assets/db/puzzles.db` |

## Installing on a physical iPhone

There are three routes. Routes 1 and 2 are for your own phone; route 3 hands the app to other people, so read the note on releases in [docs/LICENSES.md](docs/LICENSES.md#stockfish-gpl-30) first.

**1. Expo Go (free, quickest, development only).** Install Expo Go from the App Store, make sure its SDK matches this project (Expo SDK 58), put the phone on the same Wi-Fi as the Mac, run `npx expo start` and scan the QR code with the Camera app. The app runs from your Mac's dev server, so the Mac has to be running.

**2. Standalone build with Xcode (free Apple ID, 7-day signing).** This produces a real app with the puzzle database bundled, running fully offline.

1. Install CocoaPods (`brew install cocoapods`; installed on the development Mac on 2026-12-17).
2. Generate the native project and build a Release configuration on the connected phone:

   ```bash
   npx expo run:ios --device --configuration Release
   ```

3. When Xcode asks, choose your personal team under Signing & Capabilities for the `TacticLab` target. With a free Apple ID the install expires after 7 days; with a paid Apple Developer account it lasts a year.
4. On the phone, trust the developer profile in Settings > General > VPN & Device Management, and enable Developer Mode if prompted.

**3. EAS Build and TestFlight (Apple Developer Program, $99/year).** Create an Expo account, run `npx eas-cli build --platform ios --profile production`, then `npx eas-cli submit --platform ios` to upload to TestFlight. This needs an `eas.json`, which is not committed yet because it depends on account choices.

## Building for Android

The code has no iOS-only APIs and the Android package id is set (`io.tacticlab.app`), and signed APKs have been built. 1.0.0 was tested on an emulator; 1.1.0 has not been run on Android yet.

- Expo Go on Android: install Expo Go from Google Play and scan the QR code from `npx expo start`.
- Local build: install Android Studio (SDK, an emulator image) and JDK 17, then run `npx expo run:android` (add `--variant release` for a release APK).
- Cloud build: `npx eas-cli build --platform android --profile preview` produces an installable APK.

## Rebuilding the puzzle database

The full Lichess dump (about 300 MB compressed, 6.2 million puzzles) stays out of Git in `data/raw/`. The pipeline is deterministic: the same dump and seed always produce the same database.

```bash
npm run build:puzzles
```

That downloads `lichess_db_puzzle.csv.zst` if needed, streams and validates every row, filters, samples 50,000 puzzles with a flat rating distribution and minimum theme coverage, and writes `assets/db/puzzles.db`, a JSON report next to it, and `src/data/datasetInfo.ts` (version and checksum the app uses). See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#puzzle-pipeline) for options and details. A new dataset version is copied into place on the next app launch; progress is kept.

## Project layout

```
src/app/          Expo Router screens (tabs: Train, Play, Review, Progress; themes, settings, session, rush, custom, onboarding)
src/domain/       Pure TypeScript: puzzle parsing, solving state machine, rating, spaced repetition, themes, stats, training rules
src/data/         SQLite access: migrations, puzzle and progress repositories, expo-sqlite wrapper
src/services/     Trainer: the application service the screens talk to
src/engine/       Stockfish: UCI protocol, engine service, analyzer (no React)
src/ui/           Board, puzzle controller hook, components, charts, theme, sound and haptics
vendor/stockfish/ Unmodified Stockfish build (GPL-3.0) and where its source is
pipeline/         Python dataset pipeline and its tests
assets/db/        Bundled puzzle database and build report
test/             Integration tests (node:sqlite), fixture database
docs/             Product, architecture, decisions, progress, testing, licenses
```

## Documentation

- [docs/PRODUCT.md](docs/PRODUCT.md): what the app does and how each mode behaves
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): structure, data model, pipeline, export format
- [docs/DECISIONS.md](docs/DECISIONS.md): design decisions and trade-offs
- [docs/TESTING.md](docs/TESTING.md): how to test, and actual results
- [docs/PROGRESS.md](docs/PROGRESS.md): milestone status, known limitations, next steps
- [docs/LICENSES.md](docs/LICENSES.md): data, asset and dependency licenses

## License

Copyright (C) 2026 the TacticLab authors. TacticLab is free software under the [GNU General Public License, version 3](LICENSE), and comes with no warranty. It bundles Stockfish, which is also GPL-3.0. Privacy: [PRIVACY.md](PRIVACY.md). Third-party licenses are listed in [docs/LICENSES.md](docs/LICENSES.md). TacticLab is not affiliated with Lichess.

## Uploading a TestFlight build

1. Bump `expo.ios.buildNumber` in `app.json`, then run `npx expo prebuild --platform ios --no-install` and `cd ios && pod install` (always rerun pod install after prebuild; prebuild can drop the workspace). Prebuild also rewrites the `ios`/`android` scripts in package.json; revert that with `git checkout package.json`.
2. Archive: `xcodebuild -workspace ios/TacticLab.xcworkspace -scheme TacticLab -configuration Release -destination generic/platform=iOS -archivePath build/TacticLab.xcarchive archive -allowProvisioningUpdates`.
3. Upload with an ExportOptions.plist (`method` app-store-connect, `destination` upload): `env PATH=/usr/bin:/bin:/usr/sbin:/sbin xcodebuild -exportArchive -archivePath build/TacticLab.xcarchive -exportOptionsPlist ExportOptions.plist -exportPath build/export -allowProvisioningUpdates`. The PATH override avoids Homebrew rsync, which breaks the export.

## Building an Android APK for sideloading

1. Android Studio must be installed (its bundled Java and SDK are used). Set `JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"` and `ANDROID_HOME=~/Library/Android/sdk`.
2. Bump `expo.android.versionCode` in `app.json`, then `npx expo prebuild --platform android --no-install` and `git checkout package.json`.
3. In `android/`, run `./gradlew assembleRelease` with the `-Pandroid.injected.signing.*` properties (store.file, store.password, key.alias, key.password) read from `credentials/android-signing.properties`.
4. The APK is at `android/app/build/outputs/apk/release/app-release.apk`.

The release key lives in `credentials/` (git-ignored). Back it up: Android only installs updates signed with the same key.

## Google Play internal test

TacticLab 1.1.0 (versionCode 2) went live on the internal test track on 2026-12-24, under the SIXOUT Apps account. Only invited Google accounts (list `TacticLabAndroidTesters` in Play Console, up to 100) can join through the test link. It is not a public release: that needs the store listing, content forms, and a closed test with at least 12 testers for 14 days.

- Play signs with the same key as the sideloaded APKs, so a Play install should update a sideloaded copy (not tried on a device yet).
- Google's automatic protection (installer check) is off, because the app is also shared as an APK.
- Until Google reviews the app, testers may see the name `io.tacticlab.app (unreviewed)`.

To update: bump `expo.android.versionCode`, prebuild, run `./gradlew app:bundleRelease` with the same signing properties as the APK, then create a release under Test and release > Internal testing and upload `android/app/build/outputs/bundle/release/app-release.aab`.
