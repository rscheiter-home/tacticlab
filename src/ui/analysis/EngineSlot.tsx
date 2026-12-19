import { useEffect, useRef } from 'react';

import type { AnalysisCache } from '../../engine/Analyzer';
import type { EngineTransport } from '../../engine/EngineService';
import { EngineHost } from './EngineHost';
import { useEngine } from './useAnalysis';

export type EngineSession = ReturnType<typeof useEngine>;

/**
 * One engine for as long as this element is mounted, handed to the parent.
 * Game screens mount it only while they are in front, so two engines never
 * run at once when one screen covers another.
 */
export function EngineSlot({
  cache,
  onSession,
}: {
  cache: AnalysisCache;
  onSession: (s: EngineSession | null) => void;
}) {
  const host = useRef<EngineTransport>(null);
  const { state, info, epoch, retry } = useEngine(host, cache);
  useEffect(() => {
    onSession({ state, info, epoch, retry });
  }, [state, info, epoch, retry, onSession]);
  useEffect(() => () => onSession(null), [onSession]);
  return <EngineHost ref={host} />;
}
