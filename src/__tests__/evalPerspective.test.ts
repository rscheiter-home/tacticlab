import { Chess } from 'chess.js';

import { buildComparison } from '../domain/analysis/compare';
import { explain } from '../domain/analysis/explain';
import { playLine } from '../domain/analysis/position';
import { alreadyWorse, evalView, standing } from '../domain/analysis/perspective';
import { formatScore, type WhiteScore } from '../domain/analysis/score';
import { classify, moveLoss } from '../domain/game/classify';
import { Analyzer, type AnalysisCache, type CacheEntry } from '../engine/Analyzer';
import type { EngineService, SearchHandle, SearchRequest, SearchResult } from '../engine/EngineService';

const cp = (n: number): WhiteScore => ({ kind: 'cp', cp: n });

/** Black to move throws away a winning advantage: -3.00 before, -0.62 after (White's point of view). */
const FEN = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
const comparison = () =>
  buildComparison({
    fen: FEN,
    attempt: 'a7a6',
    solution: 'g8f6',
    lines: [
      { score: cp(-300), depth: 16, moves: playLine(FEN, ['g8f6', 'b1c3']) },
      { score: cp(-62), depth: 16, moves: playLine(FEN, ['a7a6', 'g1f3']) },
    ],
    complete: true,
    trustedDepth: 14,
  })!;

describe('evaluation perspective in game review', () => {
  it.each([
    ['player', '+0.62', '-0.62'],
    ['white', '-0.62', '+0.62'],
  ] as const)('quotes the same number in the explanation as on the board (%s)', (perspective, shown, never) => {
    const f = comparison();
    const view = evalView(perspective, 'b').color;
    const text = explain(f, { context: 'game', view })
      .map((e) => e.text)
      .join(' ');
    expect(formatScore(f.attempt!.score, view)).toBe(shown);
    expect(text).toContain(shown);
    expect(text).not.toContain(never);
  });

  it('speaks about the side, not "you", when the opponent made the mistake', () => {
    const text = explain(comparison(), { context: 'game', voice: 'they', view: 'w' })
      .map((e) => e.text)
      .join(' ');
    expect(text).not.toMatch(/\byour?\b/i);
    const hanging = 'rnb1kbnr/pppp1ppp/8/4p1q1/4P3/3P1N2/PPP2PPP/RNBQKB1R b KQkq - 0 4';
    const queen = buildComparison({
      fen: hanging,
      attempt: 'a7a6',
      solution: 'g5d8',
      lines: [
        { score: cp(40), depth: 16, moves: playLine(hanging, ['g5d8', 'b1c3']) },
        { score: cp(900), depth: 16, moves: playLine(hanging, ['a7a6', 'f3g5', 'h7h6', 'g5f3']) },
      ],
      complete: true,
      trustedDepth: 14,
    })!;
    const kind = (voice: 'you' | 'they') =>
      explain(queen, { context: 'game', voice, view: 'b' }).find((e) => e.kind === 'materialLoss')!.text;
    expect(kind('they')).toContain('Black loses the queen');
    expect(kind('you')).toContain('you lose your queen');
  });

  it('follows the setting in puzzle analysis, and says whose numbers they are', () => {
    const text = (view: 'w' | 'b') =>
      explain(comparison(), { view })
        .map((e) => e.text)
        .join(' ');
    expect(text('b')).toContain('from +3.00 to +0.62 for you');
    expect(text('w')).toContain("from -3.00 to -0.62, White's view");
  });

  it("judges quality from the mover's side while showing White's score", () => {
    const [best, played] = [cp(-300), cp(-62)];
    expect(classify(best, played, 'b', false)).toBe('mistake');
    expect(moveLoss(best, played, 'b')).toBeGreaterThan(0);
    expect(moveLoss(best, played, 'w')).toBe(0);
  });
});

