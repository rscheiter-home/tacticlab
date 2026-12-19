import { buildComparison, type AnalysisLine, type Comparison } from '../domain/analysis/compare';
import { playLine, positionStatus, relevantHistory, type PositionStatus } from '../domain/analysis/position';
import { toWhite } from '../domain/analysis/score';
import { EngineCancelled, type EngineService, type SearchResult } from './EngineService';
import { ANALYSIS, ENGINE_ID } from './engineInfo';

/**
 * Chess-aware layer over EngineService: normalised scores, validated lines,
 * caching, and the attempt-versus-solution comparison. Not React, and it
 * never reads or writes training data.
 */

export interface PositionRequest {
  rootFen: string;
  moves?: string[];
  multiPv?: number;
  searchMoves?: string[];
  movetimeMs?: number;
}

export interface PositionAnalysis {
  fen: string;
  status: PositionStatus;
  lines: AnalysisLine[];
  depth: number;
  /** The search used its whole budget (or none was needed). */
  complete: boolean;
  movetimeMs: number;
  elapsedMs: number;
  cached: boolean;
}

export interface CacheEntry {
  movetimeMs: number;
  result: SearchResult;
}

/** Persistent cache. Failures are treated as misses: analysis never depends on it. */
export interface AnalysisCache {
  get(key: string): Promise<CacheEntry | null>;
  set(key: string, entry: CacheEntry): Promise<void>;
}

export interface Handle<T> {
  result: Promise<T>;
  cancel(): void;
}

interface Prepared {
  key: string;
  fen: string;
  moves: string[];
  finalFen: string;
  status: PositionStatus;
  multiPv: number;
  searchMoves: string[];
  movetimeMs: number;
}

const MEMORY_ENTRIES = 300;

/** Replaying engine lines through chess.js is the expensive part on the JS thread, so it is bounded. */
const MAX_LINE_PLIES = 16;
const UPDATE_INTERVAL_MS = 200;

/** Delivers the first value at once and after that only the latest one per interval. */
function throttleLatest<T>(fn: (v: T) => void, ms: number): { push: (v: T) => void; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { v: T } | null = null;
  const fire = () => {
    timer = null;
    if (!pending) return;
    const { v } = pending;
    pending = null;
    timer = setTimeout(fire, ms);
    fn(v);
  };
  return {
    push: (v) => {
      pending = { v };
      if (!timer) fire();
    },
    stop: () => {
      if (timer) clearTimeout(timer);
      timer = null;
      pending = null;
    },
  };
}

export class Analyzer {
  private memory = new Map<string, CacheEntry>();

  constructor(
    private readonly engine: EngineService,
    private readonly cache: AnalysisCache | null = null,
  ) {}

  private prepare(r: PositionRequest): Prepared {
    const moves = r.moves ?? [];
    const status = positionStatus(r.rootFen, moves);
    const rel = relevantHistory(r.rootFen, moves);
    const line = playLine(rel.fen, rel.moves);
    const finalFen = line[line.length - 1]?.fen ?? rel.fen;
    // Normalised and sorted, so the same question always has the same key.
    const searchMoves = [...new Set((r.searchMoves ?? []).map((m) => playLine(finalFen, [m])[0]?.uci ?? ''))]
      .filter(Boolean)
      .sort();
    const multiPv = r.multiPv ?? ANALYSIS.multiPv;
    return {
      key: [ENGINE_ID, multiPv, searchMoves.join(','), rel.fen, rel.moves.join(' ')].join('|'),
      ...rel,
      finalFen,
      status,
      multiPv,
      searchMoves,
      movetimeMs: r.movetimeMs ?? ANALYSIS.initialMs,
    };
  }

  private present(
    p: Prepared,
    r: SearchResult | null,
    complete: boolean,
    ms: number,
    cached: boolean,
  ): PositionAnalysis {
    const lines: AnalysisLine[] = (r?.lines ?? [])
      .map((l) => ({
        score: toWhite(l.score, p.status.turn),
        depth: l.depth,
        moves: playLine(p.finalFen, l.pv.slice(0, MAX_LINE_PLIES)),
      }))
      .filter((l) => l.moves.length > 0);
    return {
      fen: p.finalFen,
      status: p.status,
      lines,
      depth: r?.depth ?? 0,
      complete,
      movetimeMs: ms,
      elapsedMs: r?.elapsedMs ?? 0,
      cached,
    };
  }

  private remember(key: string, e: CacheEntry): void {
    this.memory.delete(key);
    this.memory.set(key, e);
    if (this.memory.size > MEMORY_ENTRIES) this.memory.delete(this.memory.keys().next().value!);
  }

