import type { PreparedPuzzle } from '../puzzle';
import type { WrongMove } from '../puzzleSession';
import { createTree, goTo, play, playMoves, ROOT, toStart, type MoveTree } from './moveTree';

/** Node ids of the three places analysis can start from. */
export interface AttemptEntry extends WrongMove {
  san: string;
  /** Position immediately before the wrong move. */
  beforeNode: number;
  /** Position immediately after it. */
  afterNode: number;
}

export interface PuzzleTree {
  tree: MoveTree;
  attempts: AttemptEntry[];
  /** Node reached after `ply` solution moves (index 0 = puzzle start). */
  solutionNodes: number[];
}

/** Tree seeded with the solution as the main line and each recorded wrong move as a variation. */
export function puzzleTree(p: PreparedPuzzle, wrongMoves: WrongMove[]): PuzzleTree {
  let tree = createTree(p.startFen, { from: p.setupMove.from, to: p.setupMove.to });
  const solutionNodes = [ROOT];
  for (const uci of p.solution) {
    const next = play(tree, uci, 'solution');
    if (!next) break;
    tree = next;
    solutionNodes.push(tree.current);
  }
  const attempts: AttemptEntry[] = [];
  for (const w of wrongMoves) {
    const beforeNode = solutionNodes[w.ply];
    if (beforeNode === undefined) continue;
    const next = play(goTo(tree, beforeNode), w.uci, 'attempt');
    if (!next) continue; // stored data from another dataset version
    const node = next.nodes[next.current]!;
    if (node.tag !== 'attempt' || attempts.some((a) => a.afterNode === node.id)) continue;
    tree = next;
    attempts.push({ ...w, san: node.move!.san, beforeNode, afterNode: node.id });
  }
  // "Forward" from the start follows the solution, not the last seeded attempt.
  tree = toStart(goTo(tree, solutionNodes[solutionNodes.length - 1]!));
  return { tree, attempts, solutionNodes };
}

export { playMoves };
