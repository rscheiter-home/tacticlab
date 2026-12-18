/** Pure helpers for statistics: local days, streaks, smoothed accuracy. */

/** Local calendar day as YYYY-MM-DD. */
export function localDay(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dayIndex(day: string): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function addDays(day: string, n: number): string {
  const idx = dayIndex(day) + n;
  return new Date(idx * 86_400_000).toISOString().slice(0, 10);
}

export interface Streaks {
  current: number;
  longest: number;
}

/**
 * Streaks from the set of days with at least one attempt. The current
 * streak survives until the end of today: if today has no activity yet but
 * yesterday did, the streak is still alive.
 */
export function computeStreaks(activeDays: string[], today: string): Streaks {
  const days = [...new Set(activeDays)].map(dayIndex).sort((a, b) => a - b);
  if (days.length === 0) return { current: 0, longest: 0 };
  let longest = 1;
  let run = 1;
  for (let i = 1; i < days.length; i++) {
    run = days[i] === days[i - 1]! + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  const t = dayIndex(today);
  const last = days[days.length - 1]!;
  let current = 0;
  if (last === t || last === t - 1) {
    current = 1;
    for (let i = days.length - 1; i > 0 && days[i]! - 1 === days[i - 1]; i--) current++;
  }
  return { current, longest };
}

/**
 * Accuracy with a weak prior towards 60%, so a theme with 1/1 does not look
 * like a strength and 0/1 does not look like a disaster.
 */
export function smoothedAccuracy(solved: number, attempts: number, prior = 0.6, weight = 5): number {
  return (solved + prior * weight) / (attempts + weight);
}

/** Weakness in [0,1]: 1 - smoothed accuracy. */
export function weakness(solved: number, attempts: number): number {
  return 1 - smoothedAccuracy(solved, attempts);
}
