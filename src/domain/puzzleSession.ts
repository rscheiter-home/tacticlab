import { Chess, type Move, type Square } from 'chess.js';
import { applyUci, normalizeCastlingUci, parseUci, toUci, type PreparedPuzzle } from './puzzle';

/**
 * Pure state machine for solving one puzzle. UI code feeds player moves in
 * and renders the returned state; it never mutates state directly.
 *
 * Validation without an engine (documented limitation, see docs/DECISIONS.md):
 *  - The stored Lichess move is always accepted.
 *  - Any move that delivers checkmate is accepted and completes the puzzle,
 *    because Lichess guarantees that every mate wins.
 *  - Every other alternative is rejected. Lichess generates puzzles so that
 *    each player move is an "only move", so this is correct for the vast
 *    majority of positions, but rare equally-good alternatives are rejected.
 */

export type Phase =
  | 'playing' //  player to move
  | 'opponent' // waiting to show the opponent reply
  | 'solved'
  | 'failedReveal'; // solution revealed after giving up

/** A legal move that was not the solution. */
export interface WrongMove {
  /** Number of solution moves already on the board when it was played. */
  ply: number;
  uci: string;
}

export interface SessionState {
  puzzle: PreparedPuzzle;
  /** Current position. */
  fen: string;
  /** Index into puzzle.solution of the next expected move. */
  ply: number;
  phase: Phase;
  /** Moves played on the board since the start position (for replay/undo). */
  history: Move[];
  lastMove: { from: Square; to: Square } | null;
  /** True once the player made any wrong move or revealed the solution. */
  failed: boolean;
  mistakes: number;
  /** Every wrong move in order, kept for analysis. */
  wrongMoves: WrongMove[];
  hintLevel: 0 | 1 | 2;
  hintsUsed: number;
  revealed: boolean;
}

export type MoveVerdict = 'correct' | 'mate' | 'wrong' | 'illegal';

export interface MoveResult {
  state: SessionState;
  verdict: MoveVerdict;
  /** The move that was attempted (legal moves only). */
  move: Move | null;
}

export function startSession(puzzle: PreparedPuzzle): SessionState {
  return {
    puzzle,
    fen: puzzle.startFen,
    ply: 0,
    phase: 'playing',
    history: [],
    lastMove: { from: puzzle.setupMove.from, to: puzzle.setupMove.to },
    failed: false,
    mistakes: 0,
    wrongMoves: [],
    hintLevel: 0,
    hintsUsed: 0,
    revealed: false,
  };
}

/** The UCI move the player is expected to find now, or null. */
export function expectedMove(s: SessionState): string | null {
  if (s.phase !== 'playing') return null;
  return s.puzzle.solution[s.ply] ?? null;
}

function sameMove(chess: Chess, a: string, b: string): boolean {
  return normalizeCastlingUci(chess, a) === normalizeCastlingUci(chess, b);
}

/**
 * Attempt a player move. A wrong move is NOT applied to the board: the
 * caller can show it briefly and then the position stays as it was, so the
 * player may try again (the puzzle is already counted as failed).
 */
export function playMove(s: SessionState, uci: string): MoveResult {
  if (s.phase !== 'playing') return { state: s, verdict: 'illegal', move: null };
  const chess = new Chess(s.fen);
  const expected = s.puzzle.solution[s.ply]!;
  let move: Move | null;
  try {
    move = chess.move(parseUci(normalizeCastlingUci(chess, uci)));
  } catch {
    move = null;
  }
  if (!move) return { state: s, verdict: 'illegal', move: null };

  const base = new Chess(s.fen);
  const isExpected = sameMove(base, toUci(move), expected);
  const isMate = chess.isCheckmate();

  if (!isExpected && !isMate) {
    return {
      state: {
        ...s,
        failed: true,
        mistakes: s.mistakes + 1,
        wrongMoves: [...s.wrongMoves, { ply: s.ply, uci: toUci(move) }],
        hintLevel: 0,
      },
      verdict: 'wrong',
      move,
    };
  }

  const history = [...s.history, move];
  const nextPly = s.ply + 1;
  const done = isMate || nextPly >= s.puzzle.solution.length;
  return {
    state: {
      ...s,
      fen: chess.fen(),
      ply: nextPly,
      history,
      lastMove: { from: move.from, to: move.to },
      phase: done ? 'solved' : 'opponent',
      hintLevel: 0,
    },
    verdict: isMate && !isExpected ? 'mate' : 'correct',
    move,
  };
}

