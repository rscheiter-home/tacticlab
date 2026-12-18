import { Asset } from 'expo-asset';
import { Directory, File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';

import { DATASET_INFO } from './datasetInfo';
import { migrate } from './migrations';
import { transactionQueue, type Sql, type SqlParams } from './sql';

/**
 * Opens the two databases:
 *  - progress.db: mutable player data, main schema, migrated in place.
 *  - puzzles-<version>.db: read-only puzzle data, copied from the bundled
 *    asset on first launch (or when the dataset version changes) and
 *    ATTACHed as "pz". Old puzzle files are deleted after an upgrade, but
 *    progress.db is never touched by a dataset update.
 */

const PROGRESS_DB = 'progress.db';
const puzzleDbName = () => `puzzles-${DATASET_INFO.version}.db`;

function toUri(pathOrUri: string): string {
  return pathOrUri.startsWith('file://') ? pathOrUri : `file://${pathOrUri}`;
}

function toPath(uri: string): string {
  return decodeURIComponent(uri.replace(/^file:\/\//, ''));
}

export function wrapExpoDb(db: SQLite.SQLiteDatabase): Sql {
  const sql: Sql = {
    all: (q, params: SqlParams = []) => db.getAllAsync(q, params),
    first: (q, params: SqlParams = []) => db.getFirstAsync(q, params),
    run: async (q, params: SqlParams = []) => {
      const r = await db.runAsync(q, params);
      return { changes: r.changes, lastInsertRowId: r.lastInsertRowId };
    },
    exec: (q) => db.execAsync(q),
    transaction: (fn) => transaction(fn),
  };
  const transaction = transactionQueue(sql);
  return sql;
}

async function ensurePuzzleFile(dir: Directory): Promise<File> {
  const target = new File(dir, puzzleDbName());
  if (target.exists && target.size > 0) return target;

  const asset = Asset.fromModule(require('../../assets/db/puzzles.db'));
  await asset.downloadAsync();
  if (!asset.localUri) throw new Error('Puzzle database asset could not be loaded.');
  const tmp = new File(dir, `${puzzleDbName()}.tmp`);
  if (tmp.exists) tmp.delete();
  await new File(asset.localUri).copy(tmp);
  await tmp.move(target);

  // Remove puzzle databases from older dataset versions.
  for (const entry of dir.list()) {
    if (entry instanceof File && /^puzzles-.*\.db$/.test(entry.name) && entry.name !== target.name) {
      entry.delete();
    }
  }
  return target;
}

export interface OpenedDb {
  sql: Sql;
  raw: SQLite.SQLiteDatabase;
}

export async function openDatabases(): Promise<OpenedDb> {
  const raw = await SQLite.openDatabaseAsync(PROGRESS_DB);
  await raw.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const dir = new Directory(toUri(raw.databasePath).replace(/\/[^/]+$/, ''));
  const puzzleFile = await ensurePuzzleFile(dir);
  const attached = await raw.getAllAsync<{ name: string }>('PRAGMA database_list');
  if (!attached.some((d) => d.name === 'pz')) {
    await raw.runAsync('ATTACH DATABASE ? AS pz', [toPath(puzzleFile.uri)]);
  }
  const sql = wrapExpoDb(raw);
  await migrate(sql);
  return { sql, raw };
}
