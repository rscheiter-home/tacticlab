import { Chess } from 'chess.js';

import { piecesFromFen, reconcilePieces, squareToXY, xyToSquare } from '../ui/board/pieces';

const START = new Chess().fen();

describe('board geometry', () => {
  it('maps squares to pixels for both orientations and back', () => {
    expect(squareToXY('a1', 'w', 10)).toEqual({ x: 0, y: 70 });
    expect(squareToXY('a1', 'b', 10)).toEqual({ x: 70, y: 0 });
    expect(squareToXY('h8', 'w', 10)).toEqual({ x: 70, y: 0 });
    for (const sq of ['a1', 'e4', 'h8', 'c7'] as const) {
      for (const o of ['w', 'b'] as const) {
        const { x, y } = squareToXY(sq, o, 40);
        expect(xyToSquare(x + 20, y + 20, o, 40)).toBe(sq);
      }
    }
    expect(xyToSquare(-1, 5, 'w', 40)).toBeNull();
    expect(xyToSquare(5, 321, 'w', 40)).toBeNull();
  });
});

describe('piece identity tracking', () => {
  it('returns no pieces for an invalid FEN instead of throwing', () => {
    expect(piecesFromFen('8/8/8/8/8/8/8/8 w - - 0 1')).toEqual([]);
    expect(reconcilePieces([], 'garbage')).toEqual([]);
  });

  it('keeps ids for moved pieces and drops captured ones', () => {
    const a = reconcilePieces([], START);
    expect(a).toHaveLength(32);
    const c = new Chess();
    c.move('e4');
    c.move('d5');
    const b = reconcilePieces(a, c.fen());
    const pawnBefore = a.find((p) => p.square === 'e2')!;
    expect(b.find((p) => p.square === 'e4')!.id).toBe(pawnBefore.id);
    c.move('exd5');
    const d = reconcilePieces(b, c.fen());
    expect(d).toHaveLength(31);
    expect(d.find((p) => p.square === 'd5')!.id).toBe(pawnBefore.id);
    // Unmoved pieces keep their ids.
    expect(d.find((p) => p.square === 'a1')!.id).toBe(a.find((p) => p.square === 'a1')!.id);
  });

  it('tracks castling rooks and promotions', () => {
    const before = reconcilePieces([], 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    const after = reconcilePieces(before, 'r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1');
    expect(after.find((p) => p.square === 'f1')!.id).toBe(before.find((p) => p.square === 'h1')!.id);
    expect(after.find((p) => p.square === 'g1')!.id).toBe(before.find((p) => p.square === 'e1')!.id);

    const p1 = reconcilePieces([], '8/4P3/8/8/8/8/k7/4K3 w - - 0 1');
    const p2 = reconcilePieces(p1, '4N3/8/8/8/8/8/k7/4K3 b - - 0 1');
    const knight = p2.find((p) => p.square === 'e8')!;
    expect(knight.code).toBe('wN');
    expect(knight.id).toBe(p1.find((p) => p.square === 'e7')!.id);
  });
});
