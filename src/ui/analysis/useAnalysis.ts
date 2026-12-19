import { useCallback, useEffect, useState, type RefObject } from 'react';
import { AppState } from 'react-native';

import type { Comparison } from '../../domain/analysis/compare';
import { Analyzer, type AnalysisCache, type PositionAnalysis } from '../../engine/Analyzer';
import { EngineCancelled, EngineService, type EngineTransport } from '../../engine/EngineService';
import { ANALYSIS } from '../../engine/engineInfo';

/** React glue around Analyzer: engine lifetime, debouncing, and dropping stale results. */

export interface EngineState {
  engine: EngineService;
  analyzer: Analyzer;
}

/** One engine per analysis screen. It is shut down on leaving, and stopped in the background. */
export function useEngine(host: RefObject<EngineTransport | null>, cache: AnalysisCache) {
  const [state, setState] = useState<EngineState | null>(null);
  /** Changes whenever pending searches must be issued again. */
  const [epoch, setEpoch] = useState(0);
  const [info, setInfo] = useState<{ version: string; startupMs: number } | null>(null);

  useEffect(() => {
    if (!host.current) return;
    const engine = new EngineService(host.current, { hashMb: ANALYSIS.hashMb });
    // The engine is an external system that exists only once its host is mounted.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState({ engine, analyzer: new Analyzer(engine, cache) });
    engine.init().then(
      () => setInfo({ version: engine.version ?? 'Stockfish', startupMs: engine.startupMs ?? 0 }),
      () => undefined, // searches report the failure
    );
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') engine.suspend();
      else if (s === 'active') {
        engine.resume();
        setEpoch((e) => e + 1);
      }
    });
    return () => {
      sub.remove();
      engine.dispose();
    };
  }, [host, cache]);

  const retry = useCallback(() => setEpoch((e) => e + 1), []);
  return { state, info, epoch, retry };
}

const message = (e: unknown) => (e instanceof Error ? e.message : 'Analysis failed.');

/** Live analysis of the position after `moves`. `analysis` is null until this position has a result. */
export function useLiveAnalysis(
  state: EngineState | null,
  epoch: number,
  rootFen: string | null,
  moves: string[],
  movetimeMs: number,
): { analysis: PositionAnalysis | null; error: string | null } {
  const movesKey = moves.join(' ');
  const key = `${rootFen}|${movesKey}`;
  const [live, setLive] = useState<{ key: string; analysis: PositionAnalysis | null; error: string | null } | null>(
    null,
  );

  useEffect(() => {
    if (!state || !rootFen) return;
    let alive = true;
    const req = { rootFen, moves: movesKey ? movesKey.split(' ') : [], movetimeMs };
    const show = (analysis: PositionAnalysis | null, error: string | null = null) => {
      if (alive) setLive((l) => ({ key, analysis: analysis ?? (l?.key === key ? l.analysis : null), error }));
    };
    const hit = state.analyzer.peek(req);
    const enough = !!hit && (hit.status.terminal || hit.movetimeMs >= movetimeMs);
    show(hit ? { ...hit, complete: enough } : null);
    if (enough) return;
    let cancel: (() => void) | null = null;
    const timer = setTimeout(() => {
      const h = state.analyzer.analyze(req, { urgent: true, onUpdate: (a) => show(a) });
      cancel = h.cancel;
      h.result.then(
        (a) => show(a),
        (e) => {
          if (!(e instanceof EngineCancelled)) show(null, message(e));
        },
      );
    }, ANALYSIS.debounceMs);
    return () => {
      alive = false;
      clearTimeout(timer);
      cancel?.();
    };
  }, [state, epoch, rootFen, movesKey, movetimeMs, key]);

  // A result is shown only for the position it belongs to.
  return live?.key === key ? live : { analysis: null, error: null };
}

export interface CompareRequest {
  rootFen: string;
  moves: string[];
  attempt: string | null;
  solution: string;
}

export function useComparison(
  state: EngineState | null,
  epoch: number,
  req: CompareRequest | null,
  deep: boolean,
): { comparison: Comparison | null; running: boolean; error: string | null } {
  const reqKey = req ? JSON.stringify(req) : null;
  const [result, setResult] = useState<{
    key: string;
    comparison: Comparison | null;
    running: boolean;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!state || !reqKey) return;
    let alive = true;
    const h = state.analyzer.compare({ ...(JSON.parse(reqKey) as CompareRequest), deep }, (comparison) => {
      // While deepening, the finished shallower result stays until the new one is at least as deep.
      if (alive)
        setResult((r) =>
          r?.key === reqKey && r.comparison && r.comparison.depth > comparison.depth
            ? { ...r, running: true }
            : { key: reqKey, comparison, running: true, error: null },
        );
    });
    h.result.then(
      (comparison) => alive && setResult({ key: reqKey, comparison, running: false, error: null }),
      (e) => {
        if (alive && !(e instanceof EngineCancelled))
          setResult((r) => ({
            key: reqKey,
            comparison: r?.key === reqKey ? r.comparison : null,
            running: false,
            error: message(e),
          }));
      },
    );
    return () => {
      alive = false;
      h.cancel();
    };
  }, [state, epoch, reqKey, deep]);

  if (!reqKey || result?.key !== reqKey) return { comparison: null, running: reqKey !== null, error: null };
  return result;
}
