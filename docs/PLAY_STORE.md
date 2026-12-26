# Google Play listing

Prepared on 2026-12-25 for a closed test. On the same day version 1.2.0 (3) was uploaded and all 14 changes were submitted for review. Google published them the same day, and the closed test (Alpha) is active. Testers on the email list join at https://play.google.com/apps/testing/io.tacticlab.app. The aim is a Google review, because Google refuses to install the unreviewed internal test for testers under 18. Google does not document that a review lifts this limit.

## Build

Android 1.2.0, version code 3. The internal test has 1.1.0, version code 2.

The version code 2 bundle asks for `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, which `expo-audio` adds by default. TacticLab plays only short move sounds while it is open, so `enableBackgroundPlayback` is now off. `SYSTEM_ALERT_WINDOW` is blocked too.

Google requires a link to the privacy policy inside the app: Settings, About, "Privacy policy".

## App content

| Section            | Answer                                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Privacy policy     | https://github.com/rscheiter-home/tacticlab/blob/master/PRIVACY.md                                                             |
| Ads                | No ads                                                                                                                         |
| Sign-in details    | Everything is available without signing in                                                                                     |
| Content rating     | Category: game. "No" to violence, fear, sexuality, language, drugs, gambling, user interaction, location sharing and purchases |
| Target audience    | 13 to 15, 16 to 17, 18 and over                                                                                                |
| Data safety        | No data collected, no data shared                                                                                              |
| Advertising ID     | Not used                                                                                                                       |
| Government app     | No                                                                                                                             |
| Financial features | None                                                                                                                           |
| Health features    | None                                                                                                                           |
| Foreground service | Should no longer apply once version code 3 replaces version code 2                                                             |

The questions behind the content rating, target audience and later data safety pages are not visible until earlier steps are saved. Check each one against this table when it appears.

The ratings from the questionnaire are the lowest in every region, such as USK all ages, PEGI 3 and ESRB Everyone.

Including ages under 13 would bring the app under Google's Families policy.

## Store settings

| Field              | Value                                       |
| ------------------ | ------------------------------------------- |
| Type and category  | Game, Board                                 |
| Contact email      | The owner's Gmail address; shown publicly   |
| Phone              | Leave empty                                 |
| Website            | https://github.com/rscheiter-home/tacticlab |
| External marketing | Off                                         |

## Main store listing

**App name** (30 at most): TacticLab

**Short description** (80 at most)

Offline chess tactics, games and engine analysis. No account, no ads.

**Full description** (4,000 at most)

Sharpen your chess anywhere. TacticLab has 50,000 puzzles on your device and adapts to your level as you improve.

- Adaptive training: puzzles matched to your own training rating
- Play the computer from 600 to 3000, rated or friendly, with or without a clock
- Full game review on your device: graph, accuracy, and your mistakes to solve again
- Engine analysis: see why a move was wrong, find the best reply and explore any line
- Mistake review: missed puzzles come back on a spaced schedule until they stick
- Themes: forks, pins, skewers, mating patterns, endgames and more
- A daily workout of 5, 10 or 15 minutes
- Puzzle Rush: three minutes, three lives
- Progress: rating history, accuracy by theme and your weak spots
- Import and export games as PGN
- Light and dark mode, four board themes

Everything works offline. No account, no ads, no tracking. Your progress stays on your device, and you can export it at any time.

TacticLab is free software under the GPL-3.0. Analysis is powered by Stockfish. Puzzles come from the Lichess open database. The puzzle and gameplay ratings are training estimates, not Chess.com, Lichess or FIDE ratings. TacticLab is not affiliated with Chess.com or Lichess.

Source code: https://github.com/rscheiter-home/tacticlab

**Graphics** (in `docs/play-store/`): icon 512 x 512, feature graphic 1024 x 500, five phone screenshots 1440 x 2560.

The screenshots come from the iPhone version, with the status bar cropped off, on a green 9:16 background with a caption, because Google accepts only 16:9 or 9:16. Google also asks whether graphics were created or edited with AI. They were, and the owner chose not to label them.

## Closed test

- Track: Alpha, `4698945738610299095`
- Countries: Germany and the United States
- Testers: the list `TacticLabAndroidTesters`
- Release notes: "Larger boards and side-by-side panels on wide screens such as tablets. New privacy policy link in Settings. Fewer permissions."
- Production access needs at least 12 testers opted in for 14 days in a row.
- Google opts games in to Google Play Games on PC by default. This can be turned off in Advanced settings.
