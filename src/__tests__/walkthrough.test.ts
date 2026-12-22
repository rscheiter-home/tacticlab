import { currentNode, play, treeTokens } from '../domain/analysis/moveTree';
import type { MoveClass } from '../domain/game/classify';
import { START_FEN } from '../domain/game/game';
import { reviewTree, type MoveReview } from '../domain/game/review';
import {
  aroundStops,
  backToStop,
  currentLine,
  explore,
  exploredLines,
  forwardToStop,
  jumpToEnd,
  jumpToStart,
  mistakeStops,
  openLine,
  returnToGame,
  showBefore,
  showPosition,
  startWalk,
  stepBack,
  stepForward,
  subject,
  tryMove,
  type Walk,
} from '../domain/game/walkthrough';

const GAME = 'e2e4 e7e5 d1h5 g8f6 h5e5 f8e7'.split(' ');
const start = () => showPosition(startWalk(reviewTree(START_FEN, GAME)), 0);
const node = (w: Walk) => w.review.tree.current;
const game = (w: Walk) => w.review.tree.nodes.slice(1, GAME.length + 1).map((n) => n.move!.uci);
const sans = (w: Walk) => currentLine(w).map((id) => w.review.tree.nodes[id]!.move!.san);

describe('which move is under review', () => {
  it('names the move that led to the position, and nothing at the start', () => {
    expect(subject(start())).toBeNull();
    expect(subject(showPosition(start(), 4))).toEqual({ ply: 3, board: 'after' });
  });

  it('names the upcoming move when a mistake is opened, not the previous one', () => {
    const w = showBefore(start(), 3);
    expect(node(w)).toBe(3);
    expect(subject(w)).toEqual({ ply: 3, board: 'before' });
    // Forward plays that same move and stays with it, then the walk goes on.
    const after = stepForward(w)!;
    expect(subject(after)).toEqual({ ply: 3, board: 'after' });
    expect(subject(stepForward(after)!)).toEqual({ ply: 4, board: 'after' });
    expect(subject(stepBack(w)!)).toEqual({ ply: 1, board: 'after' });
  });

  it('stops at both ends of the game', () => {
    expect(stepBack(start())).toBeNull();
    const end = jumpToEnd(start());
    expect([node(end), stepForward(end)]).toEqual([GAME.length, null]);
    expect(node(jumpToStart(end))).toBe(0);
  });
});

describe('exploring and returning', () => {
  it.each([
    ['before the move', showBefore(start(), 3)],
    ['after the move', showPosition(start(), 4)],
  ])('returns to the exact position it was opened from: %s', (_, origin) => {
    let w = explore(origin, 3, ['b8c6', 'f1c4', 'g7g6'], 1, 'better')!;
    expect(w.exploring).toMatchObject({ from: 3, reason: 'better' });
    expect(subject(w)).toBeNull(); // the text about the mistake must give way
    expect(sans(w)).toEqual(['Nc6', 'Bc4', 'g6']);
    w = stepForward(w)!;
    w = tryMove(w, 'd8f6')!; // branch inside the variation
    expect(w.exploring!.from).toBe(3);
    expect(sans(w)).toEqual(['Nc6', 'Bc4', 'Qf6']);
    const back = returnToGame(w);
    expect([node(back), subject(back), back.exploring]).toEqual([node(origin), subject(origin), null]);
    expect(game(back)).toEqual(GAME);
    // Forward follows the game again, not the variation.
    expect(node(stepForward(back)!)).toBe(node(origin) + 1);
  });

  it('treats a refutation as a variation even where it repeats the moves of the game', () => {
    const w = explore(showBefore(start(), 3), 3, ['g8f6', 'h5e5', 'd8e7'], 2, 'refutation')!;
    expect(node(w)).toBe(5); // the same node as in the game
    expect(w.exploring).not.toBeNull();
    expect(subject(w)).toBeNull();
    expect(sans(w)).toEqual(['Nf6', 'Qxe5+', 'Qe7']);
    expect(currentNode(stepForward(w)!.review.tree).move!.san).toBe('Qe7');
    expect(subject(returnToGame(w))).toEqual({ ply: 3, board: 'before' });
  });

  it('keeps Back and Start inside the variation', () => {
    const w = explore(showBefore(start(), 3), 3, ['b8c6', 'f1c4'], 2, 'better')!;
    const first = jumpToStart(w);
    expect([node(first), first.exploring !== null, stepBack(first)]).toEqual([3, true, null]);
    expect(node(jumpToEnd(first))).toBe(node(w));
  });

  it("follows the game when the game's own move is played on the board", () => {
    const w = tryMove(showBefore(start(), 3), 'g8f6')!;
    expect(w.exploring).toBeNull();
    expect(subject(w)).toEqual({ ply: 3, board: 'after' });
    expect(tryMove(start(), 'e2e5')).toBeNull();
  });

  it('explores beyond the end of the game without extending it', () => {
    const w = tryMove(jumpToEnd(start()), 'e5e7')!;
    expect(w.exploring!.from).toBe(GAME.length);
    expect(w.review.length).toBe(GAME.length);
    expect(exploredLines(w.review)).toEqual([{ from: 6, nodes: [7] }]);
  });

  it('lists explored lines apart from the game and opens them again', () => {
    let w = explore(start(), 2, ['g1f3', 'b8c6'], 2, 'own')!;
    w = explore(returnToGame(w), 3, ['b8c6'], 1, 'better')!;
    const lines = exploredLines(w.review);
    expect(lines.map((l) => [l.from, l.nodes.length])).toEqual([
      [2, 2],
      [3, 1],
    ]);
    const opened = openLine(showPosition(w, 5), lines[0]!.nodes[0]!, lines[0]!.from);
    expect(sans(opened)).toEqual(['Nf3', 'Nc6']);
    expect(node(returnToGame(opened))).toBe(5);
    const main = treeTokens(w.review.tree).filter((k) => k.type === 'move' && k.depth === 0);
    expect(main).toHaveLength(GAME.length);
  });

  it('ignores an illegal line', () => {
    expect(explore(start(), 0, ['e2e5'], 1, 'own')).toBeNull();
    expect(play(start().review.tree, 'e2e5')).toBeNull();
  });
});