describe('displayed perspective', () => {
  const mateForBlack: WhiteScore = { kind: 'mate', winner: 'b', moves: 3 };

  it("shows a plus when the player is better, or White's score on request", () => {
    expect(formatScore(cp(-120), evalView('player', 'b').color)).toBe('+1.20');
    expect(formatScore(cp(-120), evalView('player', 'w').color)).toBe('-1.20');
    expect(formatScore(cp(-120), evalView('white', 'b').color)).toBe('-1.20');
    expect(formatScore(mateForBlack, evalView('player', 'b').color)).toBe('M3');
    expect(formatScore(mateForBlack, evalView('white', 'b').color)).toBe('-M3');
  });

  it("uses White's view when no side is selected, and labels the numbers", () => {
    expect(evalView('player', null)).toEqual({ color: 'w', reader: null, label: "White's view" });
    expect(evalView('player', 'b').label).toBe('for you');
    expect(evalView('white', 'b')).toEqual({ color: 'w', reader: 'b', label: "White's view" });
  });

  it('describes the position in words that do not depend on the sign shown', () => {
    expect(standing(cp(-120), 'b')).toBe('you are slightly better');
    expect(standing(cp(305), 'b')).toBe('you are losing');
    expect(standing(cp(-200), null)).toBe('Black is clearly better');
    expect(standing(cp(200), null)).toBe('White is clearly better');
    expect(standing(cp(10), 'w')).toBe('about equal');
    expect(standing(mateForBlack, null)).toBe('Black is winning');
    expect(standing({ kind: 'mate', winner: 'b', moves: 0 }, 'w')).toBe('you lost');
    expect(standing({ kind: 'mate', winner: 'b', moves: 0 }, null)).toBe('Black won');
  });

  it('separates a good move from a bad position', () => {
    // Black is lost and plays the best move: the class is "best", the evaluation stays negative.
    const [before, after] = [cp(420), cp(430)];
    expect(classify(before, after, 'b', true)).toBe('best');
    expect(formatScore(after, evalView('player', 'b').color)).toBe('-4.30');
    expect(alreadyWorse(before, after, 'b', 'b')).toBe('You were already losing before this move.');
    expect(alreadyWorse(before, after, 'b', 'w')).toBe('Black was already losing before this move.');
    expect(alreadyWorse(cp(0), cp(10), 'b', 'b')).toBeNull();
    expect(alreadyWorse(before, after, 'w', 'w')).toBeNull();
  });
});

describe('live, cached and stored evaluations share one convention', () => {
  /** Answers every search with the same score for the side to move, when told to. */
  class ScriptedEngine {
    pending: { req: SearchRequest; finish: () => void }[] = [];
    search(req: SearchRequest): SearchHandle {
      let finish!: () => void;
      const result = new Promise<SearchResult>((resolve) => {
        const move = req.fen.split(' ')[1] === 'w' ? 'g1f3' : 'g8f6';
        const line = { depth: 16, multipv: 1, score: { kind: 'cp' as const, value: 62 }, pv: [move] };
        finish = () => resolve({ lines: [line], bestMove: move, depth: 16, elapsedMs: 1 });
      });
      this.pending.push({ req, finish });
      return { result, cancel: () => undefined };
    }
  }
  const make = (cache: AnalysisCache | null) => {
    const engine = new ScriptedEngine();
    return { engine, analyzer: new Analyzer(engine as unknown as EngineService, cache) };
  };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const WHITE = FEN.replace(' b ', ' w ');

  it('gives a Black-to-move position the same sign live, from memory and from the stored cache', async () => {
    const rows = new Map<string, CacheEntry>();
    const cache: AnalysisCache = {
      get: async (k) => rows.get(k) ?? null,
      set: async (k, e) => void rows.set(k, JSON.parse(JSON.stringify(e)) as CacheEntry),
    };
    const a = make(cache);
    const live = a.analyzer.analyze({ rootFen: FEN });
    await tick();
    a.engine.pending[0]!.finish();
    expect((await live.result).lines[0]!.score).toEqual(cp(-62));
    expect(a.analyzer.peek({ rootFen: FEN })!.lines[0]!.score).toEqual(cp(-62));
    const b = make(cache); // the next launch of the app
    const stored = await b.analyzer.analyze({ rootFen: FEN }).result;
    expect(stored).toMatchObject({ cached: true });
    expect(stored.lines[0]!.score).toEqual(cp(-62));
    expect(b.engine.pending).toHaveLength(0);
  });

  it('never gives a late result to another position', async () => {
    const { engine, analyzer } = make(null);
    const black = analyzer.analyze({ rootFen: FEN });
    const white = analyzer.analyze({ rootFen: WHITE });
    await tick();
    engine.pending[1]!.finish(); // out of order
    expect((await white.result).lines[0]!.score).toEqual(cp(62));
    expect(analyzer.peek({ rootFen: FEN })).toBeNull();
    engine.pending[0]!.finish();
    expect(await black.result).toMatchObject({ fen: new Chess(FEN).fen(), lines: [{ score: cp(-62) }] });
    expect(analyzer.peek({ rootFen: WHITE })!.lines[0]!.score).toEqual(cp(62));
  });
});
