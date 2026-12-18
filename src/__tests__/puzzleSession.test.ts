import { Chess } from 'chess.js';

import { preparePuzzle, validatePuzzle, type PuzzleRecord } from '../domain/puzzle';
import {
  hintSquares,
  isFinished,
  outcome,
  playMove,
  playOpponent,
  replayFens,
  requestHint,
  revealSolution,
  startSession,
} from '../domain/puzzleSession';

function rec(id: string, fen: string, moves: string, themes = 'short', rating = 1500): PuzzleRecord {
  return {
    id,
    fen,
    moves: moves.split(' '),
    rating,
    ratingDeviation: 75,
    popularity: 95,
    nbPlays: 1000,
    themes: themes.split(' '),
    gameUrl: '',
    openingTags: [],
  };
}

// Real Lichess puzzles from the fixture set.
const MATE_IN_1 = rec(
  '03YGJ',
  '4Rk2/4p2p/1p4pP/2p4q/2Q4b/8/8/3R1K2 b - - 0 37',
  'f8e8 c4g8',
  'endgame mate mateIn1 oneMove',
  735,
);
const MATE_IN_2 = rec(
  '02Jjx',
  '2r3k1/p4p2/1p2p2P/6QP/2r1P3/2q5/P7/1K1R3R b - - 2 29',
  'g8f8 d1d8 c8d8 g5d8',
  'endgame mate mateIn2 short',
  1713,
);
const UNDERPROMO = rec(
  '0UGkT',
  '5N2/1p2R1Pk/2b4P/8/5K2/8/8/q5r1 b - - 0 59',
  'h7h6 g7g8n g1g8 e7h7',
  'mate mateIn2 promotion underPromotion',
);
const CASTLING = rec(
  '035YV',
  'r1bk3r/1p3ppp/p7/2b5/P7/4Bp2/1P3PPP/R3KB1R b KQ - 1 14',
  'h8e8 e1c1 c8d7 e3c5',
  'castling',
);
const EN_PASSANT = rec(
  '005gP',
  '8/8/3p4/2kP4/1p4P1/2pK4/P7/8 w - - 1 42',
  'g4g5 c5d5 g5g6 d5e6 g6g7 e6f7 a2a4 b4a3 g7g8r f7g8',
  'crushing enPassant endgame pawnEndgame veryLong',
);
// Constructed: two different back-rank mates are available.
const TWO_MATES = rec('TWO', '6k1/5ppp/8/8/8/8/1R6/R5K1 b - - 0 1', 'g8h8 a1a8', 'mate mateIn1');

describe('preparePuzzle', () => {
  it('applies the opponent setup move and flips the side to move', () => {
    const p = preparePuzzle(MATE_IN_1);
    expect(p.playerColor).toBe('w');
    expect(p.setupMove.from).toBe('f8');
    expect(p.setupMove.to).toBe('e8');
    expect(p.solution).toEqual(['c4g8']);
    expect(new Chess(p.startFen).get('e8')).toEqual({ type: 'k', color: 'b' });
  });

  it('orients for black when white makes the setup move', () => {
    expect(preparePuzzle(EN_PASSANT).playerColor).toBe('b');
  });

  it('rejects malformed puzzles', () => {
    expect(() => preparePuzzle(rec('X', MATE_IN_1.fen, 'f8e8'))).toThrow(/fewer than two/);
    expect(() => preparePuzzle(rec('X', MATE_IN_1.fen, 'a1a2 c4g8'))).toThrow(/illegal setup/);
  });
});

describe('validatePuzzle', () => {
  it('accepts valid fixture puzzles', () => {
    for (const p of [MATE_IN_1, MATE_IN_2, UNDERPROMO, CASTLING, EN_PASSANT, TWO_MATES]) {
      expect(validatePuzzle(p)).toBeNull();
    }
  });
  it('flags illegal moves and false mate tags', () => {
    expect(validatePuzzle(rec('X', MATE_IN_1.fen, 'f8e8 c4c8'))).toMatch(/illegal move/);
    expect(validatePuzzle(rec('X', MATE_IN_2.fen, 'g8f8 d1d8', 'mate'))).toMatch(/not checkmate/);
    expect(validatePuzzle(rec('X', 'not a fen', 'a1a2 a2a3'))).toMatch(/invalid FEN/);
  });
});

