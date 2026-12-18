import { EXPORT_FORMAT, EXPORT_VERSION } from '../config';

/**
 * Progress export file (JSON). Documented in docs/ARCHITECTURE.md.
 *
 * {
 *   "format": "tacticlab-progress",
 *   "version": 1,
 *   "exportedAt": "2026-12-17T10:00:00.000Z",
 *   "app": { "name": "TacticLab", "version": "1.0.0", "schemaVersion": 1 },
 *   "puzzleDataset": "lichess-2026-12-02-50k",
 *   "tables": { "kv": [...], "attempts": [...], ... }
 * }
 */

export type Row = Record<string, string | number | null>;

export interface ProgressExport {
  format: typeof EXPORT_FORMAT;
  version: number;
  exportedAt: string;
  app: { name: string; version: string; schemaVersion: number };
  puzzleDataset: string | null;
  tables: Record<string, Row[]>;
}

export const REQUIRED_TABLES = ['kv', 'attempts', 'review_items', 'bookmarks'] as const;

export function buildExport(
  tables: Record<string, Row[]>,
  app: ProgressExport['app'],
  puzzleDataset: string | null,
  now: Date,
): ProgressExport {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    app,
    puzzleDataset,
    tables,
  };
}

export class ImportError extends Error {}

/** Parse and validate an export file. Throws ImportError with a readable message. */
export function parseExport(text: string, currentSchemaVersion: number): ProgressExport {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ImportError('This file is not valid JSON.');
  }
  if (!data || typeof data !== 'object') throw new ImportError('This file is not a progress export.');
  const d = data as Partial<ProgressExport>;
  if (d.format !== EXPORT_FORMAT) throw new ImportError('This file is not a TacticLab progress export.');
  if (typeof d.version !== 'number' || d.version > EXPORT_VERSION) {
    throw new ImportError('This export was made by a newer version of the app. Please update first.');
  }
  if (!d.app || typeof d.app.schemaVersion !== 'number' || d.app.schemaVersion > currentSchemaVersion) {
    throw new ImportError('This export uses a newer database schema. Please update the app first.');
  }
  if (!d.tables || typeof d.tables !== 'object') throw new ImportError('The export has no data.');
  for (const t of REQUIRED_TABLES) {
    if (!Array.isArray(d.tables[t])) throw new ImportError(`The export is missing the "${t}" table.`);
  }
  for (const [name, rows] of Object.entries(d.tables)) {
    if (!Array.isArray(rows)) throw new ImportError(`Table "${name}" is malformed.`);
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new ImportError(`Table "${name}" contains an invalid row.`);
      }
      for (const v of Object.values(row as object)) {
        if (v !== null && typeof v !== 'string' && typeof v !== 'number') {
          throw new ImportError(`Table "${name}" contains an unsupported value.`);
        }
      }
    }
  }
  return d as ProgressExport;
}
