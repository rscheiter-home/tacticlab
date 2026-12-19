import type { Color } from '../puzzle';

/** null: no time limit. */
export type TimeControl = { initialMs: number; incrementMs: number } | null;
export type ClockTimes = Record<Color, number>;

const min = (m: number, inc = 0): TimeControl => ({ initialMs: m * 60_000, incrementMs: inc * 1000 });

export const TIME_PRESETS: { label: string; tc: TimeControl }[] = [
  { label: 'No limit', tc: null },
  { label: '5 + 3', tc: min(5, 3) },
  { label: '10 min', tc: min(10) },
  { label: '15 + 10', tc: min(15, 10) },
  { label: '30 min', tc: min(30) },
];

export const customTime = (minutes: number, incrementS = 0): TimeControl => min(minutes, incrementS);

export const sameTime = (a: TimeControl, b: TimeControl): boolean =>
  a?.initialMs === b?.initialMs && a?.incrementMs === b?.incrementMs;

export function timeLabel(tc: TimeControl): string {
  if (!tc) return 'No time limit';
  const m = tc.initialMs / 60_000;
  return tc.incrementMs ? `${m} + ${tc.incrementMs / 1000}` : `${m} min`;
}

export const startClock = (tc: TimeControl): ClockTimes | null => (tc ? { w: tc.initialMs, b: tc.initialMs } : null);

/** Time used by the side to move, without the increment. Never below zero. */
export const spend = (c: ClockTimes, side: Color, ms: number): ClockTimes => ({
  ...c,
  [side]: Math.max(0, c[side] - ms),
});

/** A completed move: time used, then the increment. */
export function pressClock(c: ClockTimes, side: Color, ms: number, tc: NonNullable<TimeControl>): ClockTimes {
  const after = spend(c, side, ms);
  return { ...after, [side]: after[side] + tc.incrementMs };
}

/** "9:58", "1:02:30", and tenths below ten seconds: "0:07.4". */
export function formatClock(ms: number): string {
  if (ms < 10_000) return `0:0${(Math.floor(Math.max(0, ms) / 100) / 10).toFixed(1)}`;
  // Rounded up, so the clock shows 0:00 only when the time is over.
  const s = Math.ceil(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}