/** Play the opponent's scripted reply. Call after a delay for animation. */
export function playOpponent(s: SessionState): { state: SessionState; move: Move | null } {
  if (s.phase !== 'opponent') return { state: s, move: null };
  const chess = new Chess(s.fen);
  const move = applyUci(chess, s.puzzle.solution[s.ply]!);
  if (!move) throw new Error(`Puzzle ${s.puzzle.record.id}: illegal reply`);
  const nextPly = s.ply + 1;
  return {
    state: {
      ...s,
      fen: chess.fen(),
      ply: nextPly,
      history: [...s.history, move],
      lastMove: { from: move.from, to: move.to },
      phase: nextPly >= s.puzzle.solution.length ? 'solved' : 'playing',
    },
    move,
  };
}

/** Hint level 1 shows the piece to move, level 2 also shows the target. */
export function requestHint(s: SessionState): SessionState {
  if (s.phase !== 'playing' || s.hintLevel >= 2) return s;
  return { ...s, hintLevel: (s.hintLevel + 1) as 1 | 2, hintsUsed: s.hintsUsed + 1 };
}

export function hintSquares(s: SessionState): { from: Square; to: Square | null } | null {
  const exp = expectedMove(s);
  if (!exp || s.hintLevel === 0) return null;
  const m = parseUci(exp);
  return { from: m.from, to: s.hintLevel >= 2 ? m.to : null };
}

/**
 * Give up: plays out the rest of the solution and marks it failed. Returns
 * the moves played so the UI can animate them one by one.
 */
export function revealSolution(s: SessionState): { state: SessionState; moves: Move[] } {
  if (s.phase === 'solved' || s.phase === 'failedReveal') return { state: s, moves: [] };
  const chess = new Chess(s.fen);
  const moves: Move[] = [];
  for (let i = s.ply; i < s.puzzle.solution.length; i++) {
    const m = applyUci(chess, s.puzzle.solution[i]!);
    if (!m) break;
    moves.push(m);
  }
  const last = moves[moves.length - 1];
  return {
    state: {
      ...s,
      fen: chess.fen(),
      ply: s.puzzle.solution.length,
      history: [...s.history, ...moves],
      lastMove: last ? { from: last.from, to: last.to } : s.lastMove,
      phase: 'failedReveal',
      failed: true,
      revealed: true,
      hintLevel: 0,
    },
    moves,
  };
}

export type Outcome = 'solved' | 'solvedWithHelp' | 'failed';

/**
 * Result used for rating and statistics. Only a clean first-try solve is
 * "solved"; hints downgrade it; any mistake or reveal is "failed".
 */
export function outcome(s: SessionState): Outcome {
  if (s.failed) return 'failed';
  if (s.hintsUsed > 0) return 'solvedWithHelp';
  return 'solved';
}

export function isFinished(s: SessionState): boolean {
  return s.phase === 'solved' || s.phase === 'failedReveal';
}

/** Legal destination squares for a piece in the current position. */
export function legalTargets(fen: string, from: Square): Square[] {
  const chess = new Chess(fen);
  return chess.moves({ square: from, verbose: true }).map((m) => m.to);
}

/** Positions for stepping through a finished puzzle (index 0 = start). */
export function replayFens(s: SessionState): string[] {
  const chess = new Chess(s.puzzle.startFen);
  const fens = [chess.fen()];
  for (const m of s.history) {
    chess.move({ from: m.from, to: m.to, promotion: m.promotion });
    fens.push(chess.fen());
  }
  return fens;
}
