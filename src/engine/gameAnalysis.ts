import { comparisonOf, deepCandidates, searchRoot, type GameAnalysis, type ReviewTree } from '../domain/game/review';
import type { Color } from '../domain/puzzle';
import type { Analyzer, Handle } from './Analyzer';
import { EngineCancelled, EngineError } from './EngineService';
import { ANALYSIS, ENGINE_ID } from './engineInfo';

/**
 * Full-game analysis in two passes, always at full engine strength.
 *
 *   1. Scan: every position gets the same short search. Gives the graph and a
 *      first, preliminary judgement of every move.
 *   2. Check: every move that seems to lose winning chances is searched again
 *      together with the best move (Analyzer.compare), longer and at equal
 *      depth. Only this result is used for mistakes and explanations.
 *
 * The state is plain data: it can be stored at any point and passed back in as
 * `prior` to continue. Searches are background jobs, so the position on the
 * board always goes first.
 */

export const ANALYSIS_VERSION = 1;

export function emptyAnalysis(moves: number): GameAnalysis {
  return {
    engineId: ENGINE_ID,
    params: { scanMs: ANALYSIS.gameScanMs, compareMs: ANALYSIS.gameCompareMs, version: ANALYSIS_VERSION },
    scan: Array(moves + 1).fill(null),
    deep: {},
    complete: false,
  };
}

/** Whether stored results belong to this game, engine and method. */
export const isUsable = (a: GameAnalysis | null, moves: number): a is GameAnalysis =>
  !!a && a.engineId === ENGINE_ID && a.params.version === ANALYSIS_VERSION && a.scan.length === moves + 1;

/** 0 to 1. Candidates are known only after the scan, which counts as most of the work until then. */
export function analysisProgress(a: GameAnalysis, moves: string[], first: Color): number {
  if (a.complete) return 1;
  const scanned = a.scan.filter(Boolean).length / a.scan.length;
  if (scanned < 1) return scanned * 0.6;
  const todo = deepCandidates(a, moves, first);
  return todo.length ? 0.6 + 0.4 * (todo.filter((i) => a.deep[i]).length / todo.length) : 1;
}

export function analyzeGame(
  input: {
    review: ReviewTree;
    first: Color;
    prior: GameAnalysis | null;
    /** For the scan. Without a persistent cache: these results are stored with the game instead. */
    scanner: Analyzer;
    analyzer: Analyzer;
  },
  onProgress: (a: GameAnalysis) => void,
): Handle<GameAnalysis> {
  const { review, first, scanner, analyzer } = input;
  const { tree, length } = review;
  const moves = tree.nodes.slice(1, length + 1).map((n) => n.move!.uci);
  let cancelled = false;
  let active: { cancel(): void } | null = null;
  const track = <T>(h: Handle<T>): Promise<T> => {
    active = h;
    return h.result;
  };
  const check = () => {
    if (cancelled) throw new EngineCancelled();
  };

  const run = async (): Promise<GameAnalysis> => {
    let a = isUsable(input.prior, length) ? input.prior : emptyAnalysis(length);
    const report = (next: GameAnalysis) => {
      check();
      a = next;
      onProgress(a);
    };
    for (let i = 0; i <= length; i++) {
      if (a.scan[i]) continue;
      check();
      const r = await track(
        scanner.analyze({ ...searchRoot(tree, i), multiPv: 1, movetimeMs: a.params.scanMs }, { urgent: false }),
      );
      const score = r.status.score ?? r.lines[0]?.score;
      if (!score) throw new EngineError('The engine returned no evaluation.');
      const scan = [...a.scan];
      scan[i] = { score, best: r.lines[0]?.moves[0]?.uci ?? null, depth: r.depth };
      report({ ...a, scan });
    }
    for (const i of deepCandidates(a, moves, first)) {
      if (a.deep[i]) continue;
      check();
      const played = moves[i]!;
      const best = a.scan[i]!.best ?? played;
      const pair = best === played ? { attempt: null, solution: played } : { attempt: played, solution: best };
      let c;
      try {
        c = await track(analyzer.compare({ ...searchRoot(tree, i), ...pair, movetimeMs: a.params.compareMs }));
      } catch (e) {
        if (e instanceof EngineCancelled || e instanceof EngineError) throw e;
        continue; // nothing to compare, for example in a position that is already a draw by rule
      }
      const lines = [c.attempt, c.solution, c.best]
        .filter((x) => x !== null)
        .map((x) => ({ uci: x.line.map((m) => m.uci), score: x.score, depth: x.depth }));
      report({ ...a, deep: { ...a.deep, [i]: { ...pair, lines } } });
    }
    report({ ...a, complete: true });
    return a;
  };
  return {
    result: run(),
    cancel: () => {
      cancelled = true;
      active?.cancel();
    },
  };
}

/** The stored second-pass comparison of a move, with positions and material rebuilt. Null if there is none. */
export function storedComparison(a: GameAnalysis, review: ReviewTree, ply: number) {
  const d = a.deep[ply];
  return d ? comparisonOf(d, review.tree.nodes[ply]!.fen, ANALYSIS.trustedDepth) : null;
}
