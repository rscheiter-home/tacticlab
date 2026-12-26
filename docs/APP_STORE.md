# App Store listing

Version 1.0.0 (build 5) was submitted for App Review on 2026-12-19 with the owner's go-ahead, using the gameplay text below. It is set to release automatically on approval, in every country or region except mainland China. Mac and Vision Pro availability is off because neither was tested.

Apple rejected it the same day under Guideline 2.1 (Information Needed, New App Submission). They reported no defect and asked for a screen recording from a physical device plus written answers. On 2026-12-20 the reply, with a recording made on an iPhone 17 running iOS 27.3, was sent and the same build was resubmitted.

| Field              | Value                                                              |
| ------------------ | ------------------------------------------------------------------ |
| Name               | TacticLab                                                          |
| Subtitle           | Offline chess tactics trainer                                      |
| Primary category   | Games > Board                                                      |
| Secondary category | Education                                                          |
| Price              | Free                                                               |
| Support URL        | https://github.com/rscheiter-home/tacticlab/issues                 |
| Marketing URL      | https://github.com/rscheiter-home/tacticlab                        |
| Privacy policy URL | https://github.com/rscheiter-home/tacticlab/blob/master/PRIVACY.md |
| App privacy        | Data not collected                                                 |
| Encryption         | None (`usesNonExemptEncryption` is false)                          |
| Age rating         | 4+ (answer "none" to every question)                               |
| Copyright          | 2026 SIXOUT Apps                                                   |
| Content rights     | Puzzles from the Lichess open database, CC0                        |

**Keywords** (100 characters at most)

`chess,tactics,puzzles,offline,trainer,checkmate,stockfish,analysis,strategy,board,practice,fork,pin`

**Promotional text**

Train chess tactics anywhere, even without a connection. 50,000 puzzles, full engine analysis, no account and no ads.

**Description**

Sharpen your chess tactics anywhere. TacticLab has 50,000 puzzles on your device and adapts to your level as you improve.

- Adaptive training: puzzles matched to your own training rating
- Engine analysis on your device: see why a move was wrong, find the best reply and explore any line
- Mistake review: missed puzzles come back on a spaced schedule until they stick
- Themes: forks, pins, skewers, mating patterns, endgames and more
- A daily workout of 5, 10 or 15 minutes
- Puzzle Rush: three minutes, three lives
- Progress: rating history, accuracy by theme and your weak spots
- Light and dark mode, four board themes

Everything works offline. No account, no ads, no tracking. Your progress stays on your device, and you can export it at any time.

TacticLab is free software under the GPL-3.0. Analysis is powered by Stockfish. Puzzles come from the Lichess open database. The puzzle rating is a training estimate, not a Lichess or FIDE rating. TacticLab is not affiliated with Lichess.

Source code: https://github.com/rscheiter-home/tacticlab

**Notes for App Review**

Apple asks for these answers on every new app. Update the recording and iOS version when they change.

```text
1. Screen recording
Sent with our reply in App Review messages. It was captured on a physical iPhone 17 running iOS 27.3 and begins with launching the app. The app has no accounts, no user-generated content shared with others, and no paid content.

2. Purpose and target audience
TacticLab is a chess trainer for players of all levels, from beginners to experienced club players. Many chess apps need a connection or an account, or show ads. TacticLab offers puzzles matched to the player's level, games against the computer, and analysis that explains mistakes, all on the device and without ads.

3. Setup and main features
No login, setup or sample files are needed. On first launch, choose any starting level and tap "Start training".
- Train: adaptive puzzles, a daily workout and Puzzle Rush. Tap or drag a piece to move.
- Play: a game against the computer, from 600 to 3000. A finished game can be analyzed and reviewed. Games can also be imported as PGN.
- Explore: puzzles by theme.
- Review: missed puzzles and bookmarks.
- Progress: rating history and statistics.
- Settings: appearance, and export, import or reset of progress.

4. External services, tools and platforms
None are needed at run time. The app has no server, analytics, advertising, authentication, payment or cloud AI service. The Stockfish 19 chess engine, 50,000 puzzles from the Lichess open database and a list of opening names are bundled and run or are read on the device. A few optional links, such as the source code and "Lichess" on a puzzle, open in the browser.

5. Regional differences
None. The app has the same features and content in every region where it is offered. The interface is in English.

6. Regulated industry and third-party material
The app is not in a regulated industry. Its third-party material is used under open licenses:
- Stockfish chess engine: GPL-3.0. The license is shown in the app, and the app's full source code is public under GPL-3.0: https://github.com/rscheiter-home/tacticlab
- Lichess puzzles and opening names: CC0 1.0 (public domain). https://database.lichess.org/#puzzles
- Chess piece images by Colin M.L. Burnett: BSD license, credited in the app.
TacticLab is not affiliated with Lichess.

7. In-App Purchase
None. The app is free, and there is nothing to buy.
```

**Screenshots**

Taken on a 6.9-inch iPhone (1320 x 2868) on 2026-12-19 and uploaded scaled to the required 6.3-inch size (1206 x 2622), from the gameplay version: Train, a puzzle, a rated game, game review, Progress. They show the Play tab, so they fit only a build that has it. The files are not in the repository.

## Changes for the version with gameplay

Subtitle: `Offline tactics and games`. Add after "Adaptive training" in the description:

- Play the computer from 600 to 3000, rated or friendly, with or without a clock
- Full game review on your device: graph, accuracy, and your mistakes to solve again
- Import and export games as PGN

Replace the rating sentence with: "The puzzle and gameplay ratings are training estimates, not Chess.com, Lichess or FIDE ratings."

## Version 1.1.0 (build 6)

Submitted, approved and released on 2026-12-22. Source: tag `v1.1.0-build6`. Release is automatic after approval. The game review screenshot was retaken on the iPhone 17 Pro simulator (1206x2622); the other four are unchanged. The review notes got one line on what changed and that the recording shows 1.0.0.

**What's New**

Game review is now one clear walkthrough. Step through your game, jump from mistake to mistake, explore the better move or see why yours failed, then return to exactly where you were.

Evaluations are now shown from your side: plus means you are better, whichever color you play. Prefer the traditional view? Switch to White's side in Settings.

## Version 1.2.0 (build 7)

Adds iPad support. Submitted on 2026-12-24, approved and released automatically on 2026-12-25 at 23:46 PST (2026-12-26 07:46 UTC). Source: tag `v1.2.0-build7`.

The iPad screenshots are for the 13-inch size (2752 x 2064, landscape), taken on the iPad Pro 13-inch simulator on 2026-12-24: a mistake in game review, the review overview, a solved puzzle, a game with assistance, and Play. The iPhone screenshots are unchanged.

**What's New**

TacticLab now runs on iPad. Boards are much larger, and in landscape the analysis, moves and game review sit beside the board instead of under it. Turn your iPad at any time and carry on where you were.

**Added to the notes for App Review**

Version 1.2.0 adds iPad support. The features are the same as on iPhone. On iPad, the panels are beside the board in landscape and under it in portrait. The screen recording shows version 1.0.0 on iPhone.
