import { Chess, type Move, type Square } from 'chess.js';

export type Color = 'w' | 'b';

/** A puzzle exactly as stored in the bundled database (Lichess format). */
export interface PuzzleRecord {
  id: string;
  /** Position BEFORE the opponent's setup move. */
  fen: string;
  /** UCI moves; moves[0] is the opponent's setup move. */
  moves: string[];
  rating: number;
  ratingDeviation: number;
  popularity: number;
  nbPlays: number;
  themes: string[];
  gameUrl: string;
  openingTags: string[];
}

export interface UciMove {
  from: Square;
  to: Square;
  promotion?: 'q' | 'r' | 'b' | 'n';
}

export function parseUci(uci: string): UciMove {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) {
    throw new Error(`Invalid UCI move: ${uci}`);
  }
  const from = uci.slice(0, 2) as Square;
  const to = uci.slice(2, 4) as Square;
  const promo = uci[4] as UciMove['promotion'] | undefined;
  return promo ? { from, to, promotion: promo } : { from, to };
}

export function toUci(m: { from: string; to: string; promotion?: string }): string {
  return `${m.from}${m.to}${m.promotion ?? ''}`;
}

/**
 * Some sources write castling as king-takes-rook (e1h1). Normalise to the
 * standard king-two-squares form (e1g1) that chess.js understands.
 */
export function normalizeCastlingUci(chess: Chess, uci: string): string {
  const m = parseUci(uci);
  const piece = chess.get(m.from);
  const target = chess.get(m.to);
  if (piece?.type === 'k' && target?.type === 'r' && target.color === piece.color) {
    const rank = m.from[1];
    const file = m.to.charCodeAt(0) > m.from.charCodeAt(0) ? 'g' : 'c';
    return `${m.from}${file}${rank}`;
  }
  return uci;
}

/** Apply a UCI move, returning the chess.js Move, or null if illegal. */
export function applyUci(chess: Chess, uci: string): Move | null {
  try {
    const m = parseUci(normalizeCastlingUci(chess, uci));
    return chess.move(m);
  } catch {
    return null;
  }
}

export interface PreparedPuzzle {
  record: PuzzleRecord;
  /** FEN shown to the player (after the setup move). */
  startFen: string;
  /** The opponent's setup move, for "last move" highlighting and animation. */
  setupMove: Move;
  /** Remaining solution after the setup move: player, opponent, player, ... */
  solution: string[];
  playerColor: Color;
}

/**
 * Apply the opponent's setup move (moves[0]) and return the position that
 * the player actually solves. Throws if the record is malformed.
 */
export function preparePuzzle(record: PuzzleRecord): PreparedPuzzle {
  if (record.moves.length < 2) {
    throw new Error(`Puzzle ${record.id} has fewer than two moves`);
  }
  const chess = new Chess(record.fen);
  const setupMove = applyUci(chess, record.moves[0]!);
  if (!setupMove) {
    throw new Error(`Puzzle ${record.id}: illegal setup move ${record.moves[0]}`);
  }
  return {
    record,
    startFen: chess.fen(),
    setupMove,
    solution: record.moves.slice(1),
    playerColor: chess.turn(),
  };
}

/** Number of moves the player has to find. */
export function playerMoveCount(p: PreparedPuzzle): number {
  return Math.ceil(p.solution.length / 2);
}

/**
 * Validate an entire puzzle: every move legal, and if tagged as mate the
 * final position is checkmate. Used by integrity tests and at load time.
 */
export function validatePuzzle(record: PuzzleRecord): string | null {
  let chess: Chess;
  try {
    chess = new Chess(record.fen);
  } catch (e) {
    return `invalid FEN: ${(e as Error).message}`;
  }
  if (record.moves.length < 2) return 'fewer than two moves';
  for (const uci of record.moves) {
    if (!applyUci(chess, uci)) return `illegal move ${uci}`;
  }
  if (record.themes.includes('mate') && !chess.isCheckmate()) {
    return 'tagged mate but final position is not checkmate';
  }
  return null;
}
