import { Chess, type Square } from 'chess.js';

/**
 * Board piece identity tracking. Given the previous list of pieces (with
 * stable ids) and a new position, keep ids for pieces that stayed or moved
 * so the UI can animate them, instead of re-mounting everything.
 * Pure and unit tested.
 */

export interface BoardPiece {
  id: string;
  /** e.g. "wK", "bP" */
  code: string;
  square: Square;
}

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export function squareCoords(sq: Square): { file: number; rank: number } {
  return { file: sq.charCodeAt(0) - 97, rank: Number(sq[1]) - 1 };
}

export function coordsToSquare(file: number, rank: number): Square | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${FILES[file]}${rank + 1}` as Square;
}

/** Top-left pixel of a square for the given orientation. */
export function squareToXY(sq: Square, orientation: 'w' | 'b', size: number): { x: number; y: number } {
  const { file, rank } = squareCoords(sq);
  const col = orientation === 'w' ? file : 7 - file;
  const row = orientation === 'w' ? 7 - rank : rank;
  return { x: col * size, y: row * size };
}

export function xyToSquare(x: number, y: number, orientation: 'w' | 'b', size: number): Square | null {
  const col = Math.floor(x / size);
  const row = Math.floor(y / size);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const file = orientation === 'w' ? col : 7 - col;
  const rank = orientation === 'w' ? 7 - row : row;
  return coordsToSquare(file, rank);
}

export function piecesFromFen(fen: string): { code: string; square: Square }[] {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return [];
  }
  const out: { code: string; square: Square }[] = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell) out.push({ code: `${cell.color}${cell.type.toUpperCase()}`, square: cell.square });
    }
  }
  return out;
}

function dist(a: Square, b: Square): number {
  const A = squareCoords(a);
  const B = squareCoords(b);
  return Math.max(Math.abs(A.file - B.file), Math.abs(A.rank - B.rank));
}

let counter = 0;
const nextId = () => `p${++counter}`;

export function reconcilePieces(prev: BoardPiece[], fen: string): BoardPiece[] {
  const target = piecesFromFen(fen);
  const unusedPrev = new Map(prev.map((p) => [p.id, p]));
  const result: (BoardPiece | null)[] = target.map(() => null);

  // 1. Same piece on the same square.
  target.forEach((t, i) => {
    for (const p of unusedPrev.values()) {
      if (p.code === t.code && p.square === t.square) {
        result[i] = { ...p };
        unusedPrev.delete(p.id);
        break;
      }
    }
  });

  // 2. Same piece type moved: pair greedily by smallest distance.
  const pairs: { i: number; p: BoardPiece; d: number }[] = [];
  target.forEach((t, i) => {
    if (result[i]) return;
    for (const p of unusedPrev.values()) if (p.code === t.code) pairs.push({ i, p, d: dist(p.square, t.square) });
  });
  pairs.sort((a, b) => a.d - b.d);
  for (const { i, p } of pairs) {
    if (result[i] || !unusedPrev.has(p.id)) continue;
    result[i] = { id: p.id, code: target[i]!.code, square: target[i]!.square };
    unusedPrev.delete(p.id);
  }

  // 3. Promotion: a pawn of the same color became another piece.
  target.forEach((t, i) => {
    if (result[i]) return;
    let best: BoardPiece | null = null;
    for (const p of unusedPrev.values()) {
      if (p.code === `${t.code[0]}P` && dist(p.square, t.square) <= 1) {
        if (!best || dist(p.square, t.square) < dist(best.square, t.square)) best = p;
      }
    }
    if (best) {
      result[i] = { id: best.id, code: t.code, square: t.square };
      unusedPrev.delete(best.id);
    }
  });

  // 4. Anything left is new.
  return target.map((t, i) => result[i] ?? { id: nextId(), code: t.code, square: t.square });
}
