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

/**
 * Returns a transaction function that runs transactions one at a time on a
 * single connection. SQLite has no nested transactions, and independent
 * async callers (for example a rush attempt and the rush result) can
 * otherwise interleave BEGINs on the same connection. Transactions must not
 * call the returned function re-entrantly: that would wait on itself.
 */
export function transactionQueue(db: Pick<Sql, 'exec'>): Sql['transaction'] {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const result = tail.then(() => runTransaction(db, fn));
    tail = result.catch(() => undefined);
    return result;
  };
}

export function placeholders(n: number): string {
  return Array.from({ length: n }, () => '?').join(',');
}
