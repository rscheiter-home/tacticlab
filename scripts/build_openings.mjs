/**
 * Builds src/domain/game/openingsData.json from the lichess-org/chess-openings
 * dataset (CC0). Download a.tsv to e.tsv into data/raw/openings first, then run
 * from the repo root (Node 22.18 or newer, which runs TypeScript files):
 *
 *   node scripts/build_openings.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';

import { hashKey, MAX_BOOK_PLY, positionKey } from '../src/domain/game/openings.ts';

const SOURCE_COMMIT = '48a8c0e733facfdc9a3723fe882e51ec28014074';
const seen = new Map();
const out = [];
let rows = 0;
let deepest = 0;
for (const f of 'abcde') {
  for (const line of readFileSync(`data/raw/openings/${f}.tsv`, 'utf8').trim().split('\n').slice(1)) {
    const [eco, name, pgn] = line.split('\t');
    rows++;
    const chess = new Chess();
    for (const san of pgn.split(/\s+/).filter((t) => !/^\d+\.+$/.test(t))) chess.move(san);
    deepest = Math.max(deepest, chess.history().length);
    const key = positionKey(chess.fen());
    const hash = hashKey(key);
    if (seen.has(hash)) {
      if (seen.get(hash) !== key) throw new Error(`Hash collision: ${key}`);
      continue; // the same position by another move order: the first name wins
    }
    if (name.includes('|')) throw new Error(`Unexpected separator in ${name}`);
    seen.set(hash, key);
    out.push(`${hash}|${eco}|${name}`);
  }
}
if (deepest > MAX_BOOK_PLY) throw new Error(`MAX_BOOK_PLY must be at least ${deepest}`);
writeFileSync(
  'src/domain/game/openingsData.json',
  `${JSON.stringify({ source: `lichess-org/chess-openings@${SOURCE_COMMIT} (CC0-1.0)`, lines: out.join('\n') })}\n`,
);
console.log(`${out.length} positions from ${rows} rows, deepest ply ${deepest}`);
