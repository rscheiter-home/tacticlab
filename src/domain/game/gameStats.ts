import type { Color } from '../puzzle';
import { timeLabel, type TimeControl } from './clock';
import type { GameMode, GameResult } from './game';
import { outcomeFor } from './game';
import type { Outcome } from './gameRating';
import type { GameSummary } from './review';

/** One row of the game history: everything lists, filters and statistics need, without the moves. */
export interface GameListItem {
  id: number;
  source: 'app' | 'import';
  mode: GameMode;
  originalMode: GameMode;
  rated: boolean;
  /** Null for imported games where the user did not say which side they played. */
  playerColor: Color | null;
  strength: number | null;
  /** Names of both players, for imported games. */
  white: string | null;
  black: string | null;
  timeControl: TimeControl;
  startedAt: number;
  /** Null while the game is unfinished. */
  finishedAt: number | null;
  result: GameResult | null;
  plies: number;
  activeMs: number;
  opening: { eco: string; name: string } | null;
  ratingChange: number | null;
  analysis: 'none' | 'partial' | 'complete';
  summary: GameSummary | null;
}

export const outcomeOf = (g: GameListItem): Outcome | null =>
  g.result && g.playerColor ? outcomeFor(g.result, g.playerColor) : null;

// ------------------------------------------------------------ history filters

export interface GameFilter {
  outcome: Outcome | null;
  rated: boolean | null;
  color: Color | null;
  mode: GameMode | 'import' | null;
  strength: StrengthBand | null;
  analyzed: boolean | null;
}
export const NO_FILTER: GameFilter = {
  outcome: null,
  rated: null,
  color: null,
  mode: null,
  strength: null,
  analyzed: null,
};

export type StrengthBand = 'low' | 'mid' | 'high' | 'top';
export const STRENGTH_BANDS: { key: StrengthBand; label: string; min: number; max: number }[] = [
  { key: 'low', label: 'Below 1000', min: 0, max: 999 },
  { key: 'mid', label: '1000 to 1499', min: 1000, max: 1499 },
  { key: 'high', label: '1500 to 1999', min: 1500, max: 1999 },
  { key: 'top', label: '2000 and up', min: 2000, max: Infinity },
];
const bandOf = (s: number) => STRENGTH_BANDS.find((b) => s >= b.min && s <= b.max)!.key;

export function filterGames(games: GameListItem[], f: GameFilter): GameListItem[] {
  return games.filter(
    (g) =>
      (f.outcome === null || outcomeOf(g) === f.outcome) &&
      (f.rated === null || g.rated === f.rated) &&
      (f.color === null || g.playerColor === f.color) &&
      (f.mode === null || (f.mode === 'import' ? g.source === 'import' : g.source === 'app' && g.mode === f.mode)) &&
      (f.strength === null || (g.strength !== null && bandOf(g.strength) === f.strength)) &&
      (f.analyzed === null || (g.analysis === 'complete') === f.analyzed),
  );
}

// ------------------------------------------------------------ statistics

export interface Record3 {
  games: number;
  win: number;
  draw: number;
  loss: number;
}
export interface Breakdown extends Record3 {
  label: string;
}

export interface GameStats {
  all: Record3;
  rated: Record3;
  unrated: Record3;
  currentStreak: number;
  longestStreak: number;
  byColor: Breakdown[];
  byStrength: Breakdown[];
  byTime: Breakdown[];
  /** Average length in full moves and in time on the board. */
  avgMoves: number | null;
  avgMs: number | null;
  analyzed: number;
  avgAccuracy: number | null;
  avgMistakes: number | null;
  avgBlunders: number | null;
}

const tally = (games: GameListItem[]): Record3 => {
  const r: Record3 = { games: 0, win: 0, draw: 0, loss: 0 };
  for (const g of games) {
    const o = outcomeOf(g);
    if (!o) continue;
    r.games++;
    r[o]++;
  }
  return r;
};

const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/**
 * Statistics over finished games played in the app. Imported games are left
 * out everywhere. `since` limits them by the time they ended.
 */
export function gameStats(items: GameListItem[], since = 0): GameStats {
  const games = items
    .filter((g) => g.source === 'app' && g.result !== null && (g.finishedAt ?? 0) >= since)
    .sort((a, b) => a.finishedAt! - b.finishedAt! || a.id - b.id);
  let run = 0;
  let longest = 0;
  for (const g of games) {
    run = outcomeOf(g) === 'win' ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  const group = (label: string, keep: (g: GameListItem) => boolean): Breakdown => ({
    label,
    ...tally(games.filter(keep)),
  });
  const times = [...new Set(games.map((g) => timeLabel(g.timeControl)))];
  const analyzed = games.filter((g) => g.analysis === 'complete' && g.summary && g.playerColor);
  const own = analyzed.map((g) => g.summary![g.playerColor!]);
  return {
    all: tally(games),
    rated: tally(games.filter((g) => g.rated)),
    unrated: tally(games.filter((g) => !g.rated)),
    currentStreak: run,
    longestStreak: longest,
    byColor: [group('White', (g) => g.playerColor === 'w'), group('Black', (g) => g.playerColor === 'b')],
    byStrength: STRENGTH_BANDS.map((b) => group(b.label, (g) => g.strength !== null && bandOf(g.strength) === b.key)),
    byTime: times.map((t) => group(t, (g) => timeLabel(g.timeControl) === t)).sort((a, b) => b.games - a.games),
    avgMoves: mean(games.map((g) => Math.ceil(g.plies / 2))),
    avgMs: mean(games.map((g) => g.activeMs)),
    analyzed: analyzed.length,
    avgAccuracy: mean(own.map((s) => s.accuracy).filter((a): a is number => a !== null)),
    avgMistakes: mean(own.map((s) => s.counts.mistake + s.counts.missedWin + s.counts.missedMate)),
    avgBlunders: mean(own.map((s) => s.counts.blunder)),
  };
}
