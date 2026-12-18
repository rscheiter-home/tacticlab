/**
 * TacticLab puzzle rating: a plain Elo model where each attempt is a game
 * between the player and the puzzle (whose Lichess rating is fixed).
 *
 *   expected = 1 / (1 + 10^((puzzleRating - playerRating) / 400))
 *   newRating = playerRating + K * (score - expected)
 *
 * score: 1 for a clean solve, 0.5 when hints were used, 0 for a failure.
 * K starts high so the estimate converges quickly, then settles:
 *   games <  20  -> K = 40  (provisional)
 *   games < 100  -> K = 24
 *   otherwise    -> K = 16
 * Rating is clamped to [400, 3200], the useful range of the dataset.
 *
 * This is an internal training estimate. It is not a Lichess or FIDE rating.
 */

import type { Outcome } from './puzzleSession';

export const MIN_RATING = 400;
export const MAX_RATING = 3200;
export const DEFAULT_RATING = 1200;
export const PROVISIONAL_GAMES = 20;

export function expectedScore(playerRating: number, puzzleRating: number): number {
  return 1 / (1 + Math.pow(10, (puzzleRating - playerRating) / 400));
}

export function kFactor(games: number): number {
  if (games < PROVISIONAL_GAMES) return 40;
  if (games < 100) return 24;
  return 16;
}

export function outcomeScore(o: Outcome): number {
  switch (o) {
    case 'solved':
      return 1;
    case 'solvedWithHelp':
      return 0.5;
    case 'failed':
      return 0;
  }
}

export function clampRating(r: number): number {
  return Math.min(MAX_RATING, Math.max(MIN_RATING, r));
}

export function updateRating(
  playerRating: number,
  games: number,
  puzzleRating: number,
  o: Outcome,
): number {
  const delta = kFactor(games) * (outcomeScore(o) - expectedScore(playerRating, puzzleRating));
  return clampRating(playerRating + delta);
}

/** Starting levels offered on first launch. */
export const STARTING_LEVELS = [
  { label: 'New to tactics', rating: 800 },
  { label: 'Casual player', rating: 1200 },
  { label: 'Club player', rating: 1500 },
  { label: 'Strong club player', rating: 1800 },
  { label: 'Expert', rating: 2100 },
] as const;
