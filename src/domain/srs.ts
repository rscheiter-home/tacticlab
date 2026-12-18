/**
 * Spaced repetition for failed puzzles: a small SM-2 variant.
 *
 * - A puzzle enters the queue when failed, due 1 day later (ease 2.5).
 * - Successful review: reps += 1. Interval becomes 1 day (rep 1), 3 days
 *   (rep 2), then previous interval * ease. Ease += 0.1 (max 3.0).
 *   A review solved with hints counts as success but ease -= 0.15 and the
 *   interval grows by only 1.2x.
 * - Failed review: lapses += 1, reps = 0, interval back to 1 day,
 *   ease -= 0.2 (min 1.3).
 * - After 4 consecutive successes with an interval of 21+ days the item
 *   graduates and leaves the queue.
 *
 * Intervals are stored in days; due times in epoch milliseconds.
 */

import type { Outcome } from './puzzleSession';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const INITIAL_EASE = 2.5;
export const MIN_EASE = 1.3;
export const MAX_EASE = 3.0;
export const GRADUATE_REPS = 4;
export const GRADUATE_INTERVAL = 21;

export interface ReviewItem {
  puzzleId: string;
  dueAt: number;
  intervalDays: number;
  ease: number;
  reps: number;
  lapses: number;
  graduated: boolean;
  createdAt: number;
  updatedAt: number;
}

export function newReviewItem(puzzleId: string, now: number): ReviewItem {
  return {
    puzzleId,
    dueAt: now + DAY_MS,
    intervalDays: 1,
    ease: INITIAL_EASE,
    reps: 0,
    lapses: 0,
    graduated: false,
    createdAt: now,
    updatedAt: now,
  };
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export function scheduleReview(item: ReviewItem, o: Outcome, now: number): ReviewItem {
  if (o === 'failed') {
    return {
      ...item,
      reps: 0,
      lapses: item.lapses + 1,
      intervalDays: 1,
      ease: round2(Math.max(MIN_EASE, item.ease - 0.2)),
      dueAt: now + DAY_MS,
      graduated: false,
      updatedAt: now,
    };
  }
  const reps = item.reps + 1;
  let interval: number;
  let ease = item.ease;
  if (o === 'solvedWithHelp') {
    ease = Math.max(MIN_EASE, ease - 0.15);
    interval = Math.max(1, item.intervalDays * 1.2);
  } else {
    ease = Math.min(MAX_EASE, ease + 0.1);
    interval = reps === 1 ? 1 : reps === 2 ? 3 : item.intervalDays * ease;
  }
  interval = round2(interval);
  return {
    ...item,
    reps,
    ease: round2(ease),
    intervalDays: interval,
    dueAt: now + Math.round(interval * DAY_MS),
    graduated: reps >= GRADUATE_REPS && interval >= GRADUATE_INTERVAL,
    updatedAt: now,
  };
}

/**
 * Called whenever a puzzle is attempted in any mode. Returns the new review
 * item (or null if the puzzle should not be tracked).
 */
export function onAttempt(
  existing: ReviewItem | null,
  puzzleId: string,
  o: Outcome,
  now: number,
): ReviewItem | null {
  if (!existing) return o === 'failed' ? newReviewItem(puzzleId, now) : null;
  if (existing.graduated && o !== 'failed') return existing;
  return scheduleReview(existing, o, now);
}

/**
 * Priority for ordering due items: more overdue first, boosted for puzzles in
 * themes where the player struggles (weakness in [0,1]) and for repeat lapses.
 */
export function reviewPriority(item: ReviewItem, now: number, weakness: number): number {
  const overdueDays = Math.max(0, (now - item.dueAt) / DAY_MS);
  return overdueDays + 1 + weakness * 2 + Math.min(item.lapses, 5) * 0.5;
}
