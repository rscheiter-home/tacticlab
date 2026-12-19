import { Chess } from 'chess.js';

import { buildComparison, type Comparison } from '../analysis/compare';
import { createTree, play, ROOT, type MoveTree } from '../analysis/moveTree';
import { playLine } from '../analysis/position';
import { winChance, type WhiteScore } from '../analysis/score';
import type { Color } from '../puzzle';
import { classify, gameAccuracy, isError, isSignificant, moveLoss, type MoveClass } from './classify';
import { positionKey } from './openings';

/**
 * Game review: turns stored engine results into judgements, and places the
 * game in a move tree where variations can be explored without touching it.
 */

/** First pass: one short search per position. */
export interface ScanEntry {
  /** White's point of view. */
  score: WhiteScore;
  /** Engine's first choice here, or null at the end of the game. */
  best: string | null;
  depth: number;
}

/** Second pass: the played move against the best one in a single longer search. */
export interface DeepEntry {
  solution: string;
  attempt: string | null;
  lines: { uci: string[]; score: WhiteScore; depth: number }[];
}

export interface GameAnalysis {
  engineId: string;
  params: { scanMs: number; compareMs: number; version: number };
  /** One per position: moves + 1 when the scan is done. */
  scan: (ScanEntry | null)[];
  /** Index of the move -> comparison. Present for every move the scan found suspicious. */
  deep: Record<number, DeepEntry>;
  complete: boolean;
}

export interface MoveReview {
  ply: number; // index of the move, 0-based
  mover: Color;
  class: MoveClass;
  loss: number;
  /** Value with best play, and after the move that was played. */
  before: WhiteScore;
  after: WhiteScore;
  best: string | null;
  /** Based on the short first pass only. */
  preliminary: boolean;
}

/** Suspicious enough for the second pass. Below the inaccuracy limit, so borderline moves are checked too. */
export const CANDIDATE_LOSS = 4;

const moverAt = (first: Color, i: number): Color => ((i % 2 === 0) === (first === 'w') ? 'w' : 'b');

/** Moves the second pass must look at, worst first, so the most important results come soonest. */
export function deepCandidates(a: GameAnalysis, moves: string[], first: Color): number[] {
  const out: { i: number; loss: number }[] = [];
  for (let i = 0; i < moves.length; i++) {
    const [x, y] = [a.scan[i], a.scan[i + 1]];
    if (!x || !y) continue;
    const loss = moveLoss(x.score, y.score, moverAt(first, i));
    if (loss >= CANDIDATE_LOSS) out.push({ i, loss });
  }
  return out.sort((p, q) => q.loss - p.loss).map((o) => o.i);
}

export function comparisonOf(d: DeepEntry, fenBefore: string, trustedDepth: number): Comparison | null {
  return buildComparison({
    fen: fenBefore,
    attempt: d.attempt,
    solution: d.solution,
    lines: d.lines.map((l) => ({ score: l.score, depth: l.depth, moves: playLine(fenBefore, l.uci) })),
    complete: true,
    trustedDepth,
  });
}

/** Value with best play and value of the played move, from a second-pass entry. */
function deepScores(
  d: DeepEntry,
  played: string,
  mover: Color,
): { best: DeepEntry['lines'][0]; played: WhiteScore } | null {
  const own = d.lines.find((l) => l.uci[0] === played);
  if (!own) return null;
  const rank = (l: DeepEntry['lines'][0]) => winChance(l.score, mover);
  // On equal chances the played move counts as best.
  const best = d.lines.reduce((a, b) => (rank(b) > rank(a) ? b : a), own);
  return { best, played: own.score };
}

/** Judgement of every move analysed so far; null where the scan has not arrived. */
export function reviewMoves(a: GameAnalysis, moves: string[], first: Color): (MoveReview | null)[] {
  return moves.map((uci, i) => {
    const mover = moverAt(first, i);
    const deep = a.deep[i] && deepScores(a.deep[i], uci, mover);
    if (deep) {
      const best = deep.best.uci[0]!;
      return {
        ply: i,
        mover,
        class: classify(deep.best.score, deep.played, mover, best === uci),
        loss: moveLoss(deep.best.score, deep.played, mover),
        before: deep.best.score,
        after: deep.played,
        best,
        preliminary: false,
      };
    }
    const [x, y] = [a.scan[i], a.scan[i + 1]];
    if (!x || !y) return null;
    const isBest = x.best === uci;
    const loss = moveLoss(x.score, y.score, mover);
    // Two separate short searches can disagree a little about the engine's own first choice.
    const clean = isBest && loss < CANDIDATE_LOSS;
    return {
      ply: i,
      mover,
      class: classify(x.score, y.score, mover, clean),
      loss: clean ? 0 : loss,
      before: x.score,
      after: y.score,
      best: x.best,
      preliminary: loss >= CANDIDATE_LOSS,
    };
  });
}

