/**
 * Training modes and puzzle selection policy (pure; persistence-agnostic).
 */

export type Difficulty = 'easier' | 'normal' | 'harder';

export const DIFFICULTY_OFFSET: Record<Difficulty, number> = {
  easier: -150,
  normal: 0,
  harder: 150,
};

/**
 * A request for the next puzzle. The repository turns this into SQL.
 * Windows widen automatically when no unseen puzzle matches.
 */
export interface PuzzleQuery {
  targetRating: number;
  /** Half-width of the initial rating window. */
  window: number;
  minRating?: number;
  maxRating?: number;
  /** Category keys; a puzzle matches if it has any of the categories' tags. */
  tags?: string[];
  excludeIds?: string[];
  /** Prefer puzzles the player has never attempted. */
  preferUnseen?: boolean;
}

export type SessionConfig =
  | { mode: 'adaptive' }
  | { mode: 'theme'; theme: string }
  | {
      mode: 'custom';
      minRating: number;
      maxRating: number;
      themes: string[];
      length: number;
    }
  | { mode: 'review' }
  | { mode: 'bookmarks' }
  | { mode: 'workout'; day: string }
  | { mode: 'single'; puzzleId: string };

export type ModeKey = SessionConfig['mode'] | 'rush';

/** Target puzzle rating for adaptive play. */
export function adaptiveTarget(playerRating: number, difficulty: Difficulty): number {
  return Math.round(playerRating + DIFFICULTY_OFFSET[difficulty]);
}

/**
 * Light randomisation so consecutive puzzles are not all the same rating:
 * a deterministic-per-call jitter in [-spread, spread] using rand in [0,1).
 */
export function jitterTarget(target: number, rand: number, spread = 75): number {
  return Math.round(target + (rand * 2 - 1) * spread);
}

/** Which puzzles affect the player's rating. */
export function isRatedMode(mode: ModeKey): boolean {
  return mode === 'adaptive' || mode === 'theme' || mode === 'custom' || mode === 'workout';
}

// ---------------------------------------------------------------- Daily workout

export type WorkoutMinutes = 5 | 10 | 15;

export interface WorkoutSlotPlan {
  review: number;
  weakTheme: number;
  adaptive: number;
}

/**
 * Number of puzzles that fit the time budget, from the player's average
 * solve time (default 45 s), clamped to a sensible range.
 */
export function workoutSize(minutes: WorkoutMinutes, avgSolveMs: number | null): number {
  const avg = Math.min(120_000, Math.max(20_000, avgSolveMs ?? 45_000));
  // ~15 s of overhead per puzzle for feedback and reading the position.
  const n = Math.round((minutes * 60_000) / (avg + 15_000));
  return Math.max(3, Math.min(minutes * 3, n));
}

/** Split a workout between reviews (max 40%), weak themes (30%) and adaptive. */
export function planWorkout(size: number, dueReviews: number, hasWeakThemes: boolean): WorkoutSlotPlan {
  const review = Math.min(dueReviews, Math.floor(size * 0.4));
  const weakTheme = hasWeakThemes ? Math.round((size - review) * 0.35) : 0;
  return { review, weakTheme, adaptive: size - review - weakTheme };
}

// ---------------------------------------------------------------- Puzzle rush

export const RUSH_DURATION_MS = 3 * 60 * 1000;
export const RUSH_MAX_STRIKES = 3;

/** Rating of the n-th rush puzzle (0-based): starts easy, climbs steadily. */
export function rushPuzzleRating(index: number, playerRating: number): number {
  const start = Math.max(500, Math.min(1400, playerRating - 600));
  return Math.round(start + index * 60 + Math.max(0, index - 10) * 25);
}

export interface RushState {
  startedAt: number;
  index: number;
  score: number;
  strikes: number;
  finished: boolean;
}

export function newRush(now: number): RushState {
  return { startedAt: now, index: 0, score: 0, strikes: 0, finished: false };
}

export function rushRecord(s: RushState, solved: boolean, now: number): RushState {
  if (s.finished) return s;
  const score = s.score + (solved ? 1 : 0);
  const strikes = s.strikes + (solved ? 0 : 1);
  const finished = strikes >= RUSH_MAX_STRIKES || now - s.startedAt >= RUSH_DURATION_MS;
  return { ...s, index: s.index + 1, score, strikes, finished };
}

export function rushTimeLeft(s: RushState, now: number): number {
  return Math.max(0, RUSH_DURATION_MS - (now - s.startedAt));
}
