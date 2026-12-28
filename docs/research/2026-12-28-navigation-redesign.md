# Navigation redesign

**Update, same day:** both bugs described below are fixed in `f7910a1`. A miss is now stored at the wrong move, which also covers the app being ended from outside, so tweak 1 and the "leave" fix in the review are superseded by [D35](../DECISIONS.md). "Set my level" uses a sheet.

**Status: Decided, see [D36](../DECISIONS.md).** Slices 1 to 3 are built. Slice 4 (first launch), slice 5 (wide tablets) and tweaks 3 and 4 are open. Line numbers refer to commit `71f06c9`.

## Question

Some menu items feel redundant or cross-linked. Which ones really are, and how should tabs, menus and entry points be arranged around the [user journeys](../JOURNEYS.md)? Solving, playing and analysis feel good and stay as they are; small optional tweaks for them are listed separately.

## Short answer

Go from six tabs to four: **Train, Play, Review, Progress**. Explore becomes a Themes screen opened from Train, and Settings moves behind a gear at the top of every tab. Give bookmarks, game history and gameplay statistics one home each. Make the weak themes in Progress tappable, which closes the largest gap found: today the app names a weakness and offers no way to practise it from there.

Confidence: high on what links where, which was read from the code. Moderate on four tabs being better, because there is no usage data and nobody has tried it. The first slice is useful with any of the options.

## Evidence

### Inventory

Paths are under `src/`. "Tabs" means `app/(tabs)/`. **Harmful** means two homes for one thing, or one label that leads to different places. **Shortcut** means a next step that fits where it appears.

