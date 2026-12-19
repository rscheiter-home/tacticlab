import { Chess, type PieceSymbol } from 'chess.js';

import { PIECE_VALUE } from '../analysis/material';
import type { Color } from '../puzzle';
import { positionKey } from './openings';

/**
 * When a game ends. chess.js decides checkmate, stalemate and insufficient
 * material; repetition and move counts come from the positions of the game.
 *
 * Automatic: checkmate, stalemate, insufficient material, fivefold repetition,
 * 75 moves without a capture or pawn move.
 * On request: threefold repetition and 50 moves.
 */

export type AutomaticEnd = 'checkmate' | 'stalemate' | 'insufficient' | 'fivefold' | 'seventyfive';
export type ClaimableDraw = 'threefold' | 'fifty';

/** How often the last position occurred. `fens` is every position of the game in order. */
export function repetitions(fens: string[]): number {
  const last = positionKey(fens[fens.length - 1]!);
  return fens.reduce((n, f) => n + (positionKey(f) === last ? 1 : 0), 0);
}

const halfMoves = (fen: string): number => Number(fen.split(' ')[4]) || 0;

export function automaticEnd(fens: string[]): AutomaticEnd | null {
  const fen = fens[fens.length - 1]!;
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return 'checkmate';
  if (chess.isStalemate()) return 'stalemate';
  if (chess.isInsufficientMaterial()) return 'insufficient';
  if (repetitions(fens) >= 5) return 'fivefold';
  if (halfMoves(fen) >= 150) return 'seventyfive';
  return null;
}

export function claimableDraw(fens: string[]): ClaimableDraw | null {
  if (repetitions(fens) >= 3) return 'threefold';
  return halfMoves(fens[fens.length - 1]!) >= 100 ? 'fifty' : null;
}

/**
 * Can `side` still win on time? False when no sequence of legal moves could
 * mate, judged by material like Lichess does: a lone king never; a lone knight
 * only if the other side has something besides queens to block its king with;
 * bishops of one square colour only if there are pawns, knights or a bishop of
 * the other colour on the board.
 */
export function canWinOnTime(fen: string, side: Color): boolean {
  const none = (): Record<PieceSymbol, number> => ({ p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 });
  const all = { w: none(), b: none() };
  const bishopShades = new Set<number>();
  new Chess(fen).board().forEach((row, y) =>
    row.forEach((p, x) => {
      if (!p) return;
      all[p.color][p.type]++;
      if (p.type === 'b') bishopShades.add((x + y) % 2);
    }),
  );
  const us = all[side];
  const them = all[side === 'w' ? 'b' : 'w'];
  if (us.p || us.r || us.q) return true;
  if (us.n) return us.n + us.b > 1 || them.p + them.n + them.b + them.r > 0;
  if (us.b) return bishopShades.size > 1 || them.n + them.p > 0;
  return false;
}

export interface Captures {
  /** Pieces this side has taken, most valuable first. */
  taken: Record<Color, PieceSymbol[]>;
  /** White's material minus Black's, in pawns. */
  balance: number;
}

const ORDER: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];

/** Captured pieces, from the difference to the starting position. Promoted pieces count as the pawn they were. */
export function captures(initialFen: string, fen: string): Captures {
  const count = (f: string) => {
    const n: Record<string, number> = {};
    for (const ch of f.split(' ')[0]!) if (/[a-z]/i.test(ch)) n[ch] = (n[ch] ?? 0) + 1;
    return n;
  };
  const [from, now] = [count(initialFen), count(fen)];
  const missing = (c: Color): PieceSymbol[] => {
    const code = (p: PieceSymbol) => (c === 'w' ? p.toUpperCase() : p);
    const diff = (p: PieceSymbol) => (from[code(p)] ?? 0) - (now[code(p)] ?? 0);
    // Extra pieces came from promotions: those pawns were not captured.
    const promoted = ORDER.filter((p) => p !== 'p').reduce((s, p) => s + Math.max(0, -diff(p)), 0);
    return ORDER.flatMap((p) => Array<PieceSymbol>(Math.max(0, diff(p) - (p === 'p' ? promoted : 0))).fill(p));
  };
  let balance = 0;
  for (const p of ORDER) balance += PIECE_VALUE[p] * ((now[p.toUpperCase()] ?? 0) - (now[p] ?? 0));
  return { taken: { w: missing('b'), b: missing('w') }, balance };
}
