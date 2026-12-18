/**
 * Minimal async SQL interface. The app implements it with expo-sqlite; the
 * integration tests implement it with Node's built-in node:sqlite, so the
 * same repository code and SQL run in both.
 */

export type SqlValue = string | number | null;
export type SqlParams = SqlValue[];

export interface Sql {
  all<T>(sql: string, params?: SqlParams): Promise<T[]>;
  first<T>(sql: string, params?: SqlParams): Promise<T | null>;
  run(sql: string, params?: SqlParams): Promise<{ changes: number; lastInsertRowId: number }>;
  exec(sql: string): Promise<void>;
  /** Runs fn inside BEGIN/COMMIT, rolling back on error. */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}

/** Shared transaction helper for drivers without native support. */
export async function runTransaction<T>(db: Pick<Sql, 'exec'>, fn: () => Promise<T>): Promise<T> {
  await db.exec('BEGIN');
  try {
    const result = await fn();
    await db.exec('COMMIT');
    return result;
  } catch (e) {
    await db.exec('ROLLBACK');
    throw e;
  }
}

export function placeholders(n: number): string {
  return Array.from({ length: n }, () => '?').join(',');
}
