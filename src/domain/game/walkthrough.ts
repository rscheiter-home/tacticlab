import { back, currentNode, goTo, play, playMoves, toEnd, type MoveTree } from '../analysis/moveTree';
import type { Color } from '../puzzle';
import { isError, isSignificant } from './classify';
import type { MoveReview, ReviewTree } from './review';

/**
 * The game review as one walk through the game. At any time the user is either
 * looking at one move of the game (its position before or after the move) or
 * exploring a variation, and Return to Game goes back to exactly where they left.
 */

/** Why the user left the game: to see the better move, to see the move refuted, or on their own. */
export type ExploreReason = 'better' | 'refutation' | 'own';

export interface Exploration {
  /** Game position the variation starts from. */
  from: number;
  reason: ExploreReason;
  /** What was on the board when the user left the game. */
  origin: { node: number; before: boolean };
}

export interface Walk {
  review: ReviewTree;
  /** In the game: the move under review is the next one, not the last one. */
  before: boolean;
  /**
   * Set while exploring. Explicit rather than derived from the node, because a
   * refutation starts with moves that may also be the moves of the game.
   */
  exploring: Exploration | null;
}

export interface Subject {
  /** Index of the move under review. */
  ply: number;
  board: 'before' | 'after';
}

const put = (w: Walk, tree: MoveTree, over: Partial<Walk> = {}): Walk => ({
  ...w,
  review: { ...w.review, tree },
  ...over,
});

export const startWalk = (review: ReviewTree): Walk => ({ review, before: false, exploring: null });

/** The move of the game under review, or null at the start and in a variation. */
export function subject(w: Walk): Subject | null {
  const id = w.review.tree.current;
  if (w.exploring) return null;
  if (w.before && id < w.review.length) return { ply: id, board: 'before' };
  return id > 0 ? { ply: id - 1, board: 'after' } : null;
}

/** Shows a position of the game: the move that led to it is under review. */
export const showPosition = (w: Walk, node: number): Walk =>
  put(w, goTo(w.review.tree, Math.max(0, Math.min(node, w.review.length))), { before: false, exploring: null });

/** Shows the position in which a move of the game was played, with that move under review. */
export const showBefore = (w: Walk, ply: number): Walk => ({ ...showPosition(w, ply), before: true });

/** Forward follows the game, or the variation while exploring. Null at the end. */
export function stepForward(w: Walk): Walk | null {
  const { tree, length } = w.review;
  if (!w.exploring) return tree.current < length ? showPosition(w, tree.current + 1) : null;
  const next = currentNode(tree).next;
  return next === null ? null : put(w, goTo(tree, next));
}

/** Null at the start of the game, and at the start of the variation while exploring. */
export function stepBack(w: Walk): Walk | null {
  const { tree } = w.review;
  if (!w.exploring) return tree.current > 0 ? showPosition(w, tree.current - 1) : null;
  return tree.current === w.exploring.from ? null : put(w, back(tree));
}

export const jumpToStart = (w: Walk): Walk =>
  w.exploring ? put(w, goTo(w.review.tree, w.exploring.from)) : showPosition(w, 0);

export const jumpToEnd = (w: Walk): Walk =>
  w.exploring ? put(w, toEnd(w.review.tree)) : showPosition(w, w.review.length);

/**
 * Adds a line from a position and shows it after `plies` moves; Forward then
 * follows it. Continues the current exploration if the line starts on the
 * board, otherwise starts one. Null if no move could be played.
 */
export function explore(w: Walk, from: number, ucis: string[], plies: number, reason: ExploreReason): Walk | null {
  const { tree } = w.review;
  const full = playMoves(tree, from, ucis);
  const ids: number[] = [];
  for (let n = currentNode(full); n.id !== from; n = full.nodes[n.parent!]!) ids.unshift(n.id);
  const target = ids[Math.min(plies, ids.length) - 1];
  if (target === undefined) return null;
  const continues = w.exploring && from === tree.current;
  const origin = w.exploring?.origin ?? { node: tree.current, before: w.before };
  return put(w, goTo(full, target), { exploring: continues ? w.exploring : { from, reason, origin } });
}

