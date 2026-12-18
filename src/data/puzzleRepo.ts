import type { PuzzleRecord } from '../domain/puzzle';
import { categoryByKey } from '../domain/themes';
import type { PuzzleQuery } from '../domain/training';
import { placeholders, type Sql, type SqlValue } from './sql';

/**
 * Read-only access to the bundled puzzle database, attached as schema "pz".
 * Schema is produced by pipeline/build_db.py (see docs/ARCHITECTURE.md).
 */

interface PuzzleRow {
  id: string;
  fen: string;
  moves: string;
  rating: number;
  rating_dev: number;
  popularity: number;
  nb_plays: number;
  themes: string;
  game_url: string;
  opening_tags: string | null;
}

const COLS = 'p.id, p.fen, p.moves, p.rating, p.rating_dev, p.popularity, p.nb_plays, p.themes, p.game_url, p.opening_tags';

export function rowToPuzzle(r: PuzzleRow): PuzzleRecord {
  return {
    id: r.id,
    fen: r.fen,
    moves: r.moves.split(' ').filter(Boolean),
    rating: r.rating,
    ratingDeviation: r.rating_dev,
    popularity: r.popularity,
    nbPlays: r.nb_plays,
    themes: r.themes.split(' ').filter(Boolean),
    gameUrl: r.game_url,
    openingTags: (r.opening_tags ?? '').split(' ').filter(Boolean),
  };
}

export interface ThemeCount {
  theme: string;
  count: number;
  minRating: number;
  maxRating: number;
}

/** Expand category keys (e.g. "mateIn3plus") into raw Lichess tags. */
export function expandTags(keys: string[]): string[] {
  const tags = new Set<string>();
  for (const k of keys) {
    const cat = categoryByKey(k);
    if (cat) cat.tags.forEach((t) => tags.add(t));
    else tags.add(k);
  }
  return [...tags];
}

const RND_MAX = 2 ** 31;

export class PuzzleRepo {
  constructor(
    private db: Sql,
    private random: () => number = Math.random,
  ) {}

  async getById(id: string): Promise<PuzzleRecord | null> {
    const r = await this.db.first<PuzzleRow>(`SELECT ${COLS} FROM pz.puzzles p WHERE p.id = ?`, [id]);
    return r ? rowToPuzzle(r) : null;
  }

  async getMany(ids: string[]): Promise<PuzzleRecord[]> {
    if (ids.length === 0) return [];
    const rows = await this.db.all<PuzzleRow>(
      `SELECT ${COLS} FROM pz.puzzles p WHERE p.id IN (${placeholders(ids.length)})`,
      ids,
    );
    const byId = new Map(rows.map((r) => [r.id, rowToPuzzle(r)]));
    return ids.map((id) => byId.get(id)).filter((p): p is PuzzleRecord => !!p);
  }

  async count(): Promise<number> {
    const r = await this.db.first<{ n: number }>('SELECT COUNT(*) AS n FROM pz.puzzles');
    return r?.n ?? 0;
  }

  async meta(): Promise<Record<string, string>> {
    const rows = await this.db.all<{ key: string; value: string }>('SELECT key, value FROM pz.meta');
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }

  async themeCounts(): Promise<ThemeCount[]> {
    const rows = await this.db.all<{ theme: string; count: number; min_rating: number; max_rating: number }>(
      'SELECT theme, count, min_rating, max_rating FROM pz.themes ORDER BY count DESC',
    );
    return rows.map((r) => ({ theme: r.theme, count: r.count, minRating: r.min_rating, maxRating: r.max_rating }));
  }

  async countMatching(minRating: number, maxRating: number, categoryKeys: string[]): Promise<number> {
    if (categoryKeys.length === 0) {
      const r = await this.db.first<{ n: number }>(
        'SELECT COUNT(*) AS n FROM pz.puzzles WHERE rating BETWEEN ? AND ?',
        [minRating, maxRating],
      );
      return r?.n ?? 0;
    }
    const tags = expandTags(categoryKeys);
    const r = await this.db.first<{ n: number }>(
      `SELECT COUNT(DISTINCT puzzle_id) AS n FROM pz.puzzle_themes
       WHERE theme IN (${placeholders(tags.length)}) AND rating BETWEEN ? AND ?`,
      [...tags, minRating, maxRating],
    );
    return r?.n ?? 0;
  }

  /**
   * Pick one puzzle near the target rating. Tries progressively wider windows
   * (x1, x2, x4, x8); with preferUnseen it first looks for never-attempted
   * puzzles, then accepts seen ones. Randomness comes from the precomputed
   * rnd column so selection is cheap and needs no ORDER BY RANDOM().
   */
  async findOne(q: PuzzleQuery): Promise<PuzzleRecord | null> {
    const passes = q.preferUnseen ? [true, false] : [false];
    for (const unseenOnly of passes) {
      for (const mult of [1, 2, 4, 8]) {
        let lo = q.targetRating - q.window * mult;
        let hi = q.targetRating + q.window * mult;
        if (q.minRating !== undefined) lo = Math.max(lo, q.minRating);
        if (q.maxRating !== undefined) hi = Math.min(hi, q.maxRating);
        if (lo > hi) continue;
        const found = await this.pick(lo, hi, q, unseenOnly);
        if (found) return found;
      }
    }
    // Target outside the dataset's range (e.g. a very strong player): take
    // the closest-rated puzzles that satisfy the hard bounds.
    const lo = q.minRating ?? 0;
    const hi = q.maxRating ?? 10_000;
    for (const unseenOnly of passes) {
      const found = await this.pick(lo, hi, q, unseenOnly, q.targetRating);
      if (found) return found;
    }
    return null;
  }

  private async pick(
    lo: number,
    hi: number,
    q: PuzzleQuery,
    unseenOnly: boolean,
    nearest?: number,
  ): Promise<PuzzleRecord | null> {
    const pivot = Math.floor(this.random() * RND_MAX);
    const exclude = q.excludeIds ?? [];
    const tags = q.tags && q.tags.length ? expandTags(q.tags) : [];

    const where: string[] = [];
    const params: SqlValue[] = [];
    let from: string;
    if (tags.length) {
      from = 'pz.puzzle_themes t JOIN pz.puzzles p ON p.id = t.puzzle_id';
      where.push(`t.theme IN (${placeholders(tags.length)})`, 't.rating BETWEEN ? AND ?');
      params.push(...tags, lo, hi);
    } else {
      from = 'pz.puzzles p';
      where.push('p.rating BETWEEN ? AND ?');
      params.push(lo, hi);
    }
    if (exclude.length) {
      where.push(`p.id NOT IN (${placeholders(exclude.length)})`);
      params.push(...exclude);
    }
    if (unseenOnly) where.push('NOT EXISTS (SELECT 1 FROM attempts a WHERE a.puzzle_id = p.id)');

    const base = `SELECT ${COLS} FROM ${from} WHERE ${where.join(' AND ')}`;
    if (nearest !== undefined) {
      const rows = await this.db.all<PuzzleRow>(`${base} ORDER BY ABS(p.rating - ?) LIMIT 20`, [...params, nearest]);
      const row = rows[Math.floor(this.random() * rows.length)];
      return row ? rowToPuzzle(row) : null;
    }
    const after = await this.db.first<PuzzleRow>(`${base} AND p.rnd >= ? ORDER BY p.rnd LIMIT 1`, [...params, pivot]);
    if (after) return rowToPuzzle(after);
    const before = await this.db.first<PuzzleRow>(`${base} AND p.rnd < ? ORDER BY p.rnd LIMIT 1`, [...params, pivot]);
    return before ? rowToPuzzle(before) : null;
  }
}
