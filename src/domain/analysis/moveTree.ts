import { Chess, type Square } from 'chess.js';

import { applyUci } from '../puzzle';
import { toLineMove, type LineMove } from './position';

/**
 * Immutable tree of explored moves. Playing a different move from an earlier
 * position adds a branch; nothing is ever removed, so the player's original
 * attempt and every line they explored stay available.
 */

export type NodeTag = 'attempt' | 'solution';

export interface TreeNode {
  id: number;
  parent: number | null;
  children: number[];
  /** Child to follow when stepping forward: the one visited last. */
  next: number | null;
  move: LineMove | null; // null at the root
  fen: string;
  tag: NodeTag | null;
}

export interface MoveTree {
  nodes: readonly TreeNode[]; // index = id
  current: number;
  rootLastMove: { from: Square; to: Square } | null;
}

export const ROOT = 0;

export function createTree(fen: string, rootLastMove: MoveTree['rootLastMove'] = null): MoveTree {
  return {
    nodes: [{ id: ROOT, parent: null, children: [], next: null, move: null, fen: new Chess(fen).fen(), tag: null }],
    current: ROOT,
    rootLastMove,
  };
}

export const currentNode = (t: MoveTree): TreeNode => t.nodes[t.current]!;

function update(t: MoveTree, id: number, patch: Partial<TreeNode>): MoveTree {
  return { ...t, nodes: t.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) };
}

/** Moves to a node and makes every step on the way the one "forward" follows. */
export function goTo(t: MoveTree, id: number): MoveTree {
  if (!t.nodes[id]) return t;
  let out: MoveTree = { ...t, current: id };
  for (let n = t.nodes[id]!; n.parent !== null; n = t.nodes[n.parent]!) {
    if (t.nodes[n.parent]!.next !== n.id) out = update(out, n.parent, { next: n.id });
  }
  return out;
}

/** Plays a move from the current position: follows an existing branch or adds one. Null if illegal. */
export function play(t: MoveTree, uci: string, tag: NodeTag | null = null): MoveTree | null {
  const from = currentNode(t);
  const m = applyUci(new Chess(from.fen), uci);
  if (!m) return null;
  const move = toLineMove(m);
  const existing = from.children.map((c) => t.nodes[c]!).find((n) => n.move!.uci === move.uci);
  if (existing) {
    const moved = goTo(t, existing.id);
    return tag && !existing.tag ? update(moved, existing.id, { tag }) : moved;
  }
  const id = t.nodes.length;
  const node: TreeNode = { id, parent: from.id, children: [], next: null, move, fen: move.fen, tag };
  const withChild = update(t, from.id, { children: [...from.children, id], next: id });
  return { ...withChild, nodes: [...withChild.nodes, node], current: id };
}

/** Adds a whole line from a node and goes to its end (or stops at an illegal move). */
export function playMoves(t: MoveTree, from: number, ucis: string[], tag: NodeTag | null = null): MoveTree {
  let out = goTo(t, from);
  for (const u of ucis) {
    const next = play(out, u, tag);
    if (!next) break;
    out = next;
  }
  return out;
}

export function back(t: MoveTree): MoveTree {
  const p = currentNode(t).parent;
  return p === null ? t : { ...t, current: p };
}

export function forward(t: MoveTree): MoveTree {
  const n = currentNode(t).next;
  return n === null ? t : { ...t, current: n };
}

export const toStart = (t: MoveTree): MoveTree => ({ ...t, current: ROOT });

export function toEnd(t: MoveTree): MoveTree {
  let n = currentNode(t);
  while (n.next !== null) n = t.nodes[n.next]!;
  return { ...t, current: n.id };
}

/** Node ids from the root to `id`, inclusive. */
export function pathTo(t: MoveTree, id: number = t.current): number[] {
  const out: number[] = [];
  for (let n: TreeNode | undefined = t.nodes[id]; n; n = n.parent === null ? undefined : t.nodes[n.parent]) {
    out.unshift(n.id);
  }
  return out;
}

/** UCI moves from the root to `id`. */
export function movesTo(t: MoveTree, id: number = t.current): string[] {
  return pathTo(t, id)
    .slice(1)
    .map((i) => t.nodes[i]!.move!.uci);
}

export type TreeToken =
  { type: 'move'; id: number; text: string; tag: NodeTag | null; depth: number } | { type: 'open' | 'close' };

/** The tree as PGN-like tokens: the first child continues the line, the others become variations. */
export function treeTokens(t: MoveTree): TreeToken[] {
  const out: TreeToken[] = [];
  const emit = (id: number, depth: number, forceNumber: boolean) => {
    const n = t.nodes[id]!;
    const [, turn, , , , full] = t.nodes[n.parent!]!.fen.split(' ');
    const prefix = turn === 'w' ? `${full}. ` : forceNumber ? `${full}... ` : '';
    out.push({ type: 'move', id, text: prefix + n.move!.san, tag: n.tag, depth });
  };
  const walk = (parent: number, depth: number, forceNumber: boolean) => {
    const [main, ...others] = t.nodes[parent]!.children;
    if (main === undefined) return;
    emit(main, depth, forceNumber);
    for (const o of others) {
      out.push({ type: 'open' });
      emit(o, depth + 1, true);
      walk(o, depth + 1, false);
      out.push({ type: 'close' });
    }
    walk(main, depth, others.length > 0);
  };
  walk(ROOT, 0, true);
  return out;
}
