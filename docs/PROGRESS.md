# Progress

Last updated 2026-12-18. Evidence for every "done" item is in [TESTING.md](TESTING.md).

## Milestones

| #   | Milestone                                                                                                                                             | Status                                                                             |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 1   | Project setup, playable puzzle on the iOS Simulator with a fixture dataset                                                                            | Done                                                                               |
| 2   | Data pipeline: stream, validate, filter, deterministic sampling, SQLite with indexes and metadata                                                     | Done. 50,000 puzzles built from the full dump, rebuild verified identical          |
| 3   | Board and solving: tap and drag, highlights, animations, promotion, castling, en passant, hints, reveal, replay, alternative mates, sound and haptics | Done. Sound and haptics are implemented but not verified by ear or hand            |
| 4   | Training modes: adaptive, themes, custom, mistake review (spaced repetition), bookmarks, daily workout, Puzzle Rush                                   | Done. Adaptive, themes, custom, review, workout and Rush verified on the simulator |
| 5   | Progress, settings, export and import, light and dark themes, onboarding                                                                              | Done. Import via the file picker not yet exercised on the simulator                |
| 6   | Release readiness                                                                                                                                     | Partly done, see below                                                             |
| 7   | Offline analysis with Stockfish: comparison, explanations, move tree, history                                                                         | Done on the iOS Simulator, on branch `feature/analysis`. Not tested on Android     |

### Release readiness checklist

| Item                                                    | Status                                                                                                                      |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Typecheck, lint, format, unit and integration tests     | Done, all passing                                                                                                           |
| App icon and splash                                     | Done (generated from the Cburnett knight)                                                                                   |
| Offline operation                                       | By design: no network code at runtime. Not tested in airplane mode on a device                                              |
| Performance                                             | Puzzle selection under 5 ms on the full database (tested). UI felt smooth on the simulator; not profiled                    |
| Dependency and data license review                      | Done, see [LICENSES.md](LICENSES.md)                                                                                        |
| Install instructions for iPhone and Android             | Written in the README; not yet carried out                                                                                  |
| Standalone iOS build                                    | Done: builds 1.0.0 (1) and (2) uploaded to App Store Connect on 2026-12-17; Release build installed on a physical iPhone 17 |
| Physical iPhone testing                                 | Not done                                                                                                                    |
| Android build and testing                               | Not done                                                                                                                    |
| Accessibility audit (VoiceOver, Dynamic Type, contrast) | Labels and roles are in place; no audit yet                                                                                 |
| End-to-end UI automation                                | Not set up                                                                                                                  |
| Project license                                         | Open decision for the product owner                                                                                         |
| Independent code review                                 | Done; five bugs found and fixed (see TESTING.md)                                                                            |

## Known limitations

- **Validation:** only the Lichess move or a checkmate is accepted. Rare strong alternatives are marked wrong; analysis says so but does not change the result.
- **Stockfish license:** GPL-3.0. Sharing a build that contains it needs an owner decision, see [LICENSES.md](LICENSES.md).
- **One-way database upgrade:** once this version has opened the progress database (schema 2), TestFlight build 2 can no longer open it.
- **Older attempts** have no recorded wrong moves, so analysis shows only the solution for them.
- **Explanations** cover material, mates and the engine's line. Purely positional differences get only the score and the line.
- **Board accessibility:** VoiceOver users can navigate everything except making moves on the board.
- **Text size:** layouts use fixed font sizes and have not been tested with large Dynamic Type settings.
- **Dataset extremes:** below 500 and above 2600 there are few quality puzzles (48 at 400 to 499, 417 at 2600 and above), so very weak or very strong players see repeats sooner in adaptive mode.
- **Workouts are per calendar day** and cannot be rebuilt once started that day.
- **Rush difficulty ramp** is fixed (it starts about 600 below the player's rating and climbs 60 points per puzzle, faster after ten); not yet tuned with real players.
- **Expo Go:** development uses Expo Go, whose floating developer button overlaps the top-right corner (the Rush strike counter) in development only.
- **Transaction isolation:** transactions are serialised, but single writes outside a transaction (bookmark toggles, settings saves) share the connection and could be rolled back along with a concurrent attempt transaction that fails. No failing transaction has been observed.
- **Repository size:** the 17 MB puzzle database is committed; future dataset versions will grow the Git history.

## Future enhancements

- Standalone builds via EAS, TestFlight distribution, Android release
- Board accessibility: announce the position and accept moves by square names
- Optional tutor that rephrases the verified explanations (extension point exists)
- Build flag to leave the engine out of shared builds
- Dynamic Type support and a contrast audit
- Maestro end-to-end flows for the main journeys
- Opening-specific training using the Lichess opening tags already in the database
- Per-theme rating estimates, puzzle history browser, longer-term activity calendar
- iCloud backup of the export file (opt-in) and widgets for the daily workout
- Larger optional dataset download for players who exhaust a rating band
