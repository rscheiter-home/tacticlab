# User journeys

What players come to TacticLab to do, and what each screen should make easy. Use it to judge a change: which journey does it help, and which one does it make longer?

Written 2026-12-28 from the code and the docs, for version 1.2.0. **Today** and the tap counts describe that version; 1.3.0 has four tabs ([D36](DECISIONS.md)). The proposal that builds on it is [research/2026-12-28-navigation-redesign.md](research/2026-12-28-navigation-redesign.md).

## Who the app is for

[PRODUCT.md](PRODUCT.md) says: players who want short, focused tactics practice without accounts, ads or a network connection.

**Assumptions, not stated there:**

- They already know the rules. The starting levels run from "New to tactics" to "Expert", and nothing teaches how pieces move.
- Many also play elsewhere, which is why importing a game matters.
- A phone session lasts a few minutes and can be interrupted. A tablet is used for longer sessions, often for analysis.

## How to read this

- **Ranking is judgment.** The app has no analytics, so nobody knows how often a journey happens. The order follows the core loop: solve, understand the mistake, review it, improve.
- **Taps** are counted from a cold launch, which opens the Train tab. Moves on the board, scrolling, typing and the system's own file and share screens are not counted, but are mentioned.
- Every journey works offline.

| Rank | Journey                            | Taps today                                |
| ---- | ---------------------------------- | ----------------------------------------- |
| 1    | A short daily session              | 1                                         |
| 2    | Learn from the puzzles I missed    | 1 to review, 3 to see why                 |
| 3    | Work on a weakness                 | 3, and the player must remember the theme |
| 4    | First launch                       | 2                                         |
| 5    | Play a game                        | 2, or 3 before the first rated game       |
| 6    | Learn from my game                 | 1 after the game, 2 later                 |
| 7    | See whether I am improving         | 1 for puzzles, 2 for games                |
| 8    | Review a game I played elsewhere   | 4                                         |
| 9    | Move my progress to another device | 2 to export, 5 to import                  |

## 1. A short daily session

**Goal:** "I have five or ten minutes. Give me something useful."

**Trigger:** a free moment, or the wish to keep a streak.

**Today:** open the app, tap **Start workout** (1 tap), or tap **Start training** for endless puzzles at the player's level (1 tap). Changing the workout length adds a tap.

**Success:** solving within seconds, a clear end, and a reason to come back tomorrow.

**States**

- _First run:_ the workout has no reviews or weak themes yet, so it is all puzzles at the player's level.
- _Interrupted:_ the workout keeps its place for the day and the button says "Continue workout". It is replaced the next day.
- _Finished:_ the card says "Done for today". Adaptive training is still available.
- _After a week away:_ the streak is 0 and many reviews may be due. Reviews fill at most 40% of a workout, so the backlog does not take over.

## 2. Learn from the puzzles I missed

**Goal:** "Why was that wrong, and will I get it next time?"

**Trigger:** a wrong move just now, or reviews that are due.

**Today**

- _Right away:_ **Analyze my move**, 1 tap from the puzzle.
- _When due:_ **Review mistakes** on Train, 1 tap. The Review tab offers the same session in 2.
- _Looking back:_ Review, **History**, the puzzle: 3 taps to the analysis.

**Success:** the player can say what the opponent's reply was, and later solves the puzzle without help. After enough successes the puzzle counts as mastered.

**States**

- _Empty:_ the Review tab explains the schedule. Train hides its review card.
- _Nothing due, some scheduled:_ the Review tab shows when they return.
- _Interrupted:_ puzzles not yet reviewed stay due. A puzzle left after a wrong move counts as missed and returns (D35, after version 1.2.0).
- _After a week away:_ overdue puzzles and weak themes come first.
- _Puzzle Rush:_ misses are in History, but are not scheduled for review (D13).

## 3. Work on a weakness

**Goal:** "I keep missing pins. Let me practise pins."

**Trigger:** a poor result in Progress, or a feeling after several misses.

**Today:** Progress, scroll to **Where to improve**, read the theme, go to Explore, scroll to that theme, tap it. That is 3 taps, two scrolls and something to remember, because the themes in Progress cannot be tapped. A player who already knows the theme needs 2 taps.

**Success:** from seeing the weakness to the first puzzle on it without searching, and a result that moves over the following days.

**States**

- _First run:_ a theme needs three attempts before it counts, so nothing is shown at first.
- _No clear weakness:_ Progress shows the lowest three themes anyway.
- _Without choosing:_ the daily workout already mixes in weak themes.

