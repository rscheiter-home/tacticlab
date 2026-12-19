import type { AnalysisCache, CacheEntry } from '../engine/Analyzer';
import type { Sql } from './sql';

/**
 * Bounded engine result cache (least recently used rows are dropped). It is
 * derived data: not part of progress exports, and safe to delete at any time.
 */
export class AnalysisCacheRepo implements AnalysisCache {
  constructor(
    private readonly db: Sql,
    private readonly maxRows: number,
    private readonly now: () => number = () => Date.now(),
  ) {}

  async get(key: string): Promise<CacheEntry | null> {
    const row = await this.db.first<{ entry: string }>('SELECT entry FROM analysis_cache WHERE key = ?', [key]);
    if (!row) return null;
    const entry = parseEntry(row.entry);
    if (entry) await this.db.run('UPDATE analysis_cache SET used_at = ? WHERE key = ?', [this.now(), key]);
    return entry;
  }

  async set(key: string, entry: CacheEntry): Promise<void> {
    await this.db.run(
      `INSERT INTO analysis_cache(key, entry, used_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET entry = excluded.entry, used_at = excluded.used_at`,
      [key, JSON.stringify(entry), this.now()],
    );
    await this.db.run(
      `DELETE FROM analysis_cache WHERE key IN
         (SELECT key FROM analysis_cache ORDER BY used_at DESC, rowid DESC LIMIT -1 OFFSET ?)`,
      [this.maxRows],
    );
  }
}

function parseEntry(raw: string): CacheEntry | null {
  try {
    const e = JSON.parse(raw) as CacheEntry;
    return typeof e.movetimeMs === 'number' && Array.isArray(e.result?.lines) ? e : null;
  } catch {
    return null;
  }
}
