import { buildExport, ImportError, parseExport } from '../domain/exportFormat';
import { DEFAULT_RATING, expectedScore, kFactor, MAX_RATING, MIN_RATING, updateRating } from '../domain/rating';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../domain/settings';
import { DAY_MS, newReviewItem, onAttempt, reviewPriority, scheduleReview } from '../domain/srs';
import { addDays, computeStreaks, localDay, smoothedAccuracy, weakness } from '../domain/stats';
import { categoriesForTags, categoryByKey, tagLabel, THEME_CATEGORIES } from '../domain/themes';
import {
  isRatedMode,
  newRush,
  planWorkout,
  rushPuzzleRating,
  rushRecord,
  rushTimeLeft,
  RUSH_DURATION_MS,
  workoutSize,
} from '../domain/training';

describe('rating', () => {
  it('expected score is 0.5 for equal ratings and symmetric', () => {
    expect(expectedScore(1500, 1500)).toBeCloseTo(0.5);
    expect(expectedScore(1500, 1900) + expectedScore(1900, 1500)).toBeCloseTo(1);
    expect(expectedScore(1500, 1900)).toBeCloseTo(0.0909, 3);
  });

  it('K factor decreases with experience', () => {
    expect(kFactor(0)).toBe(40);
    expect(kFactor(19)).toBe(40);
    expect(kFactor(20)).toBe(24);
    expect(kFactor(100)).toBe(16);
  });

  it('moves rating in the right direction by the right amount', () => {
    expect(updateRating(1500, 50, 1500, 'solved')).toBeCloseTo(1512);
    expect(updateRating(1500, 50, 1500, 'failed')).toBeCloseTo(1488);
    expect(updateRating(1500, 50, 1500, 'solvedWithHelp')).toBeCloseTo(1500);
    // Beating a much harder puzzle earns more than an easy one.
    expect(updateRating(1500, 50, 1900, 'solved') - 1500).toBeGreaterThan(
      updateRating(1500, 50, 1100, 'solved') - 1500,
    );
  });

  it('clamps to the supported range', () => {
    expect(updateRating(MIN_RATING, 0, 2000, 'failed')).toBe(MIN_RATING);
    expect(updateRating(MAX_RATING, 0, 400, 'solved')).toBe(MAX_RATING);
  });

  it('converges towards the true level in a simulation', () => {
    // A player who always solves puzzles below 1700 and fails above it.
    let r = DEFAULT_RATING;
    for (let g = 0; g < 300; g++) {
      const puzzle = r + ((g % 7) - 3) * 40;
      r = updateRating(r, g, puzzle, puzzle < 1700 ? 'solved' : 'failed');
    }
    expect(Math.abs(r - 1700)).toBeLessThan(80);
  });
});

describe('spaced repetition', () => {
  const t0 = 1_700_000_000_000;

  it('creates an item only for failures', () => {
    expect(onAttempt(null, 'p', 'solved', t0)).toBeNull();
    const item = onAttempt(null, 'p', 'failed', t0)!;
    expect(item.dueAt).toBe(t0 + DAY_MS);
    expect(item.reps).toBe(0);
  });

  it('grows intervals on success and resets on failure', () => {
    let item = newReviewItem('p', t0);
    item = scheduleReview(item, 'solved', t0 + DAY_MS);
    expect(item.intervalDays).toBe(1);
    item = scheduleReview(item, 'solved', t0 + 2 * DAY_MS);
    expect(item.intervalDays).toBe(3);
    item = scheduleReview(item, 'solved', t0 + 5 * DAY_MS);
    expect(item.intervalDays).toBeGreaterThan(7);
    const lapsed = scheduleReview(item, 'failed', t0 + 20 * DAY_MS);
    expect(lapsed.intervalDays).toBe(1);
    expect(lapsed.reps).toBe(0);
    expect(lapsed.lapses).toBe(1);
    expect(lapsed.ease).toBeLessThan(item.ease);
  });

  it('hinted reviews grow slowly and reduce ease', () => {
    const item = { ...newReviewItem('p', t0), intervalDays: 10, reps: 3 };
    const next = scheduleReview(item, 'solvedWithHelp', t0);
    expect(next.intervalDays).toBe(12);
    expect(next.ease).toBeLessThan(item.ease);
  });

  it('graduates after repeated long-interval successes', () => {
    let item = newReviewItem('p', t0);
    let now = t0;
    for (let i = 0; i < 6 && !item.graduated; i++) {
      now = item.dueAt;
      item = scheduleReview(item, 'solved', now);
    }
    expect(item.graduated).toBe(true);
    // A graduated item ignores further successes but re-enters on failure.
    expect(onAttempt(item, 'p', 'solved', now)).toBe(item);
    expect(onAttempt(item, 'p', 'failed', now)!.graduated).toBe(false);
  });

  it('prioritises overdue, weak-theme and lapsed items', () => {
    const base = newReviewItem('p', t0);
    const now = base.dueAt;
    expect(reviewPriority({ ...base, dueAt: now - 3 * DAY_MS }, now, 0)).toBeGreaterThan(reviewPriority(base, now, 0));
    expect(reviewPriority(base, now, 0.8)).toBeGreaterThan(reviewPriority(base, now, 0.1));
    expect(reviewPriority({ ...base, lapses: 3 }, now, 0)).toBeGreaterThan(reviewPriority(base, now, 0));
  });
});

