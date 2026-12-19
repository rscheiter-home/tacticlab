import { Chess, type PieceSymbol } from 'chess.js';

import { applyUci, type Color } from '../puzzle';

export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export interface MaterialChange {
  /** Change in material balance for the player, in pawns, at a quiet point of the line. */
  net: number;
  /** Pieces of the player that were captured, and the player's captures, most valuable first. */
  lost: PieceSymbol[];
  won: PieceSymbol[];
  /** Half-moves counted. */
  plies: number;
  /** False when the line ends in the middle of an exchange, so `net` is not conclusive. */
  settled: boolean;
}

/** Material balance from White's point of view, in pawns. */
export function materialBalance(chess: Chess): number {
  let sum = 0;
  for (const row of chess.board()) for (const p of row) if (p) sum += (p.color === 'w' ? 1 : -1) * PIECE_VALUE[p.type];
  return sum;
}

/**
 * Material change along a concrete line, counted up to the last quiet point:
 * a half-move that is followed by a non-capture. Counting to an arbitrary end
 * would report a "won queen" whose recapture is simply not shown.
 */
export function materialChange(fen: string, ucis: string[], player: Color, maxPlies = 10): MaterialChange {
  const chess = new Chess(fen);
  const start = materialBalance(chess);
  const sign = player === 'w' ? 1 : -1;
  const lost: PieceSymbol[] = [];
  const won: PieceSymbol[] = [];
  let quiet: MaterialChange = { net: 0, lost: [], won: [], plies: 0, settled: ucis.length === 0 };
  const snap = (plies: number, settled: boolean): MaterialChange => {
    const order = (a: PieceSymbol, b: PieceSymbol) => PIECE_VALUE[b] - PIECE_VALUE[a];
    return {
      net: sign * (materialBalance(chess) - start),
      lost: [...lost].sort(order),
      won: [...won].sort(order),
      plies,
      settled,
    };
  };
  let played = 0;
  for (const uci of ucis) {
    if (played >= maxPlies) break;
    const before = played > 0 ? snap(played, true) : null;
    const m = applyUci(chess, uci);
    if (!m) break;
    const noisy = !!m.captured || !!m.promotion;
    if (!noisy && before) quiet = before; // the exchange before this move was over
    if (m.captured) (m.color === player ? won : lost).push(m.captured);
    played++;
    if (!noisy) quiet = snap(played, true);
    if (chess.isCheckmate()) return snap(played, true);
  }
  return quiet.plies > 0 ? quiet : snap(played, false);
}