## 4. First launch

**Goal:** "Show me what this is, at my level."

**Trigger:** the app was just installed.

**Today:** pick a level ("Casual player" is preselected), tap **Start training**. This opens the Train tab, where the player taps **Start training** again: 2 taps to the first puzzle, 3 with another level.

**Success:** the first puzzle is solvable but not trivial, within a minute, without creating or accepting anything.

**States**

- _Wrong level chosen:_ the rating moves quickly for the first 20 puzzles, and the level can be set again in Settings. That does not restart the quick phase.
- _Interrupted:_ closing the app before the button shows the same screen next time.
- _Not actually new:_ a player with a backup must start as a new player first. See journey 9.

## 5. Play a game

**Goal:** "A game against someone my strength, now."

**Trigger:** the player wants to use what they practised, or just play.

**Today:** Play, then the **New game** card: 2 taps with the last settings. Until the first rated game has set a starting level, it opens the setup instead, so 3. Changing the opponent, color or time: Play, **Change opponent, color or time**, the choices, **Start game**.

**Success:** a playable game in seconds, a fair opponent, and no doubt about whether it counts for the rating.

**States**

- _Unfinished game:_ it is at the top of Play with **Resume** (2 taps). Leaving is always safe and stops the clock.
- _Unfinished rated game:_ starting another rated game asks to continue or resign it first.
- _After a week away:_ unfinished games and the last settings are still there.

## 6. Learn from my game

**Goal:** "Where did I lose it, and what should I have played?"

**Trigger:** a game just ended, or the player returns to one.

**Today:** **Analyze game** on the result, 1 tap. Then a critical moment on Overview, or **Review** and **Next**. Later: Play, then the game under Recent games, 2 taps. An older game: Play, **Game history**, the game, 3 taps.

**Success:** the player sees the few moves that mattered, understands each one, and can try the position again.

**States**

- _Not analyzed yet:_ the review offers **Analyze game**.
- _Interrupted:_ the analysis can be paused and continues where it stopped.
- _No mistakes:_ the review says so.

## 7. See whether I am improving

**Goal:** "Is this working?"

**Trigger:** curiosity, often after a good or bad session.

**Today:** Progress, 1 tap for puzzles, 2 for games. Train shows the puzzle rating and streak, and Play shows the gameplay rating.

**Success:** a trend at a glance, the two ratings never confused, and one thing to do next.

**States**

- _First run:_ both halves explain what will appear.
- _Provisional rating:_ labelled until 20 rated puzzles or 10 rated games.
- _After a week away:_ the 14-day chart shows the gap. The rating does not fall.

## 8. Review a game I played elsewhere

**Goal:** "I lost at the club or online. Show me why."

**Trigger:** a finished game in another app or on paper.

**Today:** Play, **Import a game**, paste the PGN, **Read game**, **Import and analyze**: 4 taps, plus 1 to choose a side. With a file, **Choose a file** takes the place of **Read game**. From there it is journey 6.

**Success:** the game is analyzed from the player's own side, and nothing suggests that it changed a rating.

**States**

- _Unreadable text:_ a message explains the problem and the text stays.
- _Several games in one file:_ all are added and the game history opens.
- _Later:_ the game is in the game history, marked as imported. It is sorted by the date it was played, so an old game may not be among the recent games on Play.

## 9. Move my progress to another device

**Goal:** "New phone. I do not want to start again."

**Trigger:** a new device, or a backup before a reset.

**Today**

- _Old device:_ Settings, **Export progress**, 2 taps, then the system share sheet.
- _New device:_ **Start training** on the welcome screen, Settings, **Import progress**, choose the file, **Import**, then **OK**: 5 taps. Nothing on the welcome screen says that a backup can be restored.

**Success:** ratings, history, reviews, bookmarks, games and settings are all there. Engine analysis is not exported and can be run again.

**States**

- _Existing progress:_ importing replaces it, after a warning. A backup from before games existed leaves the games on the device. Two devices cannot be merged.
- _File from a newer version, or damaged:_ refused with a reason, and nothing changes.

## Supporting activities

These serve the journeys above and need a home, but should not compete with them:

- **Puzzle Rush**, for fun and speed. Unrated.
- **Custom session**, for a player who wants control over difficulty, themes and length.
- **Bookmarks**, for puzzles worth keeping. A variant of journey 2.
- **Settings**, changed rarely after the first days.
