import { buildComparison, judge, type AnalysisLine } from '../domain/analysis/compare';
import { describeMaterial, explain } from '../domain/analysis/explain';
import { materialChange } from '../domain/analysis/material';
import {
  back,
  createTree,
  currentNode,
  forward,
  goTo,
  movesTo,
  play,
  playMoves,
  ROOT,
  toEnd,
  toStart,
  treeTokens,
  type MoveTree,
} from '../domain/analysis/moveTree';
import { numberedLine, playLine, positionStatus, relevantHistory } from '../domain/analysis/position';
import { puzzleTree } from '../domain/analysis/puzzleTree';
import { compareFor, formatScore, toWhite, winChance, type WhiteScore } from '../domain/analysis/score';
import { preparePuzzle, type PuzzleRecord } from '../domain/puzzle';
import { playMove, startSession } from '../domain/puzzleSession';
import { parseWrongMoves } from '../domain/wrongMoves';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const cp = (v: number): WhiteScore => ({ kind: 'cp', cp: v });
const text = (t: MoveTree) =>
  treeTokens(t)
    .map((x) => (x.type === 'move' ? x.text : x.type === 'open' ? '(' : ')'))
    .join(' ');

describe('scores', () => {
  it("normalises to White's perspective", () => {
    expect(toWhite({ kind: 'cp', value: 50 }, 'w')).toEqual(cp(50));
    expect(toWhite({ kind: 'cp', value: 50 }, 'b')).toEqual(cp(-50));
    expect(toWhite({ kind: 'mate', value: 2 }, 'b')).toEqual({ kind: 'mate', winner: 'b', moves: 2 });
    expect(toWhite({ kind: 'mate', value: -2 }, 'b')).toEqual({ kind: 'mate', winner: 'w', moves: 2 });
    expect(toWhite({ kind: 'mate', value: 0 }, 'w')).toEqual({ kind: 'mate', winner: 'b', moves: 0 });
  });
  it('formats for either side', () => {
    expect(formatScore(cp(135), 'w')).toBe('+1.35');
    expect(formatScore(cp(135), 'b')).toBe('-1.35');
    expect(formatScore(cp(0), 'w')).toBe('0.00');
    expect(formatScore({ kind: 'mate', winner: 'b', moves: 3 }, 'w')).toBe('-M3');
    expect(formatScore({ kind: 'mate', winner: 'b', moves: 3 }, 'b')).toBe('M3');
  });
  it('orders mates above any centipawns, faster first', () => {
    const m = (winner: 'w' | 'b', moves: number): WhiteScore => ({ kind: 'mate', winner, moves });
    const sorted = [cp(0), m('w', 5), m('b', 1), m('w', 2), cp(9000), m('b', 6)].sort((a, b) => compareFor(b, a, 'w'));
    expect(sorted).toEqual([m('w', 2), m('w', 5), cp(9000), cp(0), m('b', 6), m('b', 1)]);
    expect(winChance(cp(300), 'w') + winChance(cp(300), 'b')).toBeCloseTo(100);
  });
});

