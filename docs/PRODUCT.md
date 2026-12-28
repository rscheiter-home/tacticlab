# TacticLab: product description

TacticLab is a polished, offline chess tactics trainer. It is for players who want short, focused tactics practice on their phone without accounts, ads or a network connection.

## Principles

- **Offline and private.** Everything, including 50,000 puzzles, ships in the app. Progress never leaves the device unless the user exports it. No accounts, analytics, telemetry or third-party services.
- **Honest numbers.** The puzzle rating is an internal training estimate. The app says so wherever it is shown and never calls it a Lichess or FIDE rating.
- **Quick to start.** One tap from launch to a puzzle at the right level.

## Puzzles

50,000 puzzles from the Lichess open puzzle database (CC0), selected for quality (enough plays, a stable rating, good popularity) and spread evenly across ratings 500 to 2500, with thinner coverage at the extremes where Lichess has few good puzzles. Every puzzle is validated move by move when the database is built and again in the test suite. Each puzzle keeps its Lichess id, rating, themes and a link back to the source game.

In Lichess data the first move belongs to the opponent. TacticLab shows the position before that move, animates it, highlights it as the last move, and then hands over to the player. The board is oriented for the side the player solves for.

## Solving a puzzle

- **Moving:** tap a piece then a destination, or drag it. Legal destinations are shown as dots (rings for captures). Promotions open a picker (queen, rook, bishop, knight). Castling and en passant work as in any chess app.
- **Feedback:** a correct move is confirmed immediately and the opponent replies automatically after a short pause. A wrong move is shown briefly in red, taken back, and the puzzle is marked as failed; the player may keep trying to find the solution, but it counts as a miss. The miss is saved at once, so closing the puzzle or the app does not undo it.
- **Alternative mates:** any move that delivers checkmate is accepted, even if it differs from the Lichess solution. Other alternative moves are not accepted (see "How moves are judged" below).
- **Hint:** first press highlights the piece to move, second press shows an arrow for the full move. A solve with a hint counts as "solved with help": half credit for the rating, and it does not count as a clean solve.
- **Reveal:** plays out the rest of the solution move by move. The puzzle counts as failed.
- **After a puzzle:** step backward and forward through the solution, retry the puzzle (not rated again), bookmark it, open it on Lichess, or go to the next puzzle. The themes are shown after the puzzle so they do not give away the answer.
- **Skip:** an untouched puzzle can be skipped without penalty. Skipping after moving or taking a hint counts as a failure.
- **Sound and haptics:** subtle move, capture, success and error sounds (respecting the silent switch and mixing with other audio) and haptic taps. Both can be turned off.

### How moves are judged

Solving does not use the chess engine. A move is correct only if it is the Lichess solution move or any checkmate. Lichess generates puzzles so that the solution is the only clearly winning move in each position, so this is rarely a problem, but occasionally a strong alternative (for example a different move that also wins material) is rejected. Lichess itself behaves the same way. The opponent's replies are always the Lichess moves. Analysis mode says so when an alternative was about as good, but it never changes the result.

## Analysis mode

Answers "why was my move wrong?" with Stockfish 19 running on the device, offline.