/** Scores for the graph, one per position, refined where the second pass looked. */
export function graphScores(a: GameAnalysis, reviews: (MoveReview | null)[]): (WhiteScore | null)[] {
  return a.scan.map((s, i) => {
    const before = reviews[i];
    if (before && a.deep[i]) return before.before;
    const after = reviews[i - 1];
    if (after && a.deep[i - 1]) return after.after;
    return s?.score ?? null;
  });
}

export interface SideSummary {
  accuracy: number | null;
  counts: Record<MoveClass, number>;
}
export type GameSummary = Record<Color, SideSummary>;

export function summarize(a: GameAnalysis, moves: string[], first: Color): GameSummary {
  const reviews = reviewMoves(a, moves, first);
  const scores = graphScores(a, reviews);
  const done = reviews.filter((r): r is MoveReview => r !== null);
  const chances = scores.filter((s): s is WhiteScore => s !== null).map((s) => winChance(s, 'w'));
  const side = (c: Color): SideSummary => {
    const counts: SideSummary['counts'] = {
      best: 0,
      excellent: 0,
      good: 0,
      inaccuracy: 0,
      mistake: 0,
      blunder: 0,
      missedWin: 0,
      missedMate: 0,
    };
    for (const r of done) if (r.mover === c) counts[r.class]++;
    return {
      accuracy:
        done.length === moves.length
          ? gameAccuracy(
              chances,
              done.map((r) => r.loss),
              c,
              first,
            )
          : null,
      counts,
    };
  };
  return { w: side('w'), b: side('b') };
}

/** The moments that decided the game: the largest losses by either side, in game order. */
export function criticalMoments(reviews: (MoveReview | null)[], max = 6): MoveReview[] {
  return reviews
    .filter((r): r is MoveReview => !!r && isSignificant(r.class))
    .sort((a, b) => b.loss - a.loss)
    .slice(0, max)
    .sort((a, b) => a.ply - b.ply);
}

/** One side's mistakes for the guided review, in game order. Inaccuracies only if there is nothing bigger. */
export function mistakesOf(reviews: (MoveReview | null)[], side: Color | null): MoveReview[] {
  const own = reviews.filter((r): r is MoveReview => !!r && (side === null || r.mover === side));
  const big = own.filter((r) => isSignificant(r.class));
  return big.length ? big : own.filter((r) => isError(r.class));
}

// ------------------------------------------------------------ review tree

/**
 * The game is the main line of an ordinary move tree. Nodes 0 to N are its
 * positions, so any node above N belongs to a variation. The tree only ever
 * grows; the game itself cannot change.
 */
export interface ReviewTree {
  tree: MoveTree;
  /** Number of moves in the game. */
  length: number;
}

export function reviewTree(initialFen: string, moves: string[]): ReviewTree {
  let tree = createTree(initialFen);
  for (const m of moves) {
    const next = play(tree, m);
    if (!next) throw new Error(`Illegal move in game: ${m}`);
    tree = next;
  }
  return { tree, length: moves.length };
}

export const inVariation = (t: ReviewTree, id: number = t.tree.current): boolean => id > t.length;

/** The game position where the current variation began (or the current position itself). */
export function branchPoint(t: ReviewTree, id: number = t.tree.current): number {
  let n = t.tree.nodes[id]!;
  while (n.id > t.length) n = t.tree.nodes[n.parent!]!;
  return n.id;
}

/** Forward follows the game while in it, and the explored line while in a variation. */
export function stepForward(t: ReviewTree): number | null {
  const id = t.tree.current;
  if (id < t.length) return id + 1;
  return id > t.length ? t.tree.nodes[id]!.next : null;
}

/**
 * Shortest history the engine needs for a node: the position after the last
 * capture or pawn move and the moves since. If the position already occurred
 * three times and play went on, the history is left out: the draw was not
 * claimed, so the position is judged on its own.
 */
export function searchRoot(tree: MoveTree, id: number): { rootFen: string; moves: string[] } {
  const moves: string[] = [];
  const key = positionKey(tree.nodes[id]!.fen);
  let seen = 1;
  let n = tree.nodes[id]!;
  while (n.id !== ROOT && !/^[a-h]|x/.test(n.move!.san)) {
    moves.unshift(n.move!.uci);
    n = tree.nodes[n.parent!]!;
    if (positionKey(n.fen) === key) seen++;
  }
  return seen >= 3 ? { rootFen: tree.nodes[id]!.fen, moves: [] } : { rootFen: n.fen, moves };
}

export const firstMover = (fen: string): Color => new Chess(fen).turn();
