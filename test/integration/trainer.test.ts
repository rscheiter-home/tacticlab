import { Chess } from 'chess.js';

import { preparePuzzle, validatePuzzle } from '../../src/domain/puzzle';
import {
  playMove,
  playOpponent,
  revealSolution,
  startSession,
  type SessionState,
} from '../../src/domain/puzzleSession';
import { DAY_MS } from '../../src/domain/srs';
import { ProgressRepo } from '../../src/data/progressRepo';
import { PuzzleRepo } from '../../src/data/puzzleRepo';
import { migrate, SCHEMA_VERSION } from '../../src/data/migrations';
import { AttemptRecorder } from '../../src/services/attemptRecorder';
import { Trainer } from '../../src/services/trainer';
import type { PuzzleRecord } from '../../src/domain/puzzle';
import { testDb } from '../helpers/nodeSql';

/** Seeded PRNG so selection tests are deterministic. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 2 ** 32;
    return s / 2 ** 32;
  };
}

function solve(p: PuzzleRecord): SessionState {
  let s = startSession(preparePuzzle(p));
  while (s.phase !== 'solved') {
    const r = playMove(s, s.puzzle.solution[s.ply]!);
    s = r.state.phase === 'opponent' ? playOpponent(r.state).state : r.state;
  }
  return s;
}

const fail = (p: PuzzleRecord) => revealSolution(startSession(preparePuzzle(p))).state;

async function setup(now = { t: Date.UTC(2026, 11, 17, 12) }) {
  const sql = await testDb();
  const trainer = new Trainer(new PuzzleRepo(sql, rng(1)), new ProgressRepo(sql), () => now.t, rng(2));
  return { sql, trainer, now };
}

describe('puzzle database (fixture)', () => {
  it('every fixture puzzle is valid and playable to the end', async () => {
    const { sql } = await setup();
    const rows = await sql.all<{ id: string }>('SELECT id FROM pz.puzzles');
    const repo = new PuzzleRepo(sql);
    expect(rows.length).toBe(400);
    for (const p of await repo.getMany(rows.map((r) => r.id))) {
      expect(validatePuzzle(p)).toBeNull();
      expect(solve(p).phase).toBe('solved');
    }
  });

  it('has indexes and metadata', async () => {
    const { sql } = await setup();
    const idx = await sql.all<{ name: string }>("SELECT name FROM pz.sqlite_master WHERE type = 'index'");
    expect(idx.map((i) => i.name)).toContain('puzzles_rating_rnd');
    const meta = await new PuzzleRepo(sql).meta();
    expect(meta['source_url']).toContain('lichess');
    expect(meta['source_sha256']).toMatch(/^[0-9a-f]{64}$/);
    expect(Number(meta['count'])).toBe(400);
  });
});

describe('PuzzleRepo selection', () => {
  it('finds puzzles near the target rating', async () => {
    const { sql } = await setup();
    const repo = new PuzzleRepo(sql, rng(3));
    for (const target of [800, 1500, 2200]) {
      const p = await repo.findOne({ targetRating: target, window: 100 });
      expect(p).not.toBeNull();
      expect(Math.abs(p!.rating - target)).toBeLessThanOrEqual(100);
    }
  });

  it('filters by theme category, including composite categories', async () => {
    const { sql } = await setup();
    const repo = new PuzzleRepo(sql, rng(4));
    const fork = await repo.findOne({ targetRating: 1500, window: 400, tags: ['fork'] });
    expect(fork!.themes).toContain('fork');
    const mate3 = await repo.findOne({ targetRating: 1500, window: 800, tags: ['mateIn3plus'] });
    expect(mate3!.themes.some((t) => ['mateIn3', 'mateIn4', 'mateIn5'].includes(t))).toBe(true);
  });

  it('respects hard min/max bounds and exclusions', async () => {
    const { sql } = await setup();
    const repo = new PuzzleRepo(sql, rng(5));
    const seen: string[] = [];
    for (let i = 0; i < 15; i++) {
      const p = await repo.findOne({
        targetRating: 1000,
        window: 50,
        minRating: 900,
        maxRating: 1100,
        excludeIds: seen,
      });
      expect(p!.rating).toBeGreaterThanOrEqual(900);
      expect(p!.rating).toBeLessThanOrEqual(1100);
      expect(seen).not.toContain(p!.id);
      seen.push(p!.id);
    }
  });

  it('widens the window when nothing matches', async () => {
    const { sql } = await setup();
    const p = await new PuzzleRepo(sql, rng(6)).findOne({ targetRating: 3100, window: 25 });
    expect(p).not.toBeNull();
  });

  it('counts matching puzzles for custom sessions', async () => {
    const { sql } = await setup();
    const repo = new PuzzleRepo(sql);
    const all = await repo.countMatching(0, 4000, []);
    const forks = await repo.countMatching(0, 4000, ['fork']);
    expect(all).toBe(400);
    expect(forks).toBeGreaterThan(0);
    expect(forks).toBeLessThan(all);
  });
});

describe('Trainer', () => {
  it('migrates idempotently', async () => {
    const { sql } = await setup();
    expect(await migrate(sql)).toBe(SCHEMA_VERSION);
    const v = await sql.first<{ user_version: number }>('PRAGMA user_version');
    expect(v!.user_version).toBe(SCHEMA_VERSION);
  });

  it('records attempts, updates rating and persists it', async () => {
    const { trainer } = await setup();
    await trainer.completeOnboarding(1500);
    const p = (await trainer.nextPuzzle({ mode: 'adaptive' }, []))!;
    expect(Math.abs(p.rating - 1500)).toBeLessThan(500);
    const r = await trainer.recordAttempt(p, 'adaptive', solve(p), Date.now() - 20_000);
    expect(r.rated).toBe(true);
    expect(r.ratingAfter).toBeGreaterThan(1500);
    expect((await trainer.player()).rating).toBeCloseTo(r.ratingAfter);
    expect((await trainer.player()).games).toBe(1);
    const totals = await trainer.progress.totals();
    expect(totals).toMatchObject({ attempts: 1, solved: 1, firstTryAttempts: 1, firstTrySolved: 1 });
  });

  it('does not rate repeated puzzles or unrated modes', async () => {
    const { trainer } = await setup();
    const p = (await trainer.nextPuzzle({ mode: 'adaptive' }, []))!;
    await trainer.recordAttempt(p, 'adaptive', fail(p), 0);
    const again = await trainer.recordAttempt(p, 'adaptive', solve(p), 0);
    expect(again.rated).toBe(false);
    const q = (await trainer.nextPuzzle({ mode: 'adaptive' }, [p.id]))!;
    const rush = await trainer.recordAttempt(q, 'rush', fail(q), 0);
    expect(rush.rated).toBe(false);
    expect(await trainer.progress.getReview(q.id)).toBeNull();
  });

  it('adaptive difficulty follows performance', async () => {
    const { trainer } = await setup();
    await trainer.completeOnboarding(1200);
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      const p = (await trainer.nextPuzzle({ mode: 'adaptive' }, seen))!;
      seen.push(p.id);
      await trainer.recordAttempt(p, 'adaptive', solve(p), 0);
    }
    const up = (await trainer.player()).rating;
    expect(up).toBeGreaterThan(1400);
    // Next puzzles are harder than the starting level.
    const ratings = [];
    for (let i = 0; i < 5; i++) {
      const p = (await trainer.nextPuzzle({ mode: 'adaptive' }, seen))!;
      seen.push(p.id);
      ratings.push(p.rating);
    }
    expect(ratings.reduce((a, b) => a + b) / ratings.length).toBeGreaterThan(1300);
    for (let i = 0; i < 12; i++) {
      const p = (await trainer.nextPuzzle({ mode: 'adaptive' }, seen))!;
      seen.push(p.id);
      await trainer.recordAttempt(p, 'adaptive', fail(p), 0);
    }
    expect((await trainer.player()).rating).toBeLessThan(up - 150);
  });

  it('schedules failed puzzles for review and serves them when due', async () => {
    const { trainer, now } = await setup();
    const p = (await trainer.nextPuzzle({ mode: 'adaptive' }, []))!;
    await trainer.recordAttempt(p, 'adaptive', fail(p), now.t);
    expect(await trainer.nextPuzzle({ mode: 'review' }, [])).toBeNull();
    expect((await trainer.progress.reviewCounts(now.t)).scheduled).toBe(1);
    now.t += DAY_MS + 1;
    const due = await trainer.nextPuzzle({ mode: 'review' }, []);
    expect(due!.id).toBe(p.id);
    await trainer.recordAttempt(p, 'review', solve(p), now.t);
    const item = (await trainer.progress.getReview(p.id))!;
    expect(item.reps).toBe(1);
    expect(item.dueAt).toBeGreaterThan(now.t);
  });

  it('theme and custom sessions respect their filters', async () => {
    const { trainer } = await setup();
    const t = await trainer.nextPuzzle({ mode: 'theme', theme: 'mateIn1' }, []);
    expect(t!.themes).toContain('mateIn1');
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      const c = await trainer.nextPuzzle(
        { mode: 'custom', minRating: 1000, maxRating: 1400, themes: [], length: 3 },
        seen,
      );
      expect(c!.rating).toBeGreaterThanOrEqual(1000);
      expect(c!.rating).toBeLessThanOrEqual(1400);
      seen.push(c!.id);
    }
    expect(
      await trainer.nextPuzzle({ mode: 'custom', minRating: 1000, maxRating: 1400, themes: [], length: 3 }, seen),
    ).toBeNull();
  });

  it('builds a daily workout with due reviews and tracks completion', async () => {
    const { trainer, now } = await setup();
    const failed: PuzzleRecord[] = [];
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      const p = (await trainer.nextPuzzle({ mode: 'adaptive' }, seen))!;
      seen.push(p.id);
      failed.push(p);
      await trainer.recordAttempt(p, 'adaptive', fail(p), now.t);
    }
    now.t += 2 * DAY_MS;
    const w = await trainer.buildWorkout(10);
    expect(w.puzzleIds.length).toBeGreaterThanOrEqual(5);
    expect(new Set(w.puzzleIds).size).toBe(w.puzzleIds.length);
    for (const f of failed) expect(w.puzzleIds).toContain(f.id);
    const first = (await trainer.nextPuzzle({ mode: 'workout', day: w.day }, []))!;
    await trainer.recordAttempt(first, 'workout', solve(first), now.t, w.day);
    expect((await trainer.todayWorkout())!.completedIds).toEqual([first.id]);
    // An untouched skip uses up the slot without recording an attempt.
    const second = (await trainer.nextPuzzle({ mode: 'workout', day: w.day }, []))!;
    expect(second.id).not.toBe(first.id);
    const attemptsBefore = (await trainer.progress.totals()).attempts;
    await trainer.skipWorkoutPuzzle(w.day, second.id);
    await trainer.skipWorkoutPuzzle(w.day, second.id);
    expect((await trainer.todayWorkout())!.completedIds).toEqual([first.id, second.id]);
    expect((await trainer.progress.totals()).attempts).toBe(attemptsBefore);
  });

  it('tracks bookmarks, streaks and personal bests', async () => {
    const { trainer, now } = await setup();
    const p = (await trainer.nextPuzzle({ mode: 'adaptive' }, []))!;
    await trainer.progress.setBookmark(p.id, true, now.t);
    expect((await trainer.nextPuzzle({ mode: 'bookmarks' }, []))!.id).toBe(p.id);
    expect(await trainer.nextPuzzle({ mode: 'bookmarks' }, [p.id])).toBeNull();
    await trainer.recordAttempt(p, 'adaptive', solve(p), now.t);
    now.t += DAY_MS;
    await trainer.recordAttempt(p, 'bookmarks', solve(p), now.t);
    expect(await trainer.streaks()).toEqual({ current: 2, longest: 2 });
    expect(await trainer.progress.recordRush(now.t, 12, 3, now.t)).toBe(true);
    expect(await trainer.progress.recordRush(now.t, 9, 3, now.t)).toBe(false);
    expect((await trainer.progress.personalBest('rush'))!.score).toBe(12);
  });

  it('reports weak themes from failures', async () => {
    const { trainer } = await setup();
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      const p = (await trainer.nextPuzzle({ mode: 'theme', theme: 'fork' }, seen))!;
      seen.push(p.id);
      await trainer.recordAttempt(p, 'theme', fail(p), 0);
    }
    const weak = await trainer.weakThemes();
    expect(weak[0]!.theme).toBe('fork');
    expect(weak[0]!.weakness).toBeGreaterThan(0.5);
  });

  it('exports and imports progress losslessly, and resets keeping settings', async () => {
    const a = await setup();
    await a.trainer.completeOnboarding(1700);
    await a.trainer.saveSettings({ ...(await a.trainer.settings()), sound: false });
    const p = (await a.trainer.nextPuzzle({ mode: 'adaptive' }, []))!;
    await a.trainer.recordAttempt(p, 'adaptive', fail(p), a.now.t);
    await a.trainer.progress.setBookmark(p.id, true, a.now.t);
    const exported = JSON.stringify(await a.trainer.exportProgress('1.0.0', 'TacticLab'));

    const b = await setup();
    expect(await b.trainer.importProgress(exported)).toBe(1);
    expect(await b.trainer.player()).toEqual(await a.trainer.player());
    expect(await b.trainer.progress.dumpTables()).toEqual(await a.trainer.progress.dumpTables());
    await expect(b.trainer.importProgress('{"format":"x"}')).rejects.toThrow(/not a TacticLab/);
    // A failed import leaves data untouched.
    expect((await b.trainer.progress.totals()).attempts).toBe(1);

    await b.trainer.resetProgress();
    expect((await b.trainer.progress.totals()).attempts).toBe(0);
    expect((await b.trainer.settings()).sound).toBe(false);
    expect((await b.trainer.player()).onboarded).toBe(false);
  });
});

describe('a miss is stored when it happens', () => {
  /** The state right after one legal wrong first move. */
  function wrong(p: PuzzleRecord): SessionState {
    const s = startSession(preparePuzzle(p));
    for (const m of new Chess(s.fen).moves({ verbose: true })) {
      const r = playMove(s, m.from + m.to + (m.promotion ?? ''));
      if (r.verdict === 'wrong') return r.state;
    }
    throw new Error('no wrong move');
  }
  function finishFrom(start: SessionState): SessionState {
    let s = start;
    while (s.phase !== 'solved') {
      const r = playMove(s, s.puzzle.solution[s.ply]!);
      s = r.state.phase === 'opponent' ? playOpponent(r.state).state : r.state;
    }
    return s;
  }
  const rows = (sql: Awaited<ReturnType<typeof setup>>['sql']) =>
    sql.all<{ outcome: string; hints: number; duration_ms: number; wrong_moves: string; rated: number }>(
      'SELECT outcome, hints, duration_ms, wrong_moves, rated FROM attempts ORDER BY id',
    );

  it('keeps the miss when the app closes, and gives no credit for solving it afterwards', async () => {
    const { sql, trainer, now } = await setup();
    await trainer.completeOnboarding(1500);
    const w = await trainer.buildWorkout(5);
    const config = { mode: 'workout', day: w.day } as const;
    const p = (await trainer.nextPuzzle(config, []))!;
    await new AttemptRecorder(trainer, p, 'workout', now.t, w.day).miss(wrong(p), 0);
    // The app is gone here: finish() never runs.

    const after = await trainer.player();
    expect(after.rating).toBeLessThan(1500);
    expect(after.games).toBe(1);
    expect((await trainer.progress.getReview(p.id))?.puzzleId).toBe(p.id);
    // Reopened: the workout goes on with another puzzle.
    expect((await trainer.nextPuzzle(config, []))!.id).not.toBe(p.id);
    // Solving the same puzzle later in any other way changes no rating.
    const again = await new AttemptRecorder(trainer, p, 'single', now.t).finish(solve(p), 0);
    expect(again!.rated).toBe(false);
    expect((await trainer.player()).rating).toBe(after.rating);
    expect((await rows(sql)).map((r) => r.outcome)).toEqual(['failed', 'solved']);
  });

  it('counts a miss that is then solved once, with the final details', async () => {
    const { sql, trainer, now } = await setup();
    await trainer.completeOnboarding(1500);
    const p = (await trainer.nextPuzzle({ mode: 'adaptive' }, []))!;
    const rec = new AttemptRecorder(trainer, p, 'adaptive', now.t);
    now.t += 5_000;
    const missed = wrong(p);
    await rec.miss(missed, 0);
    const mid = await trainer.player();
    const review = await trainer.progress.getReview(p.id);
    now.t += 30_000;
    const r = await rec.finish(finishFrom({ ...missed, hintsUsed: 1 }), 10_000);

    expect(r).toMatchObject({ outcome: 'failed', rated: true, ratingBefore: 1500, ratingAfter: mid.rating });
    expect(await trainer.player()).toEqual(mid);
    expect(await trainer.progress.getReview(p.id)).toEqual(review);
    const stored = await rows(sql);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ outcome: 'failed', hints: 1, duration_ms: 25_000 });
    expect(JSON.parse(stored[0]!.wrong_moves)).toEqual(missed.wrongMoves);
    // A retry is not stored.
    expect(await rec.finish(solve(p), 0)).toBeNull();
    await rec.miss(missed, 0);
    expect(await rows(sql)).toHaveLength(1);
  });

  it('gives the same result as storing the whole attempt at the end', async () => {
    const early = await setup();
    const late = await setup();
    const p = (await early.trainer.nextPuzzle({ mode: 'adaptive' }, []))!;
    const missed = wrong(p);
    const done = finishFrom(missed);
    const rec = new AttemptRecorder(early.trainer, p, 'adaptive', early.now.t);
    await rec.miss(missed, 0);
    await rec.finish(done, 0);
    await late.trainer.recordAttempt(p, 'adaptive', done, late.now.t);
    expect(await early.trainer.progress.dumpTables()).toEqual(await late.trainer.progress.dumpTables());
  });

  it('waits for a miss that is still being written, and keeps its wrong move', async () => {
    const { sql, trainer, now } = await setup();
    const p = (await trainer.nextPuzzle({ mode: 'adaptive' }, []))!;
    const rec = new AttemptRecorder(trainer, p, 'adaptive', now.t);
    const missed = wrong(p);
    // "Solution" tapped while the wrong move is still shown: that state has no mistake in it.
    await Promise.all([rec.miss(missed, 0), rec.finish(fail(p), 0)]);
    const stored = await rows(sql);
    expect(stored).toHaveLength(1);
    expect(JSON.parse(stored[0]!.wrong_moves)).toEqual(missed.wrongMoves);
  });

  it('stores the attempt at the end when the early write failed', async () => {
    const { sql, trainer, now } = await setup();
    const p = (await trainer.nextPuzzle({ mode: 'adaptive' }, []))!;
    let calls = 0;
    const flaky = {
      recordAttempt: (...a: Parameters<Trainer['recordAttempt']>) =>
        ++calls === 1 ? Promise.reject(new Error('disk')) : trainer.recordAttempt(...a),
      completeAttempt: trainer.completeAttempt.bind(trainer),
    };
    const rec = new AttemptRecorder(flaky, p, 'adaptive', now.t);
    const missed = wrong(p);
    await rec.miss(missed, 0);
    expect((await rec.finish(finishFrom(missed), 0))!.outcome).toBe('failed');
    expect(await rows(sql)).toHaveLength(1);
  });
});

