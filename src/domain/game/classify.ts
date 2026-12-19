import type { Color } from '../puzzle';
import { compareFor, matesFor, winChance, type WhiteScore } from '../analysis/score';

/**
 * Move classes and accuracy for game review.
 *
 * Everything rests on `loss`: how many percentage points of winning chances
 * (score.ts) the move gave up compared with the best move. Because the curve
 * flattens, a pawn lost in an equal position counts and a pawn lost when a
 * queen up hardly does.
 *
 *   best        the engine's first choice, or equally good
 *   excellent   loss below 2
 *   good        loss below 5
 *   inaccuracy  loss 5 to 10
 *   mistake     loss 10 to 20
 *   blunder     loss 20 or more
 *   missedMate  a forced mate existed, the move has none, and the loss is 5 or more
 *   missedWin   winning before (80 or more), no longer winning but not worse after (35 to 65)
 *
 * 5 and 20 are the same limits the puzzle comparison uses (compare.ts).
 */

export type MoveClass =
  'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder' | 'missedWin' | 'missedMate';

export const INACCURACY = 5;
export const MISTAKE = 10;
export const BLUNDER = 20;
const WINNING = 80;
const LEVEL: [number, number] = [35, 65];

export function moveLoss(best: WhiteScore, played: WhiteScore, mover: Color): number {
  return Math.max(0, winChance(best, mover) - winChance(played, mover));
}

export function classify(best: WhiteScore, played: WhiteScore, mover: Color, isBest: boolean): MoveClass {
  const loss = moveLoss(best, played, mover);
  if (isBest || (loss < 0.5 && compareFor(played, best, mover) >= 0)) return 'best';
  if (loss < 2) return 'excellent';
  if (loss < INACCURACY) return 'good';
  if (matesFor(best, mover) !== null && matesFor(played, mover) === null) return 'missedMate';
  const after = winChance(played, mover);
  if (winChance(best, mover) >= WINNING && after >= LEVEL[0] && after <= LEVEL[1]) return 'missedWin';
  return loss >= BLUNDER ? 'blunder' : loss >= MISTAKE ? 'mistake' : 'inaccuracy';
}

/** Classes shown as errors. Missed wins and mates count as mistakes in the totals. */
export const isError = (c: MoveClass): boolean => c !== 'best' && c !== 'excellent' && c !== 'good';
/** Errors worth a lesson in the guided review. */
export const isSignificant = (c: MoveClass): boolean => isError(c) && c !== 'inaccuracy';

export const CLASS_LABEL: Record<MoveClass, string> = {
  best: 'Best move',
  excellent: 'Excellent',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
  missedWin: 'Missed win',
  missedMate: 'Missed forced mate',
};

/** Suffix in move lists, as in chess literature. */
export const CLASS_GLYPH: Record<MoveClass, string> = {
  best: '',
  excellent: '',
  good: '',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
  missedWin: '?',
  missedMate: '?',
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** 100 for no loss, about 80 for 5 points, 64 for 10 and 40 for 20. The curve Lichess publishes. */
export const moveAccuracy = (loss: number): number => clamp(103.1668 * Math.exp(-0.04354 * loss) - 3.1669, 0, 100);

/**
 * Accuracy of one side over a game, modelled on the method Lichess documents:
 * the average of (a) the mean of the move accuracies weighted by how much the
 * game was swinging around the move and (b) their harmonic mean, which makes
 * single blunders count. It is an estimate and will differ from other sites.
 *
 * `chances`: White's winning chances for every position (moves + 1 values).
 * `losses`: loss of every move. Null without a move by this side.
 */
export function gameAccuracy(chances: number[], losses: number[], side: Color, firstMover: Color = 'w'): number | null {
  const n = losses.length;
  const size = clamp(Math.floor(n / 10), 2, 8);
  let weighted = 0;
  let weights = 0;
  let inverse = 0;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const mover: Color = (i % 2 === 0) === (firstMover === 'w') ? 'w' : 'b';
    if (mover !== side) continue;
    const start = clamp(i + 1 - size, 0, Math.max(0, n - size));
    const window = chances.slice(start, start + size + 1);
    const mean = window.reduce((a, b) => a + b, 0) / window.length;
    const sd = Math.sqrt(window.reduce((a, b) => a + (b - mean) ** 2, 0) / window.length);
    const w = clamp(sd, 0.5, 12);
    const acc = moveAccuracy(losses[i]!);
    weighted += acc * w;
    weights += w;
    inverse += 1 / Math.max(1, acc);
    count++;
  }
  if (count === 0) return null;
  return (weighted / weights + count / inverse) / 2;
}