describe('stats', () => {
  it('formats local days and adds days across months', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 30).getTime())).toBe('2026-01-05');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });

  it('computes current and longest streaks', () => {
    expect(computeStreaks([], '2026-12-17')).toEqual({ current: 0, longest: 0 });
    const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-10', '2026-12-15', '2026-12-16'];
    expect(computeStreaks(days, '2026-12-16')).toEqual({ current: 2, longest: 3 });
    // Still alive the next day before training.
    expect(computeStreaks(days, '2026-12-17')).toEqual({ current: 2, longest: 3 });
    // Broken after a missed day.
    expect(computeStreaks(days, '2026-12-18')).toEqual({ current: 0, longest: 3 });
    expect(computeStreaks(['2026-12-16', '2026-12-16'], '2026-12-16')).toEqual({ current: 1, longest: 1 });
  });

  it('smooths accuracy towards the prior', () => {
    expect(smoothedAccuracy(0, 0)).toBeCloseTo(0.6);
    expect(smoothedAccuracy(1, 1)).toBeLessThan(0.75);
    expect(smoothedAccuracy(90, 100)).toBeGreaterThan(0.85);
    expect(weakness(0, 10)).toBeGreaterThan(weakness(10, 10));
  });
});

describe('themes', () => {
  it('has unique keys and covers the required categories', () => {
    const keys = THEME_CATEGORIES.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of [
      'fork',
      'pin',
      'skewer',
      'discoveredAttack',
      'doubleCheck',
      'sacrifice',
      'defensiveMove',
      'backRankMate',
      'mateIn1',
      'mateIn2',
      'mateIn3plus',
      'opening',
      'middlegame',
      'endgame',
    ]) {
      expect(categoryByKey(k)).toBeDefined();
    }
  });

  it('maps raw tags to categories and labels', () => {
    expect(categoriesForTags(['mateIn4', 'endgame', 'short']).sort()).toEqual(['endgame', 'mateIn3plus'].sort());
    expect(tagLabel('fork')).toBe('Forks');
    expect(tagLabel('queenRookEndgame')).toBe('Queen Rook Endgame');
  });
});

