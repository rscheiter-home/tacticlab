import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { ProgressRepo } from '../data/progressRepo';
import { PuzzleRepo } from '../data/puzzleRepo';
import { openDatabases } from '../data/expoDb';
import { DEFAULT_SETTINGS, type Settings } from '../domain/settings';
import { Trainer, type PlayerState } from '../services/trainer';
import { DARK, LIGHT, type Palette } from '../ui/theme';

interface AppContextValue {
  trainer: Trainer;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  player: PlayerState;
  refreshPlayer: () => Promise<void>;
  /** Incremented after any progress change so screens can reload. */
  dataVersion: number;
  bumpData: () => void;
  colors: Palette;
  isDark: boolean;
}

const Ctx = createContext<AppContextValue | null>(null);

export type BootState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready' };

export function AppProvider({
  children,
  onBoot,
  renderBoot,
}: {
  children: ReactNode;
  onBoot?: (s: BootState) => void;
  renderBoot?: (s: BootState, isDark: boolean) => ReactNode;
}) {
  const [trainer, setTrainer] = useState<Trainer | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [player, setPlayer] = useState<PlayerState>({ rating: 1200, games: 0, onboarded: true });
  const [dataVersion, setDataVersion] = useState(0);
  const [boot, setBoot] = useState<BootState>({ status: 'loading' });
  const system = useColorScheme();
  const settingsRef = useRef(settings);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { sql } = await openDatabases();
        const t = new Trainer(new PuzzleRepo(sql), new ProgressRepo(sql));
        const [s, p] = await Promise.all([t.settings(), t.player()]);
        if (cancelled) return;
        settingsRef.current = s;
        setSettings(s);
        setPlayer(p);
        setTrainer(t);
        setBoot({ status: 'ready' });
      } catch (e) {
        if (!cancelled) setBoot({ status: 'error', message: (e as Error).message });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => onBoot?.(boot), [boot, onBoot]);

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      const next = { ...settingsRef.current, ...patch };
      settingsRef.current = next;
      setSettings(next);
      void trainer?.saveSettings(next);
    },
    [trainer],
  );

  const refreshPlayer = useCallback(async () => {
    if (trainer) setPlayer(await trainer.player());
  }, [trainer]);

  const bumpData = useCallback(() => {
    setDataVersion((v) => v + 1);
    void refreshPlayer();
  }, [refreshPlayer]);

  const isDark = settings.appearance === 'system' ? system === 'dark' : settings.appearance === 'dark';
  const colors = isDark ? DARK : LIGHT;

  const value = useMemo(
    () =>
      trainer
        ? { trainer, settings, updateSettings, player, refreshPlayer, dataVersion, bumpData, colors, isDark }
        : null,
    [trainer, settings, updateSettings, player, refreshPlayer, dataVersion, bumpData, colors, isDark],
  );

  if (boot.status !== 'ready' || !value) return renderBoot ? renderBoot(boot, isDark) : null;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppProvider');
  return v;
}

export function useColors(): Palette {
  return useApp().colors;
}