/** Opens an explored line again. Return to Game still goes to where the game was left. */
export function openLine(w: Walk, node: number, from: number): Walk {
  const origin = w.exploring?.origin ?? { node: w.review.tree.current, before: w.before };
  return put(w, goTo(w.review.tree, node), { exploring: { from, reason: 'own', origin } });
}

/** A move made on the board. The game's own move steps forward in the game; any other one starts a variation. */
export function tryMove(w: Walk, uci: string): Walk | null {
  const { tree, length } = w.review;
  const next = play(tree, uci);
  if (!next) return null;
  if (w.exploring) return put(w, next);
  if (next.current <= length) return showPosition(w, next.current);
  return put(w, next, {
    exploring: { from: tree.current, reason: 'own', origin: { node: tree.current, before: w.before } },
  });
}

/** Back to the exact position and move that were under review. */
export function returnToGame(w: Walk): Walk {
  if (!w.exploring) return w;
  const { node, before } = w.exploring.origin;
  return { ...showPosition(w, node), before };
}

/** Node ids of the explored line: from its first move, through the current one, to where Forward ends. */
export function currentLine(w: Walk): number[] {
  if (!w.exploring) return [];
  const { tree } = w.review;
  const ids: number[] = [];
  for (let n = currentNode(tree); n.id !== w.exploring.from; n = tree.nodes[n.parent!]!) ids.unshift(n.id);
  for (let n = currentNode(tree).next; n !== null; n = tree.nodes[n]!.next) ids.push(n);
  return ids;
}

/** Every line explored so far, by its last position, with the game position where it leaves the game. */
export function exploredLines(r: ReviewTree): { from: number; nodes: number[] }[] {
  return r.tree.nodes
    .filter((n) => n.id > r.length && n.children.length === 0)
    .map((leaf) => {
      const nodes: number[] = [];
      let n = leaf;
      for (; n.id > r.length; n = r.tree.nodes[n.parent!]!) nodes.unshift(n.id);
      return { from: n.id, nodes };
    })
    .sort((a, b) => a.from - b.from);
}

/**
 * Stops of the mistake navigation, in game order: both players unless `side`
 * is given. Inaccuracies count only if there is nothing bigger.
 */
export function mistakeStops(reviews: (MoveReview | null)[], side: Color | null): MoveReview[] {
  const errors = reviews.filter((r): r is MoveReview => !!r && isError(r.class) && (!side || r.mover === side));
  const big = errors.filter((r) => isSignificant(r.class));
  return big.length ? big : errors;
}

/** The nearest stops around the move under review, wherever the user is in the game. */
export function aroundStops(stops: MoveReview[], w: Walk): { previous: MoveReview | null; next: MoveReview | null } {
  const ply = subject(w)?.ply ?? -1;
  return {
    previous: stops.filter((m) => m.ply < ply).at(-1) ?? null,
    next: stops.find((m) => m.ply > ply) ?? null,
  };
}

/**
 * Forward that skips everything but the stops: each one before and after its
 * move, then the end of the game. In a variation it follows the variation.
 */
export function forwardToStop(stops: MoveReview[], w: Walk): Walk | null {
  if (w.exploring) return stepForward(w);
  const at = subject(w);
  if (at?.board === 'before' && stops.some((m) => m.ply === at.ply)) return showPosition(w, at.ply + 1);
  const { next } = aroundStops(stops, w);
  if (next) return showBefore(w, next.ply);
  return at?.board === 'after' && at.ply === w.review.length - 1 ? null : jumpToEnd(w);
}

/** The same way back, to the start of the game. */
export function backToStop(stops: MoveReview[], w: Walk): Walk | null {
  if (w.exploring) return stepBack(w);
  const at = subject(w);
  if (!at) return null;
  if (at.board === 'after' && stops.some((m) => m.ply === at.ply)) return showBefore(w, at.ply);
  const { previous } = aroundStops(stops, w);
  return showPosition(w, previous ? previous.ply + 1 : 0);
}
