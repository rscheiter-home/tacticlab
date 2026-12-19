import { Chess, type Move, type Square } from 'chess.js';

import { applyUci, toUci, type Color } from '../puzzle';
import type { WhiteScore } from './score';

/** A legal move with everything the UI needs. Built by chess.js, never by the engine. */
export interface LineMove {
  uci: string;
  san: string;
  fen: string;
  from: Square;
  to: Square;
}

export function toLineMove(m: Move): LineMove {
  return { uci: toUci(m), san: m.san, fen: m.after, from: m.from, to: m.to };
}

/**
 * Converts engine moves to validated moves with SAN. Stops at the first move
 * that chess.js considers illegal, so an engine line can be shortened but
 * never shown wrong.
 */
export function playLine(fen: string, ucis: string[]): LineMove[] {
  const chess = new Chess(fen);
  const out: LineMove[] = [];
  for (const uci of ucis) {
    const m = applyUci(chess, uci);
    if (!m) break;
    out.push(toLineMove(m));
  }
  return out;
}

export type GameEnd = 'checkmate' | 'stalemate' | 'insufficient' | 'threefold' | 'fifty';

export interface PositionStatus {
  turn: Color;
  check: boolean;
  end: GameEnd | null;
  /** True when no search is useful: the rules already decide the result. */
  terminal: boolean;
  score: WhiteScore | null;
  legalMoves: number;
}

/** Status of the position after `moves` from `rootFen` (history matters for repetition). */
export function positionStatus(rootFen: string, moves: string[] = []): PositionStatus {
  const chess = new Chess(rootFen);
  for (const m of moves) if (!applyUci(chess, m)) throw new Error(`Illegal move in history: ${m}`);
  const turn = chess.turn();
  const end: GameEnd | null = chess.isCheckmate()
    ? 'checkmate'
    : chess.isStalemate()
      ? 'stalemate'
      : chess.isInsufficientMaterial()
        ? 'insufficient'
        : chess.isThreefoldRepetition()
          ? 'threefold'
          : chess.isDrawByFiftyMoves()
            ? 'fifty'
            : null;
  const score: WhiteScore | null =
    end === 'checkmate'
      ? { kind: 'mate', winner: turn === 'w' ? 'b' : 'w', moves: 0 }
      : end
        ? { kind: 'cp', cp: 0 }
        : null;
  return { turn, check: chess.inCheck(), end, terminal: end !== null, score, legalMoves: chess.moves().length };
}

/**
 * The shortest (position, moves) pair the engine needs: history before the
 * last capture or pawn move cannot be repeated, so it is folded into the FEN.
 * Equal pairs are the same search problem, which makes this the cache key.
 */
export function relevantHistory(rootFen: string, moves: string[]): { fen: string; moves: string[] } {
  const chess = new Chess(rootFen);
  let fen = chess.fen();
  let rest: string[] = [];
  for (const uci of moves) {
    const m = applyUci(chess, uci);
    if (!m) throw new Error(`Illegal move in history: ${uci}`);
    rest.push(toUci(m));
    if (m.captured || m.piece === 'p') {
      fen = chess.fen();
      rest = [];
    }
  }
  return { fen, moves: rest };
}

/** "1. e4 e5 2. Nf3", or "12... Nxd4 13. Qxd4" when Black starts. */
export function numberedLine(fen: string, sans: string[]): string {
  const parts = fen.split(' ');
  let white = parts[1] !== 'b';
  let n = Number(parts[5]) || 1;
  return sans
    .map((san, i) => {
      const text = white ? `${n}. ${san}` : i === 0 ? `${n}... ${san}` : san;
      if (!white) n++;
      white = !white;
      return text;
    })
    .join(' ');
}