- **Opening it:** "Analyze my move" appears as soon as a wrong move is played and after the puzzle ends; "Analyze puzzle" appears after a clean solve or a revealed solution. Review > History lists the last 50 puzzles attempted in any mode, including Rush, and opens them in analysis with the recorded mistakes.
- **Compare:** the attempted move next to the solution (and the engine's own choice if it is better than both), with the score of each from the player's side, a verdict, the reasons in plain language with the moves behind them, the opponent's strongest reply and the material change. Tap a card to see that line on the board. "Play best response" plays the attempt and the reply that punishes it; Forward continues the line. With several wrong moves, pick which one to look at.
- **Engine:** the top three moves with scores and lines. Tap a line to follow it. "Analyze deeper" searches for five seconds. Optional arrows, and an option to have the engine answer every move.
- **Moves:** everything played, as a tree. The solution is green, the attempt red, explored moves grey. Nothing is ever deleted.
- **Board:** free play for both sides, with promotion, castling and en passant. Reset, back, forward, end and flip. Positions before and after the mistake are one tap away.
- **Scores:** plus means the player is better, whichever color they have. Settings > Evaluations switches every score in the app to the traditional White's side. A label next to the main number says which is shown, and green or red always means good or bad for the player. M3 means mate in three. Results below depth 14 are marked as preliminary.
- **No effect on training:** ratings, streaks, reviews, statistics and solving time do not change.

Opening analysis from a wrong move shows the solution. The puzzle already counts as missed at that point.

## Training modes

| Mode           | What it does                                                                                                                                                                                                                     | Rated                                                 |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Adaptive       | Puzzles near the player's rating, with a little random spread. A difficulty setting (Easier, Balanced, Harder) shifts the target by 150 points. Recently seen puzzles are avoided.                                               | Yes                                                   |
| Themes         | Practice one category from Themes on Train, or tap a weak theme in Progress. Puzzles are picked near the player's level within the theme.                                                                                        | Yes                                                   |
| Custom         | Choose a difficulty preset (Easy, My level, Hard, Any), one or more themes, and a session length. Shows how many puzzles match before starting.                                                                                  | Yes                                                   |
| Mistake review | Failed puzzles come back on a spaced repetition schedule (1 day, 3 days, then growing) until they are solved four times in a row at intervals of 21 days or more. Overdue items and weak themes come first.                      | No (a puzzle is only rated the first time it is seen) |
| Bookmarks      | Replay saved puzzles.                                                                                                                                                                                                            | No                                                    |
| Daily workout  | 5, 10 or 15 minutes. The number of puzzles is sized from the player's average solve time. Up to 40% due reviews, about a third from weak themes, the rest adaptive. Progress for the day is kept and the workout can be resumed. | Yes for new puzzles                                   |
| Puzzle Rush    | 3 minutes, 3 mistakes and you are out. Puzzles start easy and get harder. A mistake moves on immediately. Personal best is tracked.                                                                                              | No                                                    |

A puzzle only affects the rating the first time it is attempted, whatever the mode.

### Theme categories

Derived from the Lichess theme tags present in the dataset:

- **Tactical motifs:** forks, pins, skewers, discovered attacks, double checks, sacrifices, defensive moves, deflection, attraction, hanging pieces, trapped pieces, intermezzo, quiet moves, clearance, interference, x-ray attacks, remove the defender, zugzwang, promotion, advanced pawns, kingside attack, exposed king
- **Checkmates:** mate in one, mate in two, mate in three or more, back-rank mates, smothered mates, all checkmates
- **Game phase:** opening, middlegame and endgame tactics, rook endgames, pawn endgames
- **Goal and length:** win decisively, save the game, one-movers, long puzzles

Every category has at least a few hundred puzzles (most have thousands).

## Rating

An Elo-style estimate. Each attempt is treated as a game against the puzzle's Lichess rating: a clean solve scores 1, a solve with help 0.5, a failure 0. The adjustment factor is 40 for the first 20 rated puzzles (shown as "provisional"), then 24, then 16 after 100 puzzles. The rating stays between 400 and 3200. New players pick a starting level on first launch (800 to 2100) and can reset it later in Settings.

## Playing the computer

The **Play** tab starts a game, resumes an unfinished one, and leads to the history and import. Statistics are in Progress. The New game card shows the last settings: **Play now** starts with them, **Change settings** opens mode, opponent, color and time.

- **Opponent:** 600 to 3000 in steps of 25, eight presets, and "recommended", which is your own gameplay rating. The app shows whether the opponent is easier or harder and what a win, draw or loss would change. From 1320 the engine's own strength limit is used; below that the app approximates a weaker player and says so.
- **Color:** White, Black or random. **Time:** no limit (default), 5 + 3, 10, 15 + 10, 30 minutes or custom.
- **Modes:**
  - _Rated_: no help of any kind on screen.
  - _Friendly_: take back freely, optional evaluation bar.
  - _Assisted_: evaluation bar, hints in two steps, best-move arrow, and exploring the position with the engine.
- **Help in a rated game** is always possible, but asks first and makes the game unrated for good.
- **During the game:** clocks, captured pieces, move list with stepping back, flip, resign, claim a draw (threefold repetition, 50 moves), offer a draw. The computer accepts when it is not better, from move 21 on.
- **Leaving** is safe at any moment. The game is saved after each move and the clock stops.

### Gameplay rating

Separate from the puzzle rating. Elo with K = 40 for the first ten rated games ("provisional") and 20 after that. It starts at 1200 or at the level chosen for the first rated game. It measures play against this app's computer only and is not a Chess.com, Lichess or FIDE rating.

### Game review

After a game, or for an imported one, the app analyses every move on the device:

- evaluation graph, estimated accuracy and move quality for both sides, critical moments
- **Under the board:** always the move under review, who played it, and whether the board shows the position before or after it
- **Review:** one walk through the game. Back and Forward go move by move, Previous and Next go from mistake to mistake for both players (or only the user's). With "Only stop at my mistakes" Forward and Back skip all other moves too, once the analysis is complete. A mistake shows the change in evaluation, its main consequence and the better move, then two actions: Explore better move, and See why my move fails. Engine lines and Retry come after that.
- **Exploring:** both actions, and any move on the board, open a variation: step through it, branch off, or play the best move for either side. The text about the mistake gives way to the variation. Return to Game restores the exact position and move.
- **Moves:** the game only. Explored lines are listed below it on request.
- **Engine:** the three best lines, deeper analysis, automatic replies
- evaluations follow the same setting: board, graph, engine lines, variations and explanations
- **Position and move quality** are shown separately: the class judges the move from the side that played it, the numbers describe the position. A sound move in a bad position says that the position was bad before it.
- **Imported games** can be reviewed as White, Black or no side (then from White's side). The choice is kept with the game and also decides Win or Loss in the history.
- analysis can be paused and continues where it stopped

### History, PGN and statistics

Games can be filtered, deleted, exported and imported as PGN. Imported games can be reviewed but never count for the rating or the results. Deleting a rated game keeps its rating change. Statistics (Progress > Gameplay) show the rating curve, results, accuracy and errors per game, and breakdowns by color, opponent, time and opening.

## Progress

Puzzles and Gameplay are separate views. Puzzles shows:

- Current rating and rating history chart
- Current and longest daily streak, puzzles this week
- Activity for the last 14 days (attempted and solved)
- First-try accuracy, clean-solve rate, puzzles solved, average solve time, share of attempts with hints, total time trained
- "Where to improve" and "Strengths": accuracy by theme, smoothed so a theme with one attempt does not dominate
- Puzzle Rush personal best and number of runs

Mistake review counts (due, scheduled, mastered) are on the Review tab.

## Settings

Appearance (system, light, dark), board theme (Walnut, Meadow, Ocean, Slate) with a live preview, board coordinates, piece animations, sound, haptics, difficulty, auto-advance after a clean solve, "set my level", export progress, import progress (with confirmation, replaces current progress), clear analysis data (keeps games and ratings), reset progress (keeps settings), and an About section with dataset version and credits.

## Export and import

Progress can be exported as a JSON file through the system share sheet (save to Files, AirDrop, and so on) and imported from a file. The format is documented in [ARCHITECTURE.md](ARCHITECTURE.md#progress-export-format). Importing validates the file and refuses files from a newer app version or with missing data.

## Accessibility

Buttons, tabs, toggles and segmented controls have accessibility labels and roles, and charts have text summaries. Text uses the system font. Piece animations can be turned off. Contrast has not been formally audited yet. The board itself is visual; a screen-reader move input is a future enhancement.