| Destination or action                                                    | Linked from today                                                                                              | Verdict                                             | Reason                                                                                                                                                                            |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Adaptive training                                                        | Tabs `index.tsx:82`                                                                                            | Keep, reword                                        | One link. But its button says "Play ▶" (`index.tsx:97`), the name of another tab and of the button that starts a game (`play.tsx:158`). Use "Start ▶"                             |
| Daily workout                                                            | Tabs `index.tsx:53`                                                                                            | Keep                                                | One home                                                                                                                                                                          |
| Review session (due mistakes)                                            | Tabs `index.tsx:155`, `review.tsx:166`                                                                         | Keep both                                           | **Shortcut.** Same name, same session. The card on Train appears only when something is due                                                                                       |
| Themes list                                                              | Explore tab (`_layout.tsx:36`), Train tile "Themes" `index.tsx:187`                                            | Merge                                               | **Harmful.** Two names for one place, and the tile switches tabs                                                                                                                  |
| Theme session                                                            | Tabs `explore.tsx:44`                                                                                          | Keep, add an entry                                  | The list of weak themes in Progress is not tappable (`progress.tsx:244`)                                                                                                          |
| Custom session                                                           | Tabs `index.tsx:194`, `explore.tsx:54`                                                                         | Merge into Train                                    | **Harmful.** Two permanent entries, one of them a tap away from the other                                                                                                         |
| Puzzle Rush                                                              | Tabs `index.tsx:180`                                                                                           | Keep                                                | One home. Progress shows the best score without a link, which is fine                                                                                                             |
| Bookmarks                                                                | Train tile `index.tsx:201`, Review segment `review.tsx:112`, "Practise bookmarks" `review.tsx:199`             | Merge into Review                                   | **Harmful.** The same label starts a session on Train and shows a list in Review. Without bookmarks, the tile opens a screen that says "No more bookmarks" (`app/session.tsx:50`) |
| Mistakes list and counts                                                 | Tabs `review.tsx:111`                                                                                          | Keep                                                | One home                                                                                                                                                                          |
| Puzzle history                                                           | Tabs `review.tsx:113`                                                                                          | Keep                                                | One home. "History" is puzzles and "Game history" is games, so the page subtitle should say so                                                                                    |
| One puzzle, to solve                                                     | Tabs `review.tsx:81`                                                                                           | Keep                                                | From the mistakes and bookmarks lists                                                                                                                                             |
| Puzzle analysis                                                          | Tabs `review.tsx:83`, `app/session.tsx:191`                                                                    | Keep both                                           | **Shortcut** from the puzzle, and the way back to it later                                                                                                                        |
| Puzzle rating and streak                                                 | Tabs `index.tsx:69`, `index.tsx:76`, `progress.tsx:145`, `progress.tsx:165`, `app/session.tsx:253`             | Keep                                                | Numbers in context, not links                                                                                                                                                     |
| Puzzle statistics                                                        | Tabs `progress.tsx:71`                                                                                         | Keep                                                | One home                                                                                                                                                                          |
| Gameplay rating                                                          | Tabs `play.tsx:79`, `ui/game/GameplayStats.tsx:71`                                                             | Keep                                                | Number in context                                                                                                                                                                 |
| Gameplay statistics                                                      | Progress segment `progress.tsx:64`, Play row `play.tsx:191`                                                    | Remove the row                                      | **Harmful.** It jumps to another tab, and Android's back button then goes to Train, not Play (see below)                                                                          |
| Play tab from empty statistics                                           | `ui/game/GameplayStats.tsx:53`                                                                                 | Keep                                                | **Shortcut** out of an empty screen                                                                                                                                               |
| New game, last settings                                                  | Tabs `play.tsx:128`                                                                                            | Keep                                                | One home                                                                                                                                                                          |
| Game setup                                                               | Tabs `play.tsx:55` (until a starting level is set), `play.tsx:164`, `app/game.tsx:540`                         | Keep                                                | **Shortcuts.** But "New game" starts at once on Play and opens the setup after a game. See tweak 5                                                                                |
| Resume or delete an unfinished game                                      | Tabs `play.tsx:115`, `play.tsx:119`                                                                            | Keep                                                | One home                                                                                                                                                                          |
| Rematch                                                                  | `app/game.tsx:539`                                                                                             | Keep                                                | Next step after a game                                                                                                                                                            |
| Game review                                                              | Tabs `play.tsx:178`, `app/games.tsx:110`, `app/game.tsx:538`, `app/import-game.tsx:52`                         | Keep all                                            | **Shortcuts.** Each opens the game the player is looking at                                                                                                                       |
| Explore a position in a game                                             | `app/game.tsx:256`, `app/game.tsx:507`                                                                         | Keep                                                | In-game flow. Its title "Explore" (`app/game-review.tsx:437`) no longer matches a tab once that tab is gone                                                                       |
| Game history                                                             | Tabs `play.tsx:187`, `ui/game/GameplayStats.tsx:163`, `app/import-game.tsx:53` (after importing several games) | Keep on Play and after import, remove from Progress | **Harmful** as a set: Play leads to statistics, statistics to history, and Play to history as well                                                                                |
| Import a game                                                            | Tabs `play.tsx:198`                                                                                            | Keep                                                | One home                                                                                                                                                                          |
| Export PGN, delete a game                                                | `app/game-review.tsx:812`, `app/game-review.tsx:821`                                                           | Keep                                                | One home                                                                                                                                                                          |
| Settings                                                                 | Settings tab (`_layout.tsx:59`)                                                                                | Move to the gear                                    | Rarely used, but holds a permanent tab                                                                                                                                            |
| Set my level                                                             | Tabs `settings.tsx:273`, first launch `app/onboarding.tsx:35`                                                  | Keep, fix                                           | Different moments, not a duplicate. On Android the list is cut short (see below)                                                                                                  |
| Starting level for games                                                 | `app/game-setup.tsx:105`                                                                                       | Keep                                                | Asked once. The two ratings must stay separate                                                                                                                                    |
| Export and import progress                                               | Tabs `settings.tsx:282`, `settings.tsx:289`                                                                    | Keep, add an entry                                  | Restoring is not offered on first launch, when it is needed most                                                                                                                  |
| Clear analysis data, reset progress                                      | Tabs `settings.tsx:296`, `settings.tsx:303`                                                                    | Keep                                                | One home                                                                                                                                                                          |
| Appearance, board, evaluations, difficulty, auto-advance, sound, haptics | Tabs `settings.tsx:143` to `settings.tsx:270`                                                                  | Keep                                                | Move with Settings                                                                                                                                                                |
| Version, dataset, sources, privacy, credits                              | Tabs `settings.tsx:313` to `settings.tsx:352`                                                                  | Keep                                                | Move with Settings. The privacy policy and license must stay easy to find                                                                                                         |
| Engine license                                                           | Tabs `settings.tsx:345`                                                                                        | Keep                                                | One home                                                                                                                                                                          |
| Puzzle on Lichess                                                        | `app/session.tsx:463`                                                                                          | Keep                                                | One home, opens the browser                                                                                                                                                       |
| Welcome screen                                                           | `app/(tabs)/_layout.tsx:8`                                                                                     | Keep, shorten                                       | "Start training" (`app/onboarding.tsx:67`) opens Train, where another "Start training" waits (`index.tsx:91`)                                                                     |

