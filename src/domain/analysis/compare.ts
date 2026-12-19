import type { PieceSymbol } from 'chess.js';
import { Chess } from 'chess.js';

import { parseUci, type Color } from '../puzzle';
import { materialChange, type MaterialChange } from './material';
import { playLine, type LineMove } from './position';
import { compareFor, matesFor, opposite, winChance, type WhiteScore } from './score';

/** One engine line in White-relative terms, with moves validated by chess.js. */
export interface AnalysisLine {
  score: WhiteScore;
  depth: number;
  moves: LineMove[];
}

/** Everything known about one candidate move. The line starts with the move itself. */
export interface Candidate {
  move: LineMove;
  score: WhiteScore;
  depth: number;
  line: LineMove[];
  /** The opponent's strongest response, or null when the move ends the game. */
  reply: LineMove | null;
  captured: PieceSymbol | null;
  material: MaterialChange;
}

/**
 * How the attempt compares with the solution, judged by winning chances.
 * - comparable: no meaningful difference. Lichess expects one move, but the
 *   engine sees this one as about as good.
 * - slower: still winning, but the solution forces mate (sooner).
 */
export type Verdict = 'comparable' | 'slower' | 'weaker' | 'muchWeaker';

export interface Comparison {
  fen: string;
  player: Color;
  attempt: Candidate | null;
  solution: Candidate;
  /** The engine's first choice, only when it is neither of the two and scores better than the solution. */
  best: Candidate | null;
  /** Value of the position before the move, with best play. */
  before: WhiteScore;
  verdict: Verdict | null;
  /** The shallowest candidate. All candidates come from one search, so depths match. */
  depth: number;
  preliminary: boolean;
}

/** Differences in winning chances (percentage points). */
const COMPARABLE = 5;
const MUCH = 20;

function candidate(fen: string, player: Color, l: AnalysisLine): Candidate {
  const move = l.moves[0]!;
  const { from, to } = parseUci(move.uci);
  const captured =
    new Chess(fen).moves({ square: from, verbose: true }).find((m) => m.to === to && m.san === move.san)?.captured ??
    null;
  return {
    move,
    score: l.score,
    depth: l.depth,
    line: l.moves,
    reply: l.moves[1] ?? null,
    captured,
    material: materialChange(
      fen,
      l.moves.map((m) => m.uci),
      player,
    ),
  };
}

export function judge(attempt: WhiteScore, solution: WhiteScore, player: Color): Verdict {
  const gap = winChance(solution, player) - winChance(attempt, player);
  if (gap > MUCH) return 'muchWeaker';
  const mate = matesFor(solution, player);
  const own = matesFor(attempt, player);
  if (mate !== null && (own === null || own > mate)) return gap > COMPARABLE ? 'weaker' : 'slower';
  return gap > COMPARABLE ? 'weaker' : 'comparable';
}

/**
 * Builds the comparison from the lines of one search restricted to the
 * candidate moves. Returns null until both moves have a line.
 */
export function buildComparison(input: {
  fen: string;
  attempt: string | null;
  solution: string;
  lines: AnalysisLine[];
  complete: boolean;
  trustedDepth: number;
}): Comparison | null {
  const { fen, attempt, solution, lines, complete, trustedDepth } = input;
  const player = new Chess(fen).turn();
  const usable = lines.filter((l) => l.moves.length > 0);
  // Compare normalised moves: the solution may be written king-takes-rook.
  const uci = (u: string) => playLine(fen, [u])[0]?.uci;
  const find = (u: string) => usable.find((l) => l.moves[0]!.uci === uci(u));
  const sol = find(solution);
  const att = attempt ? find(attempt) : undefined;
  if (!sol || (attempt && !att)) return null;
  const top = usable.reduce((a, b) => (compareFor(b.score, a.score, player) > 0 ? b : a));
  const depth = Math.min(...usable.map((l) => l.depth));
  // A forced mate is proven by the search that found it; other scores need depth.
  const conclusive = usable.every((l) => l.depth >= trustedDepth || l.score.kind === 'mate' || l.moves.length === 1);
  return {
    fen,
    player,
    attempt: att ? candidate(fen, player, att) : null,
    solution: candidate(fen, player, sol),
    best: top !== sol && top !== att ? candidate(fen, player, top) : null,
    before: top.score,
    verdict: att ? judge(att.score, sol.score, player) : null,
    depth,
    preliminary: !complete || !conclusive,
  };
}

/** Mate in n for the opponent after this candidate, or null. */
export const allowsMate = (c: Candidate, player: Color): number | null => matesFor(c.score, opposite(player));
