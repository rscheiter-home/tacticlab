import { useCallback, useEffect, useRef, useState } from 'react';

import type { GameAnalysis, ReviewTree } from '../../domain/game/review';
import type { Color } from '../../domain/puzzle';
import { Analyzer } from '../../engine/Analyzer';
import { EngineCancelled } from '../../engine/EngineService';
import { analyzeGame, isUsable } from '../../engine/gameAnalysis';
import type { EngineSession } from '../analysis/EngineSlot';

const SAVE_EVERY = 6;

/**
 * Runs, pauses and stores the analysis of one game. It continues by itself
 * after the app was in the background, and from the stored state after leaving.
 */
export function useGameAnalysis(
  session: EngineSession | null,
  review: ReviewTree,
  first: Color,
  stored: GameAnalysis | null,
  autoStart: boolean,
  save: (a: GameAnalysis) => Promise<void>,
) {
  const [analysis, setAnalysis] = useState(() => (isUsable(stored, review.length) ? stored : null));
  const [running, setRunning] = useState(() => autoStart && !(isUsable(stored, review.length) && stored.complete));
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(analysis);
  const game = useRef(review);
  const state = session?.state ?? null;
  const epoch = session?.epoch ?? 0;

  useEffect(() => {
    if (!running || !state) return;
    let alive = true;
    let unsaved = 0;
    const store = () => {
      if (unsaved === 0 || !latest.current) return;
      unsaved = 0;
      // A failed save only means that the work is repeated next time.
      save(latest.current).catch(() => undefined);
    };
    const h = analyzeGame(
      {
        review: game.current,
        first,
        prior: latest.current,
        scanner: new Analyzer(state.engine),
        analyzer: state.analyzer,
      },
      (a) => {
        if (!alive) return;
        latest.current = a;
        setAnalysis(a);
        if (++unsaved >= SAVE_EVERY || a.complete) store();
      },
    );
    h.result.then(
      () => alive && setRunning(false),
      (e: unknown) => {
        if (!alive || e instanceof EngineCancelled) return;
        setError(e instanceof Error ? e.message : 'The analysis failed.');
        setRunning(false);
      },
    );
    return () => {
      alive = false;
      h.cancel();
      store();
    };
  }, [running, state, epoch, first, save]);

  const start = useCallback(() => {
    setError(null);
    setRunning(true);
  }, []);
  const stop = useCallback(() => setRunning(false), []);
  return { analysis, running, error, start, stop };
}