describe('mistake navigation', () => {
  const review = (ply: number, cls: MoveClass): MoveReview => ({
    ply,
    mover: ply % 2 ? 'b' : 'w',
    class: cls,
    loss: 0,
    before: { kind: 'cp', cp: 0 },
    after: { kind: 'cp', cp: 0 },
    best: null,
    preliminary: false,
  });
  const reviews = [
    review(0, 'best'),
    review(1, 'inaccuracy'),
    review(2, 'mistake'),
    review(3, 'blunder'),
    review(4, 'good'),
    review(5, 'missedWin'),
  ];

  it("includes both players' mistakes in game order, or one side's on request", () => {
    expect(mistakeStops(reviews, null).map((m) => m.ply)).toEqual([2, 3, 5]);
    expect(mistakeStops(reviews, 'b').map((m) => m.ply)).toEqual([3, 5]);
    expect(mistakeStops(reviews, 'w').map((m) => m.ply)).toEqual([2]);
    expect(mistakeStops([reviews[1]!, null], null).map((m) => m.ply)).toEqual([1]); // nothing bigger
  });

  it('continues from wherever the user is', () => {
    const stops = mistakeStops(reviews, null);
    const at = (w: Walk) => {
      const { previous, next } = aroundStops(stops, w);
      return [previous?.ply ?? null, next?.ply ?? null];
    };
    expect(at(start())).toEqual([null, 2]);
    expect(at(showBefore(start(), 3))).toEqual([2, 5]);
    expect(at(showPosition(start(), 4))).toEqual([2, 5]); // the same move, after it was played
    expect(at(showPosition(start(), 5))).toEqual([3, 5]);
    expect(at(showPosition(start(), 6))).toEqual([3, null]);
  });

  it('walks only through the stops, each before and after its move, and the same way back', () => {
    const stops = mistakeStops(reviews, 'b'); // plies 3 and 5
    const places = (w: Walk, step: (w: Walk) => Walk | null) => {
      const out: string[] = [];
      for (let n = step(w); n; n = step(n)) {
        const at = subject(n);
        out.push(at ? `${at.board} ${at.ply}` : 'start');
      }
      return out;
    };
    const forward = (w: Walk) => forwardToStop(stops, w);
    const backward = (w: Walk) => backToStop(stops, w);
    expect(places(start(), forward)).toEqual(['before 3', 'after 3', 'before 5', 'after 5']);
    expect(places(jumpToEnd(start()), backward)).toEqual(['before 5', 'after 3', 'before 3', 'start']);
    // From a move that is not a stop, and past the last stop to the end of the game.
    expect(places(showPosition(start(), 2), forward)[0]).toBe('before 3');
    expect(places(start(), (w) => forwardToStop(stops.slice(0, 1), w))).toEqual(['before 3', 'after 3', 'after 5']);
  });

  it('still steps move by move inside a variation', () => {
    const w = explore(showBefore(start(), 3), 3, ['g7g6', 'h5e5'], 1, 'better')!;
    expect(sans(forwardToStop([], w)!)).toEqual(sans(w));
    expect(node(forwardToStop([], w)!)).toBe(node(stepForward(w)!));
    expect(node(backToStop([], w)!)).toBe(3);
  });
});
