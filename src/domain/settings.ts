import type { EvalPerspective } from './analysis/perspective';
import type { Difficulty, WorkoutMinutes } from './training';

export type Appearance = 'system' | 'light' | 'dark';
export type BoardThemeKey = 'walnut' | 'meadow' | 'ocean' | 'slate';

export interface Settings {
  appearance: Appearance;
  boardTheme: BoardThemeKey;
  showCoordinates: boolean;
  sound: boolean;
  haptics: boolean;
  difficulty: Difficulty;
  /** Move on automatically after a clean solve. */
  autoNext: boolean;
  /** Show the move animation (off for reduced motion). */
  animations: boolean;
  workoutMinutes: WorkoutMinutes;
  /** Whose side a plus in an evaluation stands for. Display only. */
  evalPerspective: EvalPerspective;
}

export const DEFAULT_SETTINGS: Settings = {
  appearance: 'system',
  boardTheme: 'walnut',
  showCoordinates: true,
  sound: true,
  haptics: true,
  difficulty: 'normal',
  autoNext: false,
  animations: true,
  workoutMinutes: 10,
  evalPerspective: 'player',
};

/** Merge stored settings over defaults, dropping unknown or invalid values. */
export function sanitizeSettings(raw: unknown): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Record<string, unknown>;
  const pick = <K extends keyof Settings>(k: K, ok: (v: unknown) => boolean) => {
    if (ok(r[k])) s[k] = r[k] as Settings[K];
  };
  const isBool = (v: unknown) => typeof v === 'boolean';
  pick('appearance', (v) => v === 'system' || v === 'light' || v === 'dark');
  pick('boardTheme', (v) => v === 'walnut' || v === 'meadow' || v === 'ocean' || v === 'slate');
  pick('showCoordinates', isBool);
  pick('sound', isBool);
  pick('haptics', isBool);
  pick('difficulty', (v) => v === 'easier' || v === 'normal' || v === 'harder');
  pick('autoNext', isBool);
  pick('animations', isBool);
  pick('workoutMinutes', (v) => v === 5 || v === 10 || v === 15);
  pick('evalPerspective', (v) => v === 'player' || v === 'white');
  return s;
}