### Other findings

- **Six tabs are more than both platforms advise.** Android recommends a navigation bar for [three to five destinations of equal importance](https://developer.android.com/develop/ui/compose/components/navigation-bar) (read 2026-12-28). Apple's [guidance on tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars.md) also gives three to five for iOS (seen in a search summary on 2026-12-28, page not opened). Neither is a hard limit.
- **Back after a jump between tabs.** The tab bar sets no back behavior (`app/(tabs)/_layout.tsx:10`), and the installed Expo Router 58.1.1 then goes to the first tab (`TabRouter.js:240` and `:518` in its `react-navigation/routers`). Read from the code, not tried on a device.
- **"Set my level" is broken on Android, by the code.** It passes six buttons to a system alert (`settings.tsx:128`). React Native keeps only the first three on Android, and the alert cannot be dismissed by default. So "Strong club player", "Expert" and "Cancel" are missing, and a player who opens it by accident must change the rating. Not tried on a device. This is a bug and does not depend on the redesign.

## Options

### A. Minimal: six tabs, fewer cross-links

- **Tabs:** Train, Play, Explore, Review, Progress, Settings, as today.
- **What lives where:** as today, without the Themes, Custom and Bookmarks tiles on Train, the statistics row on Play and the history row in Progress. Custom session stays in Explore. Weak themes become tappable.
- **Fixes:** every harmful duplicate in the inventory.
- **Costs:** Train shrinks to training, workout, reviews and Rush, and custom sessions take 1 tap more. Six tabs remain.
- **Muscle memory broken:** three tiles and two rows. No tab moves.

### B. Four tabs (recommended)

- **Tabs:** Train, Play, Review, Progress.
- **What lives where:** Train holds everything that starts new puzzles, including Themes. Review holds puzzles already seen. Play holds games. Progress holds both sets of statistics. Settings is behind the gear.
- **Fixes:** the same duplicates, plus two names for the themes list and a permanent tab for something rarely used. Each tab answers one question: practise, play, look back, how am I doing.
- **Costs:** two routes move, store pictures need replacing, and bookmarks take longer to reach.
- **Muscle memory broken:** Explore and Settings leave the bar. Train and Play keep their order, and Review and Progress move left. All four get wider.

### C. Three tabs, split by activity

- **Tabs:** Puzzles, Games, Progress.
- **What lives where:** Puzzles takes over Train, Explore and Review. Games is today's Play. Settings is behind the gear.
- **Fixes:** the clearest line between puzzles and games, matching the two separate ratings.
- **Costs:** Puzzles becomes a long screen or needs its own switch. Reviewing mistakes, part of the core loop, loses its place in the bar.
- **Muscle memory broken:** almost all of it.

**Recommendation: B.** A fixes the links but keeps a tab that is one tap away from Train anyway, and one that is seldom needed. C is tidy but hides review. B also keeps D23: Play stays a tab, and gameplay statistics stay in Progress behind the switch. If B is accepted, it needs a new decision, because it removes two tabs.

## The recommendation in detail

### Every tab

The title is at the top left and a gear at the top right opens Settings as a full screen with a back button. It is the same control in the same place, not a menu item repeated in the content.

### Train, from top to bottom

1. "TacticLab", the streak, the gear. Below it the puzzle rating.
2. **Start training**, the large card. Its button says "Start ▶".
3. _Today:_ **Daily workout**, then **Review mistakes** when something is due.
4. _More ways to train_, as three rows: **Themes**, **Custom session**, **Puzzle Rush** with the best score.
5. The note about the rating.

| State           | What changes                                                                               |
| --------------- | ------------------------------------------------------------------------------------------ |
| New player      | Rating marked provisional, no review card                                                  |
| Reviews due     | The review card with the number                                                            |
| Workout started | Progress bar and "Continue workout"                                                        |
| Workout done    | One line, "Done for today". Everything else stays in its place                             |
| Unfinished game | Nothing. It belongs to Play. A second entry here would bring back the problem being solved |

The order never changes with the state, so the thumb always finds the same thing.

**Themes screen**, opened from Train, with a back button:

1. _Your weak themes_: up to three, and only themes that count as weak (`progress.tsx:126`). Progress falls back to the lowest three when none is weak; under this title that would be untrue. Hidden when there are none.
2. The five groups as today, with accuracy bars.

The Custom session card goes away here, because its home is one level up.

### Play, from top to bottom

1. "Play", the gear, the gameplay rating.
2. Unfinished games with **Resume**, and **Delete** where allowed.
3. **New game**, then **Change opponent, color or time**.
4. _Recent games_: up to five, with **Game history** as the last row of the same card.
5. **Import a game**.
6. The note about the rating.

| State           | What changes                                                                        |
| --------------- | ----------------------------------------------------------------------------------- |
| New player      | No recent games and no history row. New game opens the setup. Import is still there |
| Unfinished game | On top, as today                                                                    |

### Review, from top to bottom

1. "Review", the gear, and a subtitle that names all three parts: "Puzzles you missed, saved or tried."
2. **Mistakes**, **Bookmarks**, **History**.
3. _Mistakes:_ the three counts, the review button, due now, coming up. _Bookmarks:_ **Practise bookmarks** and the list. _History:_ the last 50 puzzles, which open in analysis.

| State                       | What changes                                  |
| --------------------------- | --------------------------------------------- |
| New player                  | Each part explains what will appear, as today |
| Reviews due                 | Number on the segment and the review button   |
| Nothing due, some scheduled | No button, "Coming up" shows the dates        |

### Progress, from top to bottom

1. "Progress", the gear, the **Puzzles / Gameplay** switch.
2. _Puzzles:_ as today. The rows under **Where to improve** and **Strengths** start a session on that theme and show an arrow next to the bar.
3. _Gameplay:_ as today, without the **Game history** row.

| State      | What changes                                                         |
| ---------- | -------------------------------------------------------------------- |
| New player | Both halves explain what will appear. Gameplay keeps its Play button |

### Settings and first launch

- **Settings** keeps its sections, order and content.
- **First launch:** **Start training** opens the first puzzle directly, and closing it shows Train. A second, quieter button, **Restore a backup**, uses the import from Settings. The warning about replacing progress is skipped only when there is nothing to replace.

### Tablets

Today every tab is one centered column of at most 700 points (`ui/layout.ts:6`, used in `ui/components/index.tsx:43`). Four tabs need no tablet layout to work. As a last, separate step, a wide window (`wide` in `ui/layout.ts:13`) could use two columns:

- **Train:** training and workout on the left; reviews and the three rows on the right.
- **Play:** unfinished and new game on the left; recent games and import on the right.
- **Themes:** the groups in two columns.
- **Review, Progress and Settings:** one column.

Tablets in portrait and narrow windows keep the phone order. The tab bar stays at the bottom.

### Where everything ends up

| Item                                                                  | New home                                                       |
| --------------------------------------------------------------------- | -------------------------------------------------------------- |
| Adaptive training, workout, Puzzle Rush                               | Train, unchanged                                               |
| Review session                                                        | Train when due, and Review                                     |
| Themes, theme session                                                 | Train > Themes. Weak themes also from Progress                 |
| Custom session                                                        | Train                                                          |
| Mistakes, bookmarks, puzzle history, single puzzle                    | Review                                                         |
| Puzzle analysis, puzzle on Lichess                                    | Unchanged: from the puzzle, and analysis from Review > History |
| Puzzle rating, streak                                                 | Train and Progress, unchanged                                  |
| Puzzle statistics, gameplay statistics                                | Progress                                                       |
| Gameplay rating                                                       | Play and Progress, unchanged                                   |
| New game, setup, resume, delete unfinished, recent games, import game | Play                                                           |
| Game history                                                          | Play, and after importing several games                        |
| Game review, rematch, explore, export PGN, delete a game              | Unchanged, in the game and review screens                      |
| Starting level for games                                              | Game setup, unchanged                                          |
| All settings, set my level, about, licenses, privacy                  | Settings, from the gear                                        |
| Export progress, clear analysis data, reset progress                  | Settings                                                       |
| Import progress                                                       | Settings and first launch                                      |

### Tap counts

From a cold launch, counted as in [JOURNEYS.md](../JOURNEYS.md).

| Journey                                      | Today          | Proposed      |
| -------------------------------------------- | -------------- | ------------- |
| Daily workout or adaptive training           | 1              | 1             |
| Review due mistakes                          | 1              | 1             |
| See why an earlier puzzle was wrong          | 3              | 3             |
| Practise a weakness found in Progress        | 3 and a search | **2**         |
| Practise a theme the player has in mind      | 2              | 2             |
| First launch to first puzzle                 | 2              | **1**         |
| New game, before / after the first rated one | 3 / 2          | 3 / 2         |
| Review the last game / an older one          | 2 / 3          | 2 / 3         |
| Puzzle progress / gameplay statistics        | 1 / 2          | 1 / 2         |
| Import and analyze a game                    | 4              | 4             |
| Export progress                              | 2              | 2             |
| Restore progress on a new device             | 5              | **2**         |
| Open the custom session form                 | 1              | 1             |
| **Practise bookmarks**                       | 1              | **3, longer** |

Also longer, by one tap each: gameplay statistics when already on Play (1 to 2), and the themes list when on a tab other than Train (1 to 2). Game history when looking at gameplay statistics goes from 1 to 2. The restore count is **Restore a backup** plus **OK** on the closing message, and assumes that the welcome screen skips the warning.

### Risks

- **Reset progress.** Today a reset leads to the welcome screen because Settings sits inside the tabs, whose layout redirects (`app/(tabs)/_layout.tsx:8`). That redirect acts only when the tabs are in front. With Settings on top of them, a reset must leave Settings itself, by going back to the tabs and not by opening the welcome screen on top (see the architecture review).
- **Pictures and texts.** The first and last Play Store pictures show six tabs, as do some App Store ones. The App Store review notes mention Explore (`docs/APP_STORE.md:65`), and PRODUCT.md and the README describe the tabs (the README list already lacks Play).
- **Existing players** will look for Explore and Settings once. The release notes should say where they went.

## Optional tweaks to puzzles, games and analysis

Not part of the redesign. Each can be taken or left alone.

| #   | Tweak                                                                                                                              | Evidence                                                                                                                                                                                                                                                                                            | Size   |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | Record a miss when the player closes a puzzle after a wrong move. Today it leaves no trace: no rating change and no review         | Closing only goes back (`app/session.tsx:235`), and so does Android's back button. An attempt is stored when the puzzle ends (`app/session.tsx:166`) or is skipped (`app/session.tsx:208`). PRODUCT.md says the puzzle "already counts as missed at that point". Changes ratings, so it needs tests | Medium |
| 2   | A fitting message after a single puzzle opened from Review. **Next** now says "No puzzles found" and suggests a wider rating range | There is no message for this mode (`app/session.tsx:42`), so the general one is used (`app/session.tsx:260`)                                                                                                                                                                                        | Small  |
| 3   | After Puzzle Rush, offer the puzzles just missed                                                                                   | The end screen has only Play again and Done (`app/rush.tsx:202`), although the misses are stored (`app/rush.tsx:105`). Must not add them to the review queue (D13)                                                                                                                                  | Medium |
| 4   | Mark Rush puzzles in the puzzle history                                                                                            | The mode is already read (`data/progressRepo.ts:250`), but the list drops it (`app/(tabs)/review.tsx:15`)                                                                                                                                                                                           | Small  |
| 5   | Rename "New game" on the result sheet to "Change settings", since Rematch already repeats the game                                 | `ui/game/EndSheet.tsx:110` opens the setup (`app/game.tsx:540`), while "New game" on Play starts at once (`app/(tabs)/play.tsx:143`)                                                                                                                                                                | Small  |

## Delivery slices

Slices 1 and 2 stand alone. Slice 3 builds on 2, slice 4 is simplest after 3, and slice 5 needs 3. See the architecture review for files and sizes.

1. **Fix and connect.** All levels in "Set my level" on Android, with Cancel. Tappable themes in Progress. "Start ▶" on the training card. Good with any option.
2. **One home each.** Remove the Bookmarks tile, the statistics row on Play and the history row in Progress. Attach Game history to Recent games. New Review subtitle.
3. **Four tabs.** Themes and Settings become screens, the gear appears, and Custom session leaves the themes list. New store pictures, texts and release notes. Needs a decision in DECISIONS.md first.
4. **First launch.** Straight to the first puzzle, and Restore a backup.
5. **Two columns on wide tablets.** Only if it is still wanted after 3.

The tweaks can go with any slice.

### Acceptance criteria

**Slice 1**

- On Android and iOS, "Set my level" offers all five levels and a way out that changes nothing.
- Tapping a theme in Progress opens a session with that theme's name in the header. Closing it returns to Progress.
- No button on Train says "Play".

**Slice 2**

- Train has no Bookmarks tile. Review > Bookmarks lists saved puzzles, and Practise starts them.
- Play has no statistics row, and Progress > Gameplay has no history row.
- With at least one finished game, Game history is the last row under Recent games. With none, it is not shown, and Import a game still is.

**Slice 3**

- The bar shows Train, Play, Review, Progress, in that order, on an iPhone, an Android phone, an iPad and an Android tablet.
- The gear is in the same place on all four tabs and opens Settings. Back, including Android's back button, returns to the tab it came from.
- Every setting and About entry of 1.2.0 is still in Settings.
- Reset progress leads to the welcome screen without another tap, and settings are kept.
- Train > Themes lists every category that Explore listed in 1.2.0. Weak themes appear at the top only when a theme has at least three attempts and counts as weak.
- Everything works in airplane mode.

**Slice 4**

- On a fresh install, one tap on Start training shows a puzzle. Closing it shows Train, and a restart does not show the welcome screen again.
- Restore a backup brings back ratings, reviews, bookmarks, games and settings, then shows Train. Cancelling the file choice or choosing a bad file stays on the welcome screen and changes nothing.

**Slice 5**

- In a wide window, Train, Play and Themes use two columns. Turning the device or narrowing the window returns to the phone order without losing state.

**All slices**

- Puzzle, Rush, game, analysis and review screens look and behave as before, except for tweaks chosen on purpose.
- Neither rating changes through navigation alone.

## Architecture review

Reviewed 2026-12-28 against commit `71f06c9` by reading the app, the installed Expo Router 58.1.1 and React Native 0.88.2, and the [SDK 58 router reference](https://docs.expo.dev/versions/v58.0.0/sdk/router/). Nothing was run.

### Verdict

- **B is sound, but not urgent.** It needs no schema, export, rating or engine change, and runs in Expo Go. Most of the benefit comes from slices 1 and 2, which fit every option. Ship those first, then decide on 3.
- **B is not worth it if** the owner minds six tabs less than new store pictures and a moved Settings, or practises single themes often from other tabs.
- **On tablets B gains little.** From 768 points wide the tab bar puts labels beside icons and allows 125 points per tab, so six fit. The crowding is a phone problem. The gear sits at the edge of the 700 point column, not in the window corner.
- **An option that was missing: five tabs.** Move only Settings behind the gear and keep the themes list as a tab, without its Custom card and without the Themes tile on Train. That is within the three to five guideline, keeps themes 1 tap away from everywhere, and leaves out the move of Explore. It still needs the gear, the reset fix and new pictures. It is the fallback if B feels like too much.

### Corrections made

- New game takes 3 taps until the first rated game sets a starting level, not only the first time (`services/games.ts`, `needsStart`). A player of friendly games only always gets the setup.
- "Weak themes" on the Themes screen needs a stricter rule than the list in Progress.
- The slices are not all independent.
- Tweak 1 also applies to Android's back button.

### Checked and fine

- **Weak themes always lead to puzzles.** `Trainer.weakThemes` returns only motif and mate category keys, all of them are in the bundled database (the smallest has 400 puzzles), and `PuzzleRepo.findOne` widens the range and then takes the nearest rating. A player far outside a theme's range gets the nearest puzzles, which can be too hard or too easy, not an empty screen. Attempts from Rush count towards these statistics.
- **Game history cannot be lost.** Recent games and the history use the same query, `list('finished')`, and imported games are stored as finished. The row is hidden only when the history is empty. Unfinished games are never in it. An imported game sorts by the date it was played, so an old one may be in the history but not among the five recent ones.
- **Routes.** `(tabs)` is not part of a URL, so `/settings` stays the same after the move and `/explore` ends. Nothing outside the app links to either. `unstable_settings.anchor` keeps the tabs underneath a cold deep link; in the app a push does that.
- **Data refresh and tab state.** A pushed screen blurs the tab and leaves it mounted, as sessions do today. `useFocusEffect` reloads on return, and the segments keep their choice.

### Risks and mitigation

| Risk                                                                                                                                                                                                                                                                                                                                            | Mitigation                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Reset from a stacked Settings.** The tabs render only a redirect, which waits for focus. The player stays in Settings with nothing behind it. Opening `/onboarding` from there leaves a stale tabs entry, and finishing adds a second one                                                                                                     | After the reset, await `refreshPlayer()`, then `router.dismissAll()`. The existing redirect does the rest. Do the same after an import that leaves the player not onboarded                                              |
| **Restore on the welcome screen, then Start training.** `completeOnboarding` always writes the rating. If a backup lacks the onboarded flag, the welcome screen stays and Start overwrites the restored rating. Normal exports carry the flag, so this needs an edited file, or an export from Settings opened by a deep link before onboarding | After a successful import, set the flag without the rating (a separate `Trainer` method). Await `refreshPlayer()` before leaving, or the redirect returns to the welcome screen. Disable both buttons while either works |
| **Unreadable backup file.** The file is read outside the `try` (`settings.tsx:66`), so a failure shows nothing                                                                                                                                                                                                                                  | Move picking and reading inside it when the import is extracted for reuse. The database part is already atomic                                                                                                           |
| **Bottom of stacked screens.** `Screen` ignores the bottom inset, which the tab bar covers today. Android's button bar can cover the last row                                                                                                                                                                                                   | Add the inset for Settings and Themes, as an option of `Screen`, so that tabs do not get it twice                                                                                                                        |
| **Straight into a puzzle.** Two navigation calls in a row, `replace('/')` then `push('/session')`                                                                                                                                                                                                                                               | Expo Router queues them in order. Check on both platforms that closing and Android back show Train                                                                                                                       |
| **Same theme twice.** With fewer than six themes, one can be in both Where to improve and Strengths                                                                                                                                                                                                                                             | Harmless to tap, but do not reuse a test ID, and consider leaving out duplicates                                                                                                                                         |

Open Settings and Themes as normal pushed screens, not as modals: this gives the back swipe on iOS, and `Screen` keeps its top inset. The import dialog, share sheet, sessions and engine license can open on top of them. `Row` hides its arrow when something is on the right (`ui/components/index.tsx`), so the theme rows must draw their own. The existing Settings icon shows sliders, not a gear.

### Slices

Sizes: S is up to about 80 changed lines, M up to 200, L more. Estimates, not measured.

| Slice | Files under `src/`                                                                                                                     | Size | Alone?                    | Hidden work                                                                                                                      |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------- | ---- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `app/(tabs)/settings.tsx`, `progress.tsx`, `index.tsx`                                                                                 | S    | Yes                       | A sheet for the levels                                                                                                           |
| 2     | `app/(tabs)/index.tsx`, `play.tsx`, `progress.tsx`, `review.tsx`, `ui/game/GameplayStats.tsx`                                          | S    | Yes                       | Three tiles leave one stretched, so turn them into rows here, not in 3. The `view` and `at` parameters of Progress become unused |
| 3     | `app/_layout.tsx`, all of `app/(tabs)/`, new `app/themes.tsx` and `app/settings.tsx`, a shared header, `ui/components`, `ui/icons.tsx` | L    | After 2                   | Reset, bottom inset, back button, a shared weak-theme rule. PRODUCT, README, both store files and pictures for phone and iPad    |
| 4     | `app/onboarding.tsx`, `app/settings.tsx`, a shared import hook, `services/trainer.ts`                                                  | M    | Possible, simpler after 3 | The restore risks above. The review notes in APP_STORE.md describe first launch                                                  |
| 5     | `app/(tabs)/index.tsx`, `play.tsx`, `app/themes.tsx`, `ui/components`                                                                  | M    | After 3                   | `Screen` caps the width at 700 points                                                                                            |

### The two bugs

**Set my level (slice 1).** Replace the alert with the existing `Sheet` and one row per level. It closes by tapping outside or with Android's back button, and changes nothing then. On Android the bug costs data: the rating is overwritten and only "Reset" or an import could undo it. `completeOnboarding` can stay as it is.

**Closing after a wrong move (tweak 1).** D6 and PRODUCT.md already promise the miss: a failed first try counts "even if the player keeps trying", and the puzzle "already counts as missed" when analysis is opened. This is a bug fix, not a new rule. Smallest safe fix in `app/session.tsx`:

- One `leave` function for ✕ and for Android's back button (a `BackHandler` while the screen has focus). If the current puzzle has a wrong move and is not recorded, call the existing `record`, then go back. iOS has no back swipe here.
- The controller updates its state only after the 650 ms flash. Keep the state from `onFirstMistake`, which is immediate, and clear it when the next puzzle loads. Record only if it belongs to the puzzle on screen and nothing is loading, or a miss could be stored twice.
- Do not record in an effect's cleanup: Fast Refresh runs it too. Do not record at the first wrong move: it would show the rating change and advance the workout while the player is still solving, and lose later wrong moves.

| Case                                | Result with this fix                                                                                            |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Untouched, or a piece only selected | Nothing recorded, as today                                                                                      |
| Hint used, no wrong move            | Nothing recorded. The docs promise this only for Skip, so it is a question for the owner                        |
| Workout                             | The slot is used, as with Skip. "Continue workout" goes on with the next puzzle, and the miss returns in review |
| Session opened again                | A new puzzle. The missed one is no longer unseen, and is not rated a second time                                |
| Review session                      | Counts as a lapse and is due tomorrow. Today it stays due                                                       |
| Analysis opened first               | Same, recorded when the puzzle is closed. Analysis itself still writes nothing                                  |
| App killed                          | Still lost. Closing this gap needs a stored draft, which is not worth it now                                    |

Related, not reported before: Skip counts a merely selected piece as a miss (`app/session.tsx:361`, then `:208`), while PRODUCT.md says "after moving or taking a hint".

### Tests

There are no screen or navigation tests; the integration tests cover the services. Needed:

- **1:** a sheet choice changes the rating and dismissing it does not. Every weak-theme key is a category with puzzles in the shipped database.
- **Tweak 1:** a pure "record on leaving?" rule with the cases above, and an integration test that an unfinished, failed state is stored once, rated once, scheduled for review and uses the workout slot.
- **2:** a history of only imported games still fills Recent games.
- **3:** navigation tests with Expo Router's testing library, if it works with the Jest setup (not tried): reset from Settings, and back from Settings and Themes. By hand: Android back with gestures and buttons, a cold `/settings` link, an iPad.
- **4:** importing keeps rating and flag; a bad file changes nothing; a backup without the flag keeps its rating.

### Draft decision

**Draft, not decided.**

> **Four tabs, with Themes and Settings on the stack.** The tabs are Train, Play, Review and Progress. Themes opens from Train, Settings from a button at the top of every tab, both as pushed screens. Each function has one home, and extra links are only next steps. Replaces the part of D23 about top-level entries; gameplay statistics stay in Progress. Why: six tabs crowd a phone, and two of them were a duplicate and a rarely used screen. Cost: new store pictures, `/explore` ends, themes and bookmark practice take longer from some places, and existing players must look once. Turned down: six tabs with fewer links (keeps the crowding), five tabs with Themes (keeps a tab that Train already covers), three tabs (hides review).

## What was not verified

- Nothing was run: no simulator, phone or tablet. Findings come from the code and the pictures in `docs/play-store`, which show five phone screens. The other screens were judged from code only.
- The Android alert and back button findings come from reading library code.
- Tap counts were made from the code, not timed or tested with players. Whether something needs scrolling depends on the screen size.
- No player was asked. How often bookmarks, Explore or Settings are used is unknown.
- Large text sizes, VoiceOver and TalkBack were not considered beyond keeping the existing controls.

## Open questions

1. Is bookmark practice used often enough that 3 taps instead of 1 would hurt? If so, keep the tile but let it open the list in Review.
2. Which should be the main daily action, adaptive training or the workout? The proposal keeps adaptive training on top because it is there today, but the workout covers more of the core loop.
3. Is one round of new store pictures acceptable for slice 3, or should it wait for a release that needs them anyway?
4. ~~Should closing a puzzle after a wrong move count as a miss?~~ Yes, see D35.