describe('training rules', () => {
  it('sizes workouts from the time budget', () => {
    expect(workoutSize(5, null)).toBe(5);
    expect(workoutSize(15, null)).toBe(15);
    expect(workoutSize(10, 20_000)).toBeGreaterThan(workoutSize(10, 90_000));
    expect(workoutSize(5, 1)).toBeLessThanOrEqual(15);
  });

  it('plans reviews up to 40% and weak themes', () => {
    expect(planWorkout(10, 20, true)).toEqual({ review: 4, weakTheme: 2, adaptive: 4 });
    expect(planWorkout(10, 1, false)).toEqual({ review: 1, weakTheme: 0, adaptive: 9 });
  });

  it('rush gets harder and ends on strikes or time', () => {
    expect(rushPuzzleRating(10, 1500)).toBeGreaterThan(rushPuzzleRating(0, 1500));
    let s = newRush(0);
    s = rushRecord(s, true, 1000);
    s = rushRecord(s, false, 2000);
    s = rushRecord(s, false, 3000);
    expect(s.finished).toBe(false);
    s = rushRecord(s, false, 4000);
    expect(s).toMatchObject({ finished: true, score: 1, strikes: 3, index: 4 });
    expect(rushRecord(newRush(0), true, RUSH_DURATION_MS + 1).finished).toBe(true);
    expect(rushTimeLeft(newRush(0), 1000)).toBe(RUSH_DURATION_MS - 1000);
  });

  it('only rated modes affect rating', () => {
    expect(isRatedMode('adaptive')).toBe(true);
    expect(isRatedMode('review')).toBe(false);
    expect(isRatedMode('rush')).toBe(false);
  });
});

describe('settings', () => {
  it('drops invalid values and keeps valid ones', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings({ sound: false, boardTheme: 'nope', workoutMinutes: 7 })).toEqual({
      ...DEFAULT_SETTINGS,
      sound: false,
    });
  });

  it("shows evaluations from the player's side unless White's is chosen", () => {
    expect(sanitizeSettings({}).evalPerspective).toBe('player'); // also for settings saved before it existed
    expect(sanitizeSettings({ evalPerspective: 'white' }).evalPerspective).toBe('white');
    expect(sanitizeSettings({ evalPerspective: 'black' }).evalPerspective).toBe('player');
  });
});

describe('export format', () => {
  const app = { name: 'TacticLab', version: '1.0.0', schemaVersion: 1 };
  const tables = {
    kv: [],
    attempts: [{ id: 1, puzzle_id: 'abc', local_day: '2026-12-17' }],
    review_items: [],
    bookmarks: [],
  };

  it('round-trips', () => {
    const e = buildExport(tables, app, 'v1', new Date(0));
    expect(parseExport(JSON.stringify(e), 1).tables).toEqual(tables);
  });

  it('rejects bad files with readable errors', () => {
    expect(() => parseExport('nope', 1)).toThrow(ImportError);
    expect(() => parseExport('{"format":"other"}', 1)).toThrow(/not a TacticLab/);
    const newer = buildExport(tables, { ...app, schemaVersion: 99 }, null, new Date(0));
    expect(() => parseExport(JSON.stringify(newer), 1)).toThrow(/newer/);
    const missing = buildExport({ kv: [] }, app, null, new Date(0));
    expect(() => parseExport(JSON.stringify(missing), 1)).toThrow(/missing/);
    const badValue = buildExport(
      { ...tables, kv: [{ key: 'x', value: { nested: true } as never }] },
      app,
      null,
      new Date(0),
    );
    expect(() => parseExport(JSON.stringify(badValue), 1)).toThrow(/unsupported/);
  });

  it('rejects values the app could not read back', () => {
    const file = (t: Record<string, unknown[]>) =>
      JSON.stringify(buildExport({ ...tables, ...t } as never, app, null, new Date(0)));
    expect(() => parseExport(file({ kv: [{ key: 'player.rating', value: 'abc' }] }), 1)).toThrow(/not a number/);
    expect(() => parseExport(file({ attempts: [{ id: 1, local_day: 'yesterday' }] }), 1)).toThrow(/invalid date/);
    expect(() =>
      parseExport(file({ workouts: [{ day: '2026-12-17', puzzle_ids: 'x', completed_ids: '[]' }] }), 1),
    ).toThrow(/puzzle list/);
    const ok = file({
      kv: [{ key: 'player.rating', value: '1500' }],
      attempts: [{ id: 1, local_day: '2026-12-17' }],
      workouts: [{ day: '2026-12-17', puzzle_ids: '["a"]', completed_ids: '[]' }],
    });
    expect(() => parseExport(ok, 1)).not.toThrow();
  });
});
