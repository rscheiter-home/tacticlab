import type { Color } from '../puzzle';
import type { Score } from '../../engine/uci';

/**
 * Evaluations from White's point of view, which is how they are stored and
 * compared. Whose view is displayed is decided in `perspective.ts`. Mate scores are a separate kind and are never turned into
 * centipawns for display.
 */
export type WhiteScore =
  | { kind: 'cp'; cp: number } // positive: White is better
  | { kind: 'mate'; winner: Color; moves: number }; // moves = 0: already checkmate

export const opposite = (c: Color): Color => (c === 'w' ? 'b' : 'w');
export const colorName = (c: Color): string => (c === 'w' ? 'White' : 'Black');

/** Engine scores are from the side to move's point of view. */
export function toWhite(s: Score, turn: Color): WhiteScore {
  if (s.kind === 'cp') return { kind: 'cp', cp: turn === 'w' ? s.value : -s.value || 0 };
  return { kind: 'mate', winner: s.value > 0 ? turn : opposite(turn), moves: Math.abs(s.value) };
}

/** "+1.35", "-0.20", "M3" (`view` mates), "-M3" (`view` is mated), "#" (checkmate on the board). */
export function formatScore(s: WhiteScore, view: Color): string {
  if (s.kind === 'mate') {
    if (s.moves === 0) return '#';
    return `${s.winner === view ? '' : '-'}M${s.moves}`;
  }
  const v = view === 'w' ? s.cp : -s.cp;
  const abs = (Math.abs(v) / 100).toFixed(2);
  return abs === '0.00' ? '0.00' : `${v > 0 ? '+' : '-'}${abs}`;
}

/**
 * Estimated winning chances, 0 to 100, for one side. The curve is the one
 * Lichess publishes for its accuracy metric. Used to size the evaluation bar
 * and to judge how much two moves differ: a pawn matters in an equal
 * position and hardly at all when a rook up.
 */
export function winChance(s: WhiteScore, side: Color): number {
  if (s.kind === 'mate') return s.winner === side ? 100 : 0;
  const cp = Math.max(-1000, Math.min(1000, side === 'w' ? s.cp : -s.cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** Centipawns for one side; null for mate scores. */
export function cpFor(s: WhiteScore, side: Color): number | null {
  return s.kind === 'cp' ? (side === 'w' ? s.cp : -s.cp) : null;
}

/** Moves until `side` mates, or null. */
export function matesFor(s: WhiteScore, side: Color): number | null {
  return s.kind === 'mate' && s.winner === side ? s.moves : null;
}

/** Orders scores for one side: greater is better. Faster mates are better, slower losses too. */
export function compareFor(a: WhiteScore, b: WhiteScore, side: Color): number {
  const rank = (s: WhiteScore) =>
    s.kind === 'cp' ? cpFor(s, side)! : s.winner === side ? 1_000_000 - s.moves : -1_000_000 + s.moves;
  return rank(a) - rank(b);
}
