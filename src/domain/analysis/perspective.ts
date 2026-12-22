import type { Color } from '../puzzle';
import { colorName, cpFor, opposite, type WhiteScore } from './score';

/**
 * How evaluations are shown. Scores are stored and compared as White's
 * (`WhiteScore`); everything here is presentation only.
 */
export type EvalPerspective = 'player' | 'white';

export interface EvalView {
  /** Plus means this side is better. */
  color: Color;
  /** The side the user plays or reviews, or null. Decides "you" and which scores count as good news. */
  reader: Color | null;
  /** Says whose numbers these are, next to the evaluation of the board. */
  label: string;
}

export function evalView(perspective: EvalPerspective, reader: Color | null): EvalView {
  return perspective === 'player' && reader
    ? { color: reader, reader, label: 'for you' }
    : { color: 'w', reader, label: "White's view" };
}

/** How a position stands for one side. The thresholds are in pawns: 0.5, 1.5 and 3. */
export function standingOf(s: WhiteScore, side: Color): string {
  if (s.kind === 'mate') return s.winner === side ? 'winning' : 'losing';
  const cp = cpFor(s, side)!;
  const size = Math.abs(cp);
  if (size < 50) return 'about equal';
  if (size >= 300) return cp > 0 ? 'winning' : 'losing';
  return `${size < 150 ? 'slightly' : 'clearly'} ${cp > 0 ? 'better' : 'worse'}`;
}

/** Who is better in words, so that a sign never has to be decoded: "you are clearly worse", "White is winning". */
export function standing(s: WhiteScore, reader: Color | null): string {
  if (s.kind === 'mate' && s.moves === 0)
    return reader ? (s.winner === reader ? 'you won' : 'you lost') : `${colorName(s.winner)} won`;
  const side = reader ?? 'w';
  const word = standingOf(s, side);
  if (word === 'about equal') return 'about equal';
  if (reader) return `you are ${word}`;
  const leader = /better|winning/.test(word) ? side : opposite(side);
  return `${colorName(leader)} is ${standingOf(s, leader)}`;
}

/**
 * For a sound move in a bad position: the minus was there before the move, so
 * it says nothing about the move. Null when the mover was not worse already.
 */
export function alreadyWorse(before: WhiteScore, after: WhiteScore, mover: Color, reader: Color | null): string | null {
  const bad = (s: WhiteScore) => /worse|losing/.test(standingOf(s, mover));
  if (!bad(before) || !bad(after)) return null;
  return `${mover === reader ? 'You were' : `${colorName(mover)} was`} already ${standingOf(before, mover)} before this move.`;
}