describe('positions', () => {
  it('converts engine moves to SAN and drops everything from the first illegal move', () => {
    expect(playLine(START, ['e2e4', 'e7e5', 'g1f3', 'e8e1', 'a2a3']).map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3']);
  });
  it('handles castling, en passant and promotion', () => {
    expect(playLine('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', ['e1g1', 'e8c8']).map((m) => m.san)).toEqual([
      'O-O',
      'O-O-O',
    ]);
    expect(playLine('rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3', ['e5f6'])[0]!.san).toBe('exf6');
    expect(playLine('8/P6k/8/8/8/8/8/K7 w - - 0 1', ['a7a8n'])[0]!.san).toBe('a8=N');
  });
  it('numbers lines for both sides', () => {
    expect(numberedLine(START, ['e4', 'e5', 'Nf3'])).toBe('1. e4 e5 2. Nf3');
    expect(numberedLine('4k3/8/8/8/8/8/8/4K3 b - - 0 12', ['Kd7', 'Kd2', 'Kd6'])).toBe('12... Kd7 13. Kd2 Kd6');
  });
  it('detects the end of the game', () => {
    expect(positionStatus('3R2k1/5ppp/8/8/8/8/8/6K1 b - - 0 1')).toMatchObject({
      end: 'checkmate',
      score: { kind: 'mate', winner: 'w', moves: 0 },
    });
    expect(positionStatus('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toMatchObject({ end: 'stalemate', score: cp(0) });
    expect(positionStatus('7k/8/6K1/8/8/8/8/8 b - - 0 1').end).toBe('insufficient');
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    expect(positionStatus(START, shuffle).end).toBeNull();
    expect(positionStatus(START, [...shuffle, ...shuffle]).end).toBe('threefold');
  });
  it('keeps only the history that can matter', () => {
    const r = relevantHistory(START, ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
    expect(r.moves).toEqual(['g1f3', 'b8c6']);
    expect(r.fen).toContain(' w KQkq');
  });
});

describe('move tree', () => {
  it('branches without losing earlier continuations', () => {
    let t = playMoves(createTree(START), ROOT, ['e2e4', 'e7e5', 'g1f3']);
    t = back(back(t));
    t = play(t, 'c7c5')!;
    t = play(t, 'g1f3')!;
    expect(text(t)).toBe('1. e4 e5 ( 1... c5 2. Nf3 ) 2. Nf3');
    expect(movesTo(t)).toEqual(['e2e4', 'c7c5', 'g1f3']);
    // Forward follows the branch that was visited last.
    expect(movesTo(toEnd(toStart(t)))).toEqual(['e2e4', 'c7c5', 'g1f3']);
    const other = t.nodes.find((n) => n.move?.uci === 'e7e5')!;
    expect(movesTo(forward(goTo(t, other.id)))).toEqual(['e2e4', 'e7e5', 'g1f3']);
  });
  it('reuses existing moves, rejects illegal ones, and never mutates', () => {
    const a = play(createTree(START), 'e2e4')!;
    const frozen = JSON.stringify(a);
    const b = play(back(a), 'e2e4')!;
    expect(b.nodes).toHaveLength(2);
    expect(play(a, 'e2e4')).toBeNull();
    play(a, 'e7e5');
    expect(JSON.stringify(a)).toBe(frozen);
    expect(currentNode(back(back(b))).id).toBe(ROOT);
  });
});

// Setup move 1... Ra8, then Rb8+ Rxb8: enough structure for ply bookkeeping.
const PUZZLE: PuzzleRecord = {
  id: 'test1',
  fen: '6k1/5ppp/8/8/8/8/r4PPP/1R4K1 b - - 0 1',
  moves: ['a2a8', 'b1b8', 'a8b8'],
  rating: 1000,
  ratingDeviation: 80,
  popularity: 90,
  nbPlays: 100,
  themes: [],
  gameUrl: '',
  openingTags: [],
};

describe('preserving the attempt', () => {
  it('records each wrong move with its place in the solution', () => {
    let s = startSession(preparePuzzle(PUZZLE));
    s = playMove(s, 'b1a1').state;
    s = playMove(s, 'b1e8').state; // illegal: not recorded
    s = playMove(s, 'g1f1').state;
    expect(s.wrongMoves).toEqual([
      { ply: 0, uci: 'b1a1' },
      { ply: 0, uci: 'g1f1' },
    ]);
    expect(s.mistakes).toBe(2);
  });
  it('seeds the tree with the solution and every attempt', () => {
    const p = puzzleTree(preparePuzzle(PUZZLE), [
      { ply: 0, uci: 'b1a1' },
      { ply: 0, uci: 'b1a1' },
      { ply: 9, uci: 'b1a1' },
      { ply: 0, uci: 'b1h8' },
    ]);
    expect(text(p.tree)).toBe('2. Rb8+ ( 2. Ra1 ) 2... Rxb8');
    expect(p.attempts).toHaveLength(1);
    expect(p.attempts[0]).toMatchObject({ san: 'Ra1', beforeNode: ROOT });
    expect(currentNode(forward(p.tree)).tag).toBe('solution');
  });
  it('ignores malformed stored data', () => {
    expect(parseWrongMoves('[{"ply":0,"uci":"b1a1"},{"ply":-1,"uci":"a1a2"},{"ply":0,"uci":"zz"},null]')).toEqual([
      { ply: 0, uci: 'b1a1' },
    ]);
    expect(parseWrongMoves('nope')).toEqual([]);
    expect(parseWrongMoves(null)).toEqual([]);
  });
});

describe('material', () => {
  const FEN = '4k3/8/2n5/3p4/8/8/3Q4/4K3 w - - 0 1';
  it('counts an exchange only once it is over', () => {
    // The line stops on Qxd5: the recapture may simply not be shown.
    expect(materialChange(FEN, ['d2d5'], 'w')).toMatchObject({ settled: false });
    expect(materialChange(FEN, ['d2d5', 'e8e7'], 'w')).toMatchObject({ settled: true, net: 1, won: ['p'] });
  });
  it('describes losses, gains and even trades', () => {
    const m = (net: number, lost: string, won: string) =>
      describeMaterial({ net, lost: [...lost] as never, won: [...won] as never, plies: 4, settled: true });
    expect(m(-6, 'q', 'n')?.text).toBe('lose your queen for a knight');
    expect(m(-5, 'r', '')?.text).toBe('lose a rook');
    expect(m(5, 'q', 'qr')?.text).toBe('win a rook');
    expect(m(2, '', 'pp')?.text).toBe('win two pawns');
    expect(m(0, 'q', 'q')).toBeNull();
    expect(m(8, '', '')?.text).toBe('gain material worth 8 pawns');
  });
});

describe('comparison and explanations', () => {
  const line = (fen: string, score: WhiteScore, ucis: string[], depth = 18): AnalysisLine => ({
    score,
    depth,
    moves: playLine(fen, ucis),
  });
  const build = (fen: string, attempt: string, solution: string, lines: AnalysisLine[], complete = true) =>
    buildComparison({ fen, attempt, solution, lines, complete, trustedDepth: 14 });

  it('judges by winning chances and treats mates separately', () => {
    expect(judge(cp(600), cp(650), 'w')).toBe('comparable');
    expect(judge(cp(0), cp(650), 'w')).toBe('muchWeaker');
    expect(judge(cp(1000), { kind: 'mate', winner: 'w', moves: 2 }, 'w')).toBe('slower');
    const m = (moves: number): WhiteScore => ({ kind: 'mate', winner: 'b', moves });
    expect(judge(m(4), m(2), 'b')).toBe('slower');
    expect(judge(m(2), m(2), 'b')).toBe('comparable');
  });

  it('explains a lost queen, grounded in the line', () => {
    const fen = '3rk3/8/8/3p4/8/8/3Q4/4KR2 w - - 0 1';
    const c = build(fen, 'd2d5', 'f1f2', [
      line(fen, cp(500), ['f1f2', 'd8d7']),
      line(fen, cp(-100), ['d2d5', 'd8d5', 'e1e2']),
    ])!;
    expect(c.verdict).toBe('muchWeaker');
    expect(c.attempt!.reply!.san).toBe('Rxd5');
    const loss = explain(c, { view: c.player }).find((e) => e.kind === 'materialLoss')!;
    expect(loss.text).toBe("After Qxd5, Black's best reply is Rxd5, and you lose your queen for a pawn.");
    expect(loss.evidence).toContain('1. Qxd5 Rxd5');
    expect(explain(c, { view: c.player }).some((e) => e.kind === 'advantageLost')).toBe(true);
  });

  it('explains missed and allowed mates', () => {
    const fen = '6k1/5ppp/8/8/8/8/r4PPP/1R4K1 w - - 0 1';
    const c = build(fen, 'b1b2', 'b1b8', [
      line(fen, { kind: 'mate', winner: 'w', moves: 1 }, ['b1b8'], 3),
      line(fen, { kind: 'mate', winner: 'b', moves: 1 }, ['b1b2', 'a2a1', 'b2b1', 'a1b1']),
    ])!;
    const kinds = explain(c, { view: c.player }).map((e) => e.kind);
    expect(kinds.slice(0, 2)).toEqual(['allowsMate', 'missedMate']);
    expect(explain(c, { view: c.player })[1]!.text).toBe('You missed checkmate: Rb8#.');
    expect(c.preliminary).toBe(false); // a found mate is proven at any depth
  });

  it('acknowledges an equally good alternative without touching the result', () => {
    const c = build(START, 'd2d4', 'e2e4', [
      line(START, cp(30), ['e2e4', 'e7e5']),
      line(START, cp(25), ['d2d4', 'd7d5']),
    ])!;
    expect(c.verdict).toBe('comparable');
    expect(explain(c, { view: c.player })[0]!.text).toContain('the puzzle result does not change');
  });

  it('flags shallow or unfinished results, and reports a better third move', () => {
    const lines = [line(START, cp(30), ['e2e4', 'e7e5'], 9), line(START, cp(25), ['d2d4', 'd7d5'], 9)];
    expect(build(START, 'd2d4', 'e2e4', lines)!.preliminary).toBe(true);
    const c = build(START, 'd2d4', 'e2e4', [line(START, cp(400), ['g1f3', 'd7d5']), ...lines])!;
    expect(c.best!.move.san).toBe('Nf3');
    expect(c.before).toEqual(cp(400));
    expect(explain(c, { view: c.player }).some((e) => e.kind === 'enginePrefers')).toBe(true);
    expect(build(START, 'a2a3', 'e2e4', lines)).toBeNull();
  });
});
