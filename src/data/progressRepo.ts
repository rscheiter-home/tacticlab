import type { Outcome, WrongMove } from '../domain/puzzleSession';
import type { ReviewItem } from '../domain/srs';
import { dedupeWrongMoves, parseWrongMoves } from '../domain/wrongMoves';
import { placeholders, type Sql, type SqlValue } from './sql';

/** All mutable player data. Lives in the main (progress) database. */

export interface AttemptInput {
  puzzleId: string;
  mode: string;
  startedAt: number;
  durationMs: number;
  outcome: Outcome;
  hints: number;
  revealed: boolean;
  rated: boolean;
  puzzleRating: number;
  ratingBefore: number | null;
  ratingAfter: number | null;
  localDay: string;
  categories: string[];
  wrongMoves: WrongMove[];
}

interface ReviewRow {
  puzzle_id: string;
  due_at: number;
  interval_days: number;
  ease: number;
  reps: number;
  lapses: number;
  graduated: number;
  created_at: number;
  updated_at: number;
}

function rowToReview(r: ReviewRow): ReviewItem {
  return {
    puzzleId: r.puzzle_id,
    dueAt: r.due_at,
    intervalDays: r.interval_days,
    ease: r.ease,
    reps: r.reps,
    lapses: r.lapses,
    graduated: r.graduated === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export interface ThemeStat {
  theme: string;
  attempts: number;
  solved: number;
}

export interface Totals {
  attempts: number;
  /** Clean solves (no mistakes, no hints). */
  solved: number;
  /** Solved, including with hints. */
  completed: number;
  uniquePuzzles: number;
  firstTryAttempts: number;
  firstTrySolved: number;
  avgSolveMs: number | null;
  hintAttempts: number;
  totalMs: number;
}

export interface WorkoutRow {
  day: string;
  minutes: number;
  puzzleIds: string[];
  completedIds: string[];
}

export class ProgressRepo {
  constructor(private db: Sql) {}

  transaction<T>(fn: () => Promise<T>): Promise<T> {
    return this.db.transaction(fn);
  }

  // ------------------------------------------------------------ key/value

  async getKv(key: string): Promise<string | null> {
    const r = await this.db.first<{ value: string }>('SELECT value FROM kv WHERE key = ?', [key]);
    return r?.value ?? null;
  }

  async setKv(key: string, value: string): Promise<void> {
    await this.db.run(
      'INSERT INTO kv(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [key, value],
    );
  }

  async getJson<T>(key: string, fallback: T): Promise<T> {
    const raw = await this.getKv(key);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  async setJson(key: string, value: unknown): Promise<void> {
    await this.setKv(key, JSON.stringify(value));
  }

  // ------------------------------------------------------------ attempts

  /** Inserts the attempt and its theme rows. Call inside a transaction. */
  async insertAttempt(a: AttemptInput): Promise<number> {
    const res = await this.db.run(
      `INSERT INTO attempts(puzzle_id, mode, started_at, duration_ms, outcome, hints, revealed, rated,
         puzzle_rating, rating_before, rating_after, local_day, wrong_moves)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        a.puzzleId,
        a.mode,
        a.startedAt,
        Math.round(a.durationMs),
        a.outcome,
        a.hints,
        a.revealed ? 1 : 0,
        a.rated ? 1 : 0,
        a.puzzleRating,
        a.ratingBefore,
        a.ratingAfter,
        a.localDay,
        JSON.stringify(a.wrongMoves),
      ],
    );
    for (const theme of a.categories) {
      await this.db.run('INSERT OR IGNORE INTO attempt_themes(attempt_id, theme) VALUES (?, ?)', [
        res.lastInsertRowId,
        theme,
      ]);
    }
    return res.lastInsertRowId;
  }

  async completeAttempt(
    id: number,
    a: Pick<AttemptInput, 'durationMs' | 'hints' | 'revealed' | 'wrongMoves'>,
  ): Promise<void> {
    await this.db.run('UPDATE attempts SET duration_ms = ?, hints = ?, revealed = ?, wrong_moves = ? WHERE id = ?', [
      Math.round(a.durationMs),
      a.hints,
      a.revealed ? 1 : 0,
      JSON.stringify(a.wrongMoves),
      id,
    ]);
  }

  async attemptCountFor(puzzleId: string): Promise<number> {
    const r = await this.db.first<{ n: number }>('SELECT COUNT(*) AS n FROM attempts WHERE puzzle_id = ?', [puzzleId]);
    return r?.n ?? 0;
  }

  /** Distinct wrong moves recorded for a puzzle, most recent attempt first. Read by analysis only. */
  async wrongMovesFor(puzzleId: string, limit = 5): Promise<WrongMove[]> {
    const rows = await this.db.all<{ wrong_moves: string }>(
      'SELECT wrong_moves FROM attempts WHERE puzzle_id = ? AND wrong_moves IS NOT NULL ORDER BY id DESC LIMIT 20',
      [puzzleId],
    );
    return dedupeWrongMoves(rows.flatMap((r) => parseWrongMoves(r.wrong_moves))).slice(0, limit);
  }

  async recentPuzzleIds(limit: number): Promise<string[]> {
    const rows = await this.db.all<{ puzzle_id: string }>(
      'SELECT puzzle_id FROM attempts ORDER BY id DESC LIMIT ?',
      [limit],
    );
    return rows.map((r) => r.puzzle_id);
  }

  async totals(): Promise<Totals> {
    const t = await this.db.first<{
      attempts: number;
      solved: number;
      completed: number;
      unique_puzzles: number;
      avg_ms: number | null;
      hint_attempts: number;
      total_ms: number | null;
    }>(
      `SELECT COUNT(*) AS attempts,
              COALESCE(SUM(outcome = 'solved'), 0) AS solved,
              COALESCE(SUM(outcome != 'failed'), 0) AS completed,
              COUNT(DISTINCT puzzle_id) AS unique_puzzles,
              AVG(CASE WHEN outcome != 'failed' AND mode != 'rush' THEN duration_ms END) AS avg_ms,
              COALESCE(SUM(hints > 0), 0) AS hint_attempts,
              SUM(duration_ms) AS total_ms
       FROM attempts`,
    );
    const ft = await this.db.first<{ n: number; solved: number }>(
      `SELECT COUNT(*) AS n, COALESCE(SUM(a.outcome = 'solved'), 0) AS solved
       FROM attempts a
       JOIN (SELECT MIN(id) AS id FROM attempts GROUP BY puzzle_id) f ON f.id = a.id`,
    );
    return {
      attempts: t?.attempts ?? 0,
      solved: t?.solved ?? 0,
      completed: t?.completed ?? 0,
      uniquePuzzles: t?.unique_puzzles ?? 0,
      firstTryAttempts: ft?.n ?? 0,
      firstTrySolved: ft?.solved ?? 0,
      avgSolveMs: t?.avg_ms ?? null,
      hintAttempts: t?.hint_attempts ?? 0,
      totalMs: t?.total_ms ?? 0,
    };
  }

  async themeStats(sinceTs = 0): Promise<ThemeStat[]> {
    return this.db.all<ThemeStat>(
      `SELECT t.theme AS theme, COUNT(*) AS attempts, COALESCE(SUM(a.outcome = 'solved'), 0) AS solved
       FROM attempt_themes t JOIN attempts a ON a.id = t.attempt_id
       WHERE a.started_at >= ?
       GROUP BY t.theme ORDER BY attempts DESC`,
      [sinceTs],
    );
  }

  async activeDays(): Promise<string[]> {
    const rows = await this.db.all<{ local_day: string }>('SELECT DISTINCT local_day FROM attempts ORDER BY local_day');
    return rows.map((r) => r.local_day);
  }

  async dailyActivity(fromDay: string): Promise<{ day: string; attempts: number; solved: number }[]> {
    return this.db.all(
      `SELECT local_day AS day, COUNT(*) AS attempts, COALESCE(SUM(outcome = 'solved'), 0) AS solved
       FROM attempts WHERE local_day >= ? GROUP BY local_day ORDER BY local_day`,
      [fromDay],
    );
  }

  async ratingHistory(limit = 500): Promise<{ at: number; rating: number }[]> {
    const rows = await this.db.all<{ at: number; rating: number }>(
      `SELECT started_at AS at, rating_after AS rating FROM attempts
       WHERE rated = 1 AND rating_after IS NOT NULL ORDER BY id DESC LIMIT ?`,
      [limit],
    );
    return rows.reverse();
  }

  async recentAttempts(limit: number): Promise<
    { puzzleId: string; outcome: Outcome; startedAt: number; puzzleRating: number; mode: string }[]
  > {
    return this.db.all(
      `SELECT puzzle_id AS puzzleId, outcome, started_at AS startedAt, puzzle_rating AS puzzleRating, mode
       FROM attempts ORDER BY id DESC LIMIT ?`,
      [limit],
    );
  }

  /** The latest attempt of each puzzle, newest first. */
  async recentPuzzles(
    limit: number,
  ): Promise<{ puzzleId: string; outcome: Outcome; startedAt: number; mode: string }[]> {
    return this.db.all(
      `SELECT puzzle_id AS puzzleId, outcome, started_at AS startedAt, mode FROM attempts
       WHERE id IN (SELECT MAX(id) FROM attempts GROUP BY puzzle_id) ORDER BY id DESC LIMIT ?`,
      [limit],
    );
  }

  // ------------------------------------------------------------ review queue

  async getReview(puzzleId: string): Promise<ReviewItem | null> {
    const r = await this.db.first<ReviewRow>('SELECT * FROM review_items WHERE puzzle_id = ?', [puzzleId]);
    return r ? rowToReview(r) : null;
  }

  async saveReview(item: ReviewItem): Promise<void> {
    await this.db.run(
      `INSERT INTO review_items(puzzle_id, due_at, interval_days, ease, reps, lapses, graduated, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)
       ON CONFLICT(puzzle_id) DO UPDATE SET
         due_at = excluded.due_at, interval_days = excluded.interval_days, ease = excluded.ease,
         reps = excluded.reps, lapses = excluded.lapses, graduated = excluded.graduated,
         updated_at = excluded.updated_at`,
      [
        item.puzzleId,
        item.dueAt,
        item.intervalDays,
        item.ease,
        item.reps,
        item.lapses,
        item.graduated ? 1 : 0,
        item.createdAt,
        item.updatedAt,
      ],
    );
  }

  async removeReview(puzzleId: string): Promise<void> {
    await this.db.run('DELETE FROM review_items WHERE puzzle_id = ?', [puzzleId]);
  }

  async dueReviews(now: number, limit = 200): Promise<ReviewItem[]> {
    const rows = await this.db.all<ReviewRow>(
      'SELECT * FROM review_items WHERE graduated = 0 AND due_at <= ? ORDER BY due_at LIMIT ?',
      [now, limit],
    );
    return rows.map(rowToReview);
  }

  async reviewCounts(now: number): Promise<{ due: number; scheduled: number; graduated: number }> {
    const r = await this.db.first<{ due: number; scheduled: number; graduated: number }>(
      `SELECT COALESCE(SUM(graduated = 0 AND due_at <= ?), 0) AS due,
              COALESCE(SUM(graduated = 0 AND due_at > ?), 0) AS scheduled,
              COALESCE(SUM(graduated = 1), 0) AS graduated
       FROM review_items`,
      [now, now],
    );
    return r ?? { due: 0, scheduled: 0, graduated: 0 };
  }

  async upcomingReviews(now: number, limit = 100): Promise<ReviewItem[]> {
    const rows = await this.db.all<ReviewRow>(
      'SELECT * FROM review_items WHERE graduated = 0 AND due_at > ? ORDER BY due_at LIMIT ?',
      [now, limit],
    );
    return rows.map(rowToReview);
  }

  /** Category keys for a set of puzzles (from the attached puzzle DB). */
  async puzzleThemes(ids: string[]): Promise<Map<string, string[]>> {
    const out = new Map<string, string[]>();
    if (ids.length === 0) return out;
    const rows = await this.db.all<{ id: string; themes: string }>(
      `SELECT id, themes FROM pz.puzzles WHERE id IN (${placeholders(ids.length)})`,
      ids,
    );
    for (const r of rows) out.set(r.id, r.themes.split(' '));
    return out;
  }

  // ------------------------------------------------------------ bookmarks

  async isBookmarked(puzzleId: string): Promise<boolean> {
    const r = await this.db.first<{ n: number }>('SELECT COUNT(*) AS n FROM bookmarks WHERE puzzle_id = ?', [puzzleId]);
    return (r?.n ?? 0) > 0;
  }

  async setBookmark(puzzleId: string, on: boolean, now: number): Promise<void> {
    if (on) {
      await this.db.run('INSERT OR IGNORE INTO bookmarks(puzzle_id, created_at) VALUES (?, ?)', [puzzleId, now]);
    } else {
      await this.db.run('DELETE FROM bookmarks WHERE puzzle_id = ?', [puzzleId]);
    }
  }

  async bookmarks(): Promise<{ puzzleId: string; createdAt: number }[]> {
    return this.db.all('SELECT puzzle_id AS puzzleId, created_at AS createdAt FROM bookmarks ORDER BY created_at DESC');
  }

  // ------------------------------------------------------------ rush / bests

  async personalBest(mode: string): Promise<{ score: number; achievedAt: number } | null> {
    return this.db.first('SELECT score, achieved_at AS achievedAt FROM personal_bests WHERE mode = ?', [mode]);
  }

  /** Records a rush run; returns true if it is a new personal best. */
  async recordRush(startedAt: number, score: number, strikes: number, now: number): Promise<boolean> {
    return this.db.transaction(async () => {
      await this.db.run('INSERT INTO rush_runs(started_at, score, strikes) VALUES (?,?,?)', [startedAt, score, strikes]);
      const best = await this.personalBest('rush');
      if (!best || score > best.score) {
        await this.db.run(
          `INSERT INTO personal_bests(mode, score, achieved_at) VALUES ('rush', ?, ?)
           ON CONFLICT(mode) DO UPDATE SET score = excluded.score, achieved_at = excluded.achieved_at`,
          [score, now],
        );
        return score > 0;
      }
      return false;
    });
  }

  async rushRuns(limit = 20): Promise<{ startedAt: number; score: number }[]> {
    return this.db.all('SELECT started_at AS startedAt, score FROM rush_runs ORDER BY id DESC LIMIT ?', [limit]);
  }

  // ------------------------------------------------------------ workouts

  async getWorkout(day: string): Promise<WorkoutRow | null> {
    const r = await this.db.first<{ day: string; minutes: number; puzzle_ids: string; completed_ids: string }>(
      'SELECT day, minutes, puzzle_ids, completed_ids FROM workouts WHERE day = ?',
      [day],
    );
    if (!r) return null;
    return {
      day: r.day,
      minutes: r.minutes,
      puzzleIds: parseIdList(r.puzzle_ids),
      completedIds: parseIdList(r.completed_ids),
    };
  }

  async saveWorkout(w: WorkoutRow, now: number): Promise<void> {
    await this.db.run(
      `INSERT INTO workouts(day, minutes, puzzle_ids, completed_ids, created_at) VALUES (?,?,?,?,?)
       ON CONFLICT(day) DO UPDATE SET minutes = excluded.minutes, puzzle_ids = excluded.puzzle_ids,
         completed_ids = excluded.completed_ids`,
      [w.day, w.minutes, JSON.stringify(w.puzzleIds), JSON.stringify(w.completedIds), now],
    );
  }

  // ------------------------------------------------------------ export / import

  static readonly TABLES = [
    'kv',
    'attempts',
    'attempt_themes',
    'review_items',
    'bookmarks',
    'personal_bests',
    'rush_runs',
    'workouts',
    'games',
    'game_ratings',
  ] as const;

  /** Gameplay tables, and the settings keys that belong to them. */
  private static readonly GAME_TABLES: readonly string[] = ['games', 'game_ratings'];

  async dumpTables(): Promise<Record<string, Record<string, SqlValue>[]>> {
    const out: Record<string, Record<string, SqlValue>[]> = {};
    for (const t of ProgressRepo.TABLES) {
      out[t] = await this.db.all<Record<string, SqlValue>>(`SELECT * FROM ${t}`);
    }
    return out;
  }

  /**
   * Replaces all progress with the given rows, atomically. Backups made before
   * games existed do not mention them; `keepGames` leaves the games on this
   * device alone in that case.
   */
  async replaceAll(tables: Record<string, Record<string, SqlValue>[]>, keepGames = false): Promise<void> {
    await this.db.transaction(async () => {
      for (const t of [...ProgressRepo.TABLES].reverse()) {
        if (keepGames && ProgressRepo.GAME_TABLES.includes(t)) continue;
        await this.db.run(`DELETE FROM ${t}${keepGames && t === 'kv' ? " WHERE key NOT LIKE 'game.%'" : ''}`);
      }
      for (const t of ProgressRepo.TABLES) {
        for (const row of tables[t] ?? []) {
          const cols = Object.keys(row);
          if (cols.length === 0) continue;
          for (const c of cols) if (!/^[a-z_]+$/.test(c)) throw new Error(`Invalid column name: ${c}`);
          await this.db.run(
            `INSERT INTO ${t}(${cols.join(',')}) VALUES (${placeholders(cols.length)})`,
            cols.map((c) => row[c] ?? null),
          );
        }
      }
    });
  }

  async resetAll(): Promise<void> {
    await this.replaceAll({});
    await this.clearEngineData();
  }

  /** Deletes stored engine results only. Games, ratings and puzzle progress stay. */
  async clearEngineData(): Promise<void> {
    await this.db.transaction(async () => {
      await this.db.run('DELETE FROM analysis_cache');
      await this.db.run('DELETE FROM game_analysis');
      await this.db.run("UPDATE games SET analysis_state = 'none', summary = NULL");
    });
  }
}

/** Parses a stored JSON id list, tolerating corrupt values (for example from a hand-edited import). */
function parseIdList(raw: string): string[] {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