describe('transactions', () => {
  it('serializes concurrent transactions on one connection', async () => {
    const sql = await testDb();
    await sql.exec('CREATE TABLE t(n INTEGER)');
    const order: string[] = [];
    const a = sql.transaction(async () => {
      order.push('a-start');
      await sql.run('INSERT INTO t VALUES (1)');
      await new Promise((r) => setTimeout(r, 10));
      order.push('a-end');
    });
    const b = sql.transaction(async () => {
      order.push('b-start');
      await sql.run('INSERT INTO t VALUES (2)');
      order.push('b-end');
    });
    const c = sql.transaction(async () => {
      throw new Error('boom');
    });
    const d = sql.transaction(async () => sql.run('INSERT INTO t VALUES (3)'));
    await Promise.all([a, b, d]);
    await expect(c).rejects.toThrow('boom');
    expect(order).toEqual(['a-start', 'a-end', 'b-start', 'b-end']);
    expect(await sql.all('SELECT n FROM t ORDER BY n')).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
  });
});

describe('review findings', () => {
  it('skips puzzles that are no longer in the dataset', async () => {
    const { trainer, now } = await setup();
    const p = (await trainer.nextPuzzle({ mode: 'adaptive' }, []))!;
    const q = (await trainer.nextPuzzle({ mode: 'adaptive' }, [p.id]))!;
    await trainer.recordAttempt(p, 'adaptive', fail(p), now.t);
    await trainer.recordAttempt(q, 'adaptive', fail(q), now.t + 1);
    // A review item and a bookmark for a puzzle the dataset does not contain.
    await trainer.progress.saveReview({ ...(await trainer.progress.getReview(p.id))!, puzzleId: 'GONE1' });
    await trainer.progress.setBookmark('GONE1', true, now.t + 5);
    await trainer.progress.setBookmark(q.id, true, now.t);
    now.t += 2 * 86_400_000;
    expect((await trainer.nextPuzzle({ mode: 'review' }, []))?.id).toBeDefined();
    expect((await trainer.nextPuzzle({ mode: 'bookmarks' }, []))?.id).toBe(q.id);
    const w = await trainer.buildWorkout(5);
    await trainer.progress.saveWorkout({ ...w, puzzleIds: ['GONE1', ...w.puzzleIds] }, now.t);
    expect((await trainer.nextPuzzle({ mode: 'workout', day: w.day }, []))?.id).toBe(w.puzzleIds[0]);
  });

  it('keeps rush out of the average solve time', async () => {
    const { trainer, now } = await setup();
    const p = (await trainer.nextPuzzle({ mode: 'adaptive' }, []))!;
    await trainer.recordAttempt(p, 'adaptive', solve(p), now.t - 30_000);
    const q = (await trainer.nextPuzzle({ mode: 'adaptive' }, [p.id]))!;
    await trainer.recordAttempt(q, 'rush', solve(q), now.t - 1_000);
    expect((await trainer.progress.totals()).avgSolveMs).toBe(30_000);
  });

  it('recovers from a corrupt stored rating or workout', async () => {
    const { trainer, now, sql } = await setup();
    await trainer.progress.setKv('player.rating', 'abc');
    expect((await trainer.player()).rating).toBe(1200);
    await trainer.progress.saveWorkout({ day: trainer.today(), minutes: 5, puzzleIds: [], completedIds: [] }, now.t);
    await sql.run("UPDATE workouts SET puzzle_ids = 'x'");
    expect((await trainer.todayWorkout())!.puzzleIds).toEqual([]);
  });
});
