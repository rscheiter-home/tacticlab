/**
 * Gameplay rating: plain Elo, separate from the puzzle rating (rating.ts) in
 * code and in storage.
 *
 *   expected = 1 / (1 + 10^((opponent - player) / 400))
 *   change   = round(K * (score - expected))      K = 40 for 10 games, then 20
 *
 * Ratings are whole numbers, so before + change = after always holds exactly.
 * It is a local estimate against this app's computer opponents only.
 */

export const DEFAULT_GAME_RATING = 1200;
export const MIN_GAME_RATING = 100;
export const PROVISIONAL_RATED_GAMES = 10;

export type Outcome = 'win' | 'draw' | 'loss';
export const SCORE: Record<Outcome, number> = { win: 1, draw: 0.5, loss: 0 };

export interface RatingChange {
  before: number;
  after: number;
  change: number;
  opponent: number;
  expected: number;
  score: number;
  k: number;
  provisional: boolean;
}

export const expectedGameScore = (player: number, opponent: number): number =>
  1 / (1 + Math.pow(10, (opponent - player) / 400));

/** `ratedGames`: rated games completed before this one. */
export function ratingChange(player: number, opponent: number, outcome: Outcome, ratedGames: number): RatingChange {
  const provisional = ratedGames < PROVISIONAL_RATED_GAMES;
  const k = provisional ? 40 : 20;
  const expected = expectedGameScore(player, opponent);
  const score = SCORE[outcome];
  const after = Math.max(MIN_GAME_RATING, player + Math.round(k * (score - expected)));
  return { before: player, after, change: after - player, opponent, expected, score, k, provisional };
}

export function ratingPreview(player: number, opponent: number, ratedGames: number): Record<Outcome, number> {
  const c = (o: Outcome) => ratingChange(player, opponent, o, ratedGames).change;
  return { win: c('win'), draw: c('draw'), loss: c('loss') };
}

export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');