describe('solving', () => {
  it('solves a mate in one', () => {
    const s = startSession(preparePuzzle(MATE_IN_1));
    const r = playMove(s, 'c4g8');
    expect(r.verdict).toBe('correct');
    expect(r.state.phase).toBe('solved');
    expect(outcome(r.state)).toBe('solved');
  });

  it('handles a multi-move solution with opponent replies', () => {
    let s = startSession(preparePuzzle(MATE_IN_2));
    let r = playMove(s, 'd1d8');
    expect(r.verdict).toBe('correct');
    expect(r.state.phase).toBe('opponent');
    const o = playOpponent(r.state);
    expect(o.move?.san).toBe('Rxd8');
    expect(o.state.phase).toBe('playing');
    r = playMove(o.state, 'g5d8');
    expect(r.state.phase).toBe('solved');
    expect(r.state.history).toHaveLength(3);
    s = r.state;
    expect(isFinished(s)).toBe(true);
  });

  it('rejects a wrong move without changing the position and marks failure', () => {
    const s = startSession(preparePuzzle(MATE_IN_2));
    const r = playMove(s, 'g5g7');
    expect(r.verdict).toBe('wrong');
    expect(r.state.fen).toBe(s.fen);
    expect(r.state.failed).toBe(true);
    expect(r.state.phase).toBe('playing');
    // Player can still finish, but the outcome stays failed.
    const r2 = playMove(r.state, 'd1d8');
    const r3 = playMove(playOpponent(r2.state).state, 'g5d8');
    expect(r3.state.phase).toBe('solved');
    expect(outcome(r3.state)).toBe('failed');
  });

  it('ignores illegal moves', () => {
    const s = startSession(preparePuzzle(MATE_IN_1));
    const r = playMove(s, 'c4c8');
    expect(r.verdict).toBe('illegal');
    expect(r.state).toBe(s);
  });

  it('accepts an alternative checkmate', () => {
    const s = startSession(preparePuzzle(TWO_MATES));
    const r = playMove(s, 'b2b8');
    expect(r.verdict).toBe('mate');
    expect(r.state.phase).toBe('solved');
    expect(outcome(r.state)).toBe('solved');
  });

  it('handles underpromotion and requires the right piece', () => {
    const s = startSession(preparePuzzle(UNDERPROMO));
    expect(playMove(s, 'g7g8q').verdict).toBe('wrong');
    const r = playMove(s, 'g7g8n');
    expect(r.verdict).toBe('correct');
    const o = playOpponent(r.state);
    expect(playMove(o.state, 'e7h7').state.phase).toBe('solved');
  });

  it('handles castling, including king-takes-rook notation', () => {
    const s = startSession(preparePuzzle(CASTLING));
    expect(playMove(s, 'e1c1').verdict).toBe('correct');
    expect(playMove(s, 'e1a1').verdict).toBe('correct');
  });

  it('handles en passant in a long puzzle', () => {
    let s = startSession(preparePuzzle(EN_PASSANT));
    const sol = s.puzzle.solution;
    for (let i = 0; i < sol.length; i += 2) {
      const r = playMove(s, sol[i]!);
      expect(r.verdict).toBe('correct');
      if (sol[i] === 'b4a3') expect(r.move?.isEnPassant()).toBe(true);
      s = r.state.phase === 'opponent' ? playOpponent(r.state).state : r.state;
    }
    expect(s.phase).toBe('solved');
    expect(outcome(s)).toBe('solved');
  });
});

describe('hints, reveal and replay', () => {
  it('gives two hint levels and downgrades the outcome', () => {
    let s = startSession(preparePuzzle(MATE_IN_1));
    expect(hintSquares(s)).toBeNull();
    s = requestHint(s);
    expect(hintSquares(s)).toEqual({ from: 'c4', to: null });
    s = requestHint(s);
    expect(hintSquares(s)).toEqual({ from: 'c4', to: 'g8' });
    expect(requestHint(s)).toBe(s);
    const r = playMove(s, 'c4g8');
    expect(outcome(r.state)).toBe('solvedWithHelp');
    expect(r.state.hintsUsed).toBe(2);
  });

  it('reveals the rest of the solution', () => {
    const s = startSession(preparePuzzle(MATE_IN_2));
    const r = playMove(s, 'd1d8');
    const { state, moves } = revealSolution(r.state);
    expect(moves.map((m) => m.san)).toEqual(['Rxd8', 'Qxd8#']);
    expect(state.phase).toBe('failedReveal');
    expect(outcome(state)).toBe('failed');
    expect(new Chess(state.fen).isCheckmate()).toBe(true);
  });

  it('produces replay positions for every ply', () => {
    let s = startSession(preparePuzzle(MATE_IN_2));
    s = revealSolution(s).state;
    const fens = replayFens(s);
    expect(fens).toHaveLength(4);
    expect(fens[0]).toBe(s.puzzle.startFen);
    expect(fens[3]).toBe(s.fen);
  });
});
