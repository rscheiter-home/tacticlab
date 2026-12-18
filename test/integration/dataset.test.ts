import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { DATASET_INFO } from '../../src/data/datasetInfo';
import { PuzzleRepo, rowToPuzzle } from '../../src/data/puzzleRepo';
import { preparePuzzle, validatePuzzle } from '../../src/domain/puzzle';
import { THEME_CATEGORIES } from '../../src/domain/themes';
import { testDb } from '../helpers/nodeSql';

/**
 * Integrity checks on the bundled production database (assets/db/puzzles.db).
 * Every puzzle is replayed with chess.js, the same library the app uses.
 */
const PROD_DB = `${__dirname}/../../assets/db/puzzles.db`;

jest.setTimeout(120_000);

describe('production puzzle database', () => {
  it('matches the generated dataset info checksum', () => {
    const sha = createHash('sha256').update(readFileSync(PROD_DB)).digest('hex');
    expect(sha).toBe(DATASET_INFO.sha256);
  });

  it('contains ~50,000 puzzles with metadata', async () => {
    const sql = await testDb(PROD_DB);
    const repo = new PuzzleRepo(sql);
    expect(await repo.count()).toBe(DATASET_INFO.puzzleCount);
    expect(DATASET_INFO.puzzleCount).toBeGreaterThanOrEqual(45_000);
    const meta = await repo.meta();
    expect(meta['dataset_version']).toBe(DATASET_INFO.version);
    expect(meta['license']).toMatch(/CC0/);
  });

  it('every puzzle is valid, playable and correctly oriented', async () => {
    const sql = await testDb(PROD_DB);
    const rows = await sql.all<Parameters<typeof rowToPuzzle>[0]>('SELECT * FROM pz.puzzles');
    const failures: string[] = [];
    for (const r of rows) {
      const p = rowToPuzzle(r);
      const err = validatePuzzle(p);
      if (err) failures.push(`${p.id}: ${err}`);
      const prepared = preparePuzzle(p);
      // The side that moves first in the FEN makes the setup move; the player is the other side.
      const fenTurn = p.fen.split(' ')[1];
      if (prepared.playerColor === fenTurn) failures.push(`${p.id}: orientation`);
      if (prepared.solution.length % 2 !== 1) failures.push(`${p.id}: solution must end on a player move`);
    }
    expect(failures).toEqual([]);
  });

  it('covers every rating band from 600 to 2500 and every category', async () => {
    const sql = await testDb(PROD_DB);
    const bands = await sql.all<{ band: number; n: number }>(
      'SELECT (rating / 100) * 100 AS band, COUNT(*) AS n FROM pz.puzzles GROUP BY band',
    );
    const byBand = new Map(bands.map((b) => [b.band, b.n]));
    for (let b = 600; b <= 2500; b += 100) expect(byBand.get(b) ?? 0).toBeGreaterThanOrEqual(1500);
    const repo = new PuzzleRepo(sql);
    for (const c of THEME_CATEGORIES) {
      expect([c.key, await repo.countMatching(0, 4000, [c.key])]).toEqual([c.key, expect.any(Number)]);
      expect(await repo.countMatching(0, 4000, [c.key])).toBeGreaterThanOrEqual(150);
    }
  });

  it('selects puzzles quickly', async () => {
    const sql = await testDb(PROD_DB);
    const repo = new PuzzleRepo(sql);
    const t0 = performance.now();
    for (let i = 0; i < 100; i++) {
      const p = await repo.findOne({
        targetRating: 600 + i * 20,
        window: 50,
        preferUnseen: true,
        tags: i % 2 ? ['fork'] : [],
      });
      expect(p).not.toBeNull();
    }
    const perQuery = (performance.now() - t0) / 100;
    // Desktop budget; device is ~5-10x slower and still well under a frame budget.
    expect(perQuery).toBeLessThan(5);
  });
});