  /** Any finished result already in memory for this question, whatever its budget. */
  peek(r: PositionRequest): PositionAnalysis | null {
    const p = this.prepare(r);
    if (p.status.terminal) return this.present(p, null, true, 0, true);
    const hit = this.memory.get(p.key);
    return hit ? this.present(p, hit.result, true, hit.movetimeMs, true) : null;
  }

  analyze(
    r: PositionRequest,
    opts: { onUpdate?: (a: PositionAnalysis) => void; urgent?: boolean } = {},
  ): Handle<PositionAnalysis> {
    let cancelled = false;
    let stop: (() => void) | null = null;
    const run = async (): Promise<PositionAnalysis> => {
      const p = this.prepare(r);
      if (p.status.terminal) return this.present(p, null, true, 0, true);
      let hit = this.memory.get(p.key) ?? null;
      if (!hit && this.cache) {
        hit = await this.cache.get(p.key).catch(() => null);
        if (cancelled) throw new EngineCancelled();
        if (hit) this.remember(p.key, hit);
      }
      if (hit) {
        const a = this.present(p, hit.result, true, hit.movetimeMs, true);
        if (hit.movetimeMs >= p.movetimeMs) return a;
        opts.onUpdate?.({ ...a, complete: false });
      }
      const updates = throttleLatest<SearchResult>(
        (u) => opts.onUpdate?.(this.present(p, u, false, p.movetimeMs, false)),
        UPDATE_INTERVAL_MS,
      );
      const h = this.engine.search(
        {
          fen: p.fen,
          moves: p.moves,
          multiPv: p.searchMoves.length ? Math.min(p.multiPv, p.searchMoves.length) : p.multiPv,
          searchMoves: p.searchMoves,
          movetimeMs: p.movetimeMs,
        },
        {
          urgent: opts.urgent,
          onUpdate: (u) => {
            // While deepening, keep showing the better earlier result.
            if (cancelled || (hit && u.depth <= hit.result.depth)) return;
            updates.push(u);
          },
        },
      );
      stop = h.cancel;
      const result = await h.result.finally(updates.stop);
      const entry: CacheEntry = { movetimeMs: p.movetimeMs, result };
      this.remember(p.key, entry);
      void this.cache?.set(p.key, entry).catch(() => undefined);
      return this.present(p, result, true, p.movetimeMs, false);
    };
    const result = run();
    return {
      result,
      cancel: () => {
        cancelled = true;
        stop?.();
      },
    };
  }

  /**
   * Compares the player's move with the solution. Both moves are searched
   * together (`searchmoves` with one line each), so the attempt is evaluated
   * even when it is nowhere near the top three, and both scores come from the
   * same depth and time. If a third move turns out to be the engine's first
   * choice, the search is repeated with it included.
   */
  compare(
    r: {
      rootFen: string;
      moves: string[];
      attempt: string | null;
      solution: string;
      deep?: boolean;
      /** Overrides the time for the joint search. */
      movetimeMs?: number;
    },
    onUpdate?: (c: Comparison) => void,
  ): Handle<Comparison> {
    let cancelled = false;
    let active: Handle<PositionAnalysis> | null = null;
    const movetimeMs = r.movetimeMs ?? (r.deep ? ANALYSIS.compareDeepMs : ANALYSIS.compareMs);
    const base = { rootFen: r.rootFen, moves: r.moves };
    const step = (req: Partial<PositionRequest>, update?: (a: PositionAnalysis) => void) => {
      if (cancelled) throw new EngineCancelled();
      active = this.analyze({ ...base, ...req }, { onUpdate: update });
      return active.result;
    };
    const build = (a: PositionAnalysis, complete: boolean) =>
      buildComparison({
        fen: a.fen,
        attempt: r.attempt,
        solution: r.solution,
        lines: a.lines,
        complete,
        trustedDepth: ANALYSIS.trustedDepth,
      });
    const run = async (): Promise<Comparison> => {
      const pair = [r.attempt, r.solution].filter((m): m is string => !!m);
      const report = (a: PositionAnalysis) => {
        const c = build(a, false);
        if (c && !cancelled) onUpdate?.(c);
      };
      const joint = await step({ searchMoves: pair, multiPv: pair.length, movetimeMs }, report);
      report(joint);
      const overview = await step({ movetimeMs: r.deep ? ANALYSIS.deepMs : ANALYSIS.initialMs });
      const top = overview.lines[0]?.moves[0]?.uci;
      const known = joint.lines.map((l) => l.moves[0]!.uci);
      const final =
        top && !known.includes(top)
          ? await step({ searchMoves: [...pair, top], multiPv: pair.length + 1, movetimeMs })
          : joint;
      const c = build(final, true);
      if (!c) throw new Error('The engine returned no line for these moves.');
      return c;
    };
    return {
      result: run(),
      cancel: () => {
        cancelled = true;
        active?.cancel();
      },
    };
  }
}
