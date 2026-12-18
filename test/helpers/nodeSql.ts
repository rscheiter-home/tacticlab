import { transactionQueue, type Sql, type SqlParams } from '../../src/data/sql';
import { migrate } from '../../src/data/migrations';

// node:sqlite is built into Node 22.5+; loaded lazily so Jest's resolver is bypassed.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => {
    exec(sql: string): void;
    prepare(sql: string): {
      all(...p: unknown[]): unknown[];
      get(...p: unknown[]): unknown;
      run(...p: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
    };
    close(): void;
  };
};

/** Sql implementation over node:sqlite, mirroring the expo-sqlite wrapper. */
export function nodeSql(path = ':memory:'): Sql & { close(): void } {
  const db = new DatabaseSync(path);
  const norm = <T>(row: unknown) => (row ? ({ ...(row as object) } as T) : null);
  const sql: Sql & { close(): void } = {
    all: async <T>(q: string, p: SqlParams = []) =>
      db
        .prepare(q)
        .all(...p)
        .map((r) => norm<T>(r)!) as T[],
    first: async <T>(q: string, p: SqlParams = []) => norm<T>(db.prepare(q).get(...p)),
    run: async (q: string, p: SqlParams = []) => {
      const r = db.prepare(q).run(...p);
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    exec: async (q: string) => db.exec(q),
    transaction: (fn) => transaction(fn),
    close: () => db.close(),
  };
  const transaction = transactionQueue(sql);
  return sql;
}

export const FIXTURE_DB = `${__dirname}/../fixtures/puzzles-fixture.db`;

/** In-memory progress DB with the fixture puzzle DB attached as "pz". */
export async function testDb(puzzleDb = FIXTURE_DB) {
  const sql = nodeSql();
  await sql.exec(`ATTACH DATABASE '${puzzleDb}' AS pz`);
  await migrate(sql);
  return sql;
}
