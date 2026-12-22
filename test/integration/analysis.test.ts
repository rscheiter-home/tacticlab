import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { AnalysisCacheRepo } from '../../src/data/analysisCacheRepo';
import { migrate, MIGRATIONS } from '../../src/data/migrations';
import { ProgressRepo } from '../../src/data/progressRepo';
import { PuzzleRepo } from '../../src/data/puzzleRepo';
import { explain } from '../../src/domain/analysis/explain';
import { preparePuzzle } from '../../src/domain/puzzle';
import { playMove, revealSolution, startSession } from '../../src/domain/puzzleSession';
import { Analyzer, type CacheEntry } from '../../src/engine/Analyzer';
import { EngineCancelled, EngineService } from '../../src/engine/EngineService';
import { ENGINE_ID } from '../../src/engine/engineInfo';
import { Trainer } from '../../src/services/trainer';
import { ENGINE_JS, NodeEngineTransport } from '../helpers/nodeEngine';
import { nodeSql, testDb } from '../helpers/nodeSql';

/** Runs the exact engine build that ships in the app. */
jest.setTimeout(60_000);

const t = new NodeEngineTransport();
const engine = new EngineService(t);
const analyzer = new Analyzer(engine);
afterAll(() => engine.dispose());

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const best = async (rootFen: string, opts: object = {}) =>
  (await analyzer.analyze({ rootFen, movetimeMs: 300, ...opts }).result).lines[0]!;

describe('real engine', () => {
  it('starts and reports its version', async () => {
    await engine.init();
    expect(engine.version).toMatch(/^Stockfish 19/);
  });

  it('finds mate in one, and mates for Black, from the right perspective', async () => {
    const w = await best('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
    expect(w.moves[0]!.san).toBe('Rd8#');
    expect(w.score).toEqual({ kind: 'mate', winner: 'w', moves: 1 });
    const b = await best('3r2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1');
    expect(b.score).toEqual({ kind: 'mate', winner: 'b', moves: 1 });
  });

  it("gives centipawn scores from White's side whoever moves", async () => {
    const blackUpAQueen = '4k3/3q4/8/8/8/8/4P3/4K3';
    for (const turn of ['w', 'b']) {
      const l = await best(`${blackUpAQueen} ${turn} - - 0 1`);
      expect(l.score.kind === 'mate' ? l.score.winner === 'b' : l.score.cp < -100).toBe(true);
    }
  });

  it('handles promotion, castling and en passant', async () => {
    expect((await best('7k/P5pp/8/8/8/8/8/K7 w - - 0 1')).moves[0]!.san).toMatch(/^a8=[QR]#$/);
    const castle = await best('r3k2r/pppq1ppp/8/8/8/8/PPPQ1PPP/R3K2R w KQkq - 0 1', { searchMoves: ['e1g1'] });
    expect(castle.moves[0]!.san).toBe('O-O');
    const ep = await best('rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3', { searchMoves: ['e5f6'] });
    expect(ep.moves[0]!.san).toBe('exf6');
  });

  it('returns three distinct lines and evaluates a named move outside the top three', async () => {
    const a = await analyzer.analyze({ rootFen: START, movetimeMs: 300 }).result;
    expect(new Set(a.lines.map((l) => l.moves[0]!.uci)).size).toBe(3);
    const bad = await best(START, { searchMoves: ['g2g4'] });
    expect(bad.moves[0]!.san).toBe('g4');
  });

  it('uses move history for repetition', async () => {
    const a = await analyzer.analyze({
      rootFen: START,
      moves: ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1'],
    }).result;
    expect(a.status.end).toBeNull();
    const rep = await analyzer.analyze({
      rootFen: START,
      moves: ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'],
    }).result;
    expect(rep).toMatchObject({ lines: [], complete: true, status: { end: 'threefold' } });
  });

  it('does not search finished games', async () => {
    const n = t.sent.length;
    const a = await analyzer.analyze({ rootFen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1' }).result;
    expect(a.status.end).toBe('stalemate');
    expect(t.sent).toHaveLength(n);
  });

  it('cancels quickly and gives the next position its own result', async () => {
    const long = analyzer.analyze({ rootFen: START, movetimeMs: 30_000, multiPv: 1 });
    const rejected = expect(long.result).rejects.toBeInstanceOf(EngineCancelled);
    await new Promise((r) => setTimeout(r, 200));
    const t0 = Date.now();
    long.cancel();
    await rejected;
    const next = await best('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', { movetimeMs: 100, multiPv: 1 });
    expect(next.moves[0]!.san).toBe('Rd8#');
    expect(Date.now() - t0).toBeLessThan(1500);
  });

  it('recovers after the engine process dies', async () => {
    const a = analyzer.analyze({ rootFen: START, movetimeMs: 20_000, multiPv: 2 });
    const rejected = expect(a.result).rejects.toThrow('engine exited');
    await new Promise((r) => setTimeout(r, 100));
    t.kill();
    await rejected;
    expect((await best('3r2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1', { multiPv: 2 })).moves[0]!.san).toBe('Rd1#');
  });
});

describe('attempt versus solution', () => {
  it('shows how a blunder is punished', async () => {
    // Nxd4 wins a piece; Qxb2 simply loses the queen (position from a Lichess puzzle).
    const fen = '2r2rk1/pp2bpp1/1qn1bn1p/3p4/3N3B/2P2N2/PPQ1BPPP/R4RK1 b - - 0 14';
    const seen: boolean[] = [];
    const c = await analyzer.compare({ rootFen: fen, moves: [], attempt: 'b6b2', solution: 'c6d4' }, (u) =>
      seen.push(u.preliminary),
    ).result;
    expect(c.player).toBe('b');
    expect(c.solution.move.san).toBe('Nxd4');
    expect(c.attempt!.reply!.san).toBe('Qxb2');
    expect(c.verdict).toBe('muchWeaker');
    expect(c.attempt!.depth).toBe(c.solution.depth);
    expect(c.preliminary).toBe(false);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(Boolean)).toBe(true);
    const ex = explain(c, { view: c.player });
    expect(ex.map((e) => e.kind)).toContain('materialLoss');
    expect(ex.find((e) => e.kind === 'materialLoss')!.text).toContain('lose your queen');
  });

  it('agrees with the Lichess solution on fixture puzzles', async () => {
    const db = await testDb();
    const rows = await db.all<{ id: string }>('SELECT id FROM pz.puzzles ORDER BY id LIMIT 12');
    const repo = new PuzzleRepo(db);
    for (const { id } of rows) {
      const p = preparePuzzle((await repo.getById(id))!);
      const c = await analyzer.compare({ rootFen: p.startFen, moves: [], attempt: null, solution: p.solution[0]! })
        .result;
      // Never clearly worse than the engine's own choice.
      const others = explain(c, { view: c.player }).filter((e) => e.kind === 'enginePrefers');
      expect({ id, others }).toEqual({ id, others: [] });
      expect(explain(c, { view: c.player }).length).toBeGreaterThan(0);
    }
  });
});

describe('cache', () => {
  const entry = (movetimeMs: number): CacheEntry => ({
    movetimeMs,
    result: { lines: [], bestMove: null, depth: 1, elapsedMs: 1 },
  });

  it('answers repeats without searching, survives restarts, and deepens on demand', async () => {
    const db = await testDb();
    const req = { rootFen: START, moves: ['e2e4'], movetimeMs: 150 };
    const first = await new Analyzer(engine, new AnalysisCacheRepo(db, 10)).analyze(req).result;
    expect(first.cached).toBe(false);
    const n = t.sent.length;
    const fresh = new Analyzer(engine, new AnalysisCacheRepo(db, 10));
    expect(fresh.peek(req)).toBeNull();
    const again = await fresh.analyze(req).result;
    expect(again).toMatchObject({ cached: true, depth: first.depth });
    expect(fresh.peek(req)).toMatchObject({ cached: true });
    expect(t.sent).toHaveLength(n);
    // Different settings are different questions; a bigger budget searches again.
    expect((await fresh.analyze({ ...req, multiPv: 1 }).result).cached).toBe(false);
    expect((await fresh.analyze({ ...req, movetimeMs: 300 }).result).cached).toBe(false);
    const keys = await db.all<{ key: string }>('SELECT key FROM analysis_cache');
    expect(keys.every((k) => k.key.startsWith(ENGINE_ID))).toBe(true);
  });

  it('stays bounded, drops the least recently used, and tolerates corruption', async () => {
    const db = await testDb();
    let now = 0;
    const c = new AnalysisCacheRepo(db, 3, () => ++now);
    for (const k of ['a', 'b', 'c']) await c.set(k, entry(1));
    await c.get('a');
    await c.set('d', entry(1));
    expect(await c.get('b')).toBeNull();
    expect(await c.get('a')).not.toBeNull();
    await db.run("UPDATE analysis_cache SET entry = '{bad' WHERE key = 'c'");
    expect(await c.get('c')).toBeNull();
  });

  it('works when the cache is broken', async () => {
    const broken = { get: () => Promise.reject(new Error('x')), set: () => Promise.reject(new Error('x')) };
    const a = await new Analyzer(engine, broken).analyze({ rootFen: START, moves: ['d2d4'], movetimeMs: 100 }).result;
    expect(a.lines.length).toBe(3);
  });
});

describe('isolation from training data', () => {
  it('analysis changes no progress, and wrong moves are stored, exported and restored', async () => {
    const db = await testDb();
    const progress = new ProgressRepo(db);
    const puzzles = new PuzzleRepo(db);
    const trainer = new Trainer(puzzles, progress);
    const row = await db.first<{ id: string }>('SELECT id FROM pz.puzzles ORDER BY id LIMIT 1');
    const p = (await puzzles.getById(row!.id))!;
    let s = startSession(preparePuzzle(p));
    const { Chess } = jest.requireActual<typeof import('chess.js')>('chess.js');
    const wrong = new Chess(s.fen)
      .moves({ verbose: true })
      .map((m) => `${m.from}${m.to}${m.promotion ?? ''}`)
      .find((u) => playMove(s, u).verdict === 'wrong')!;
    s = revealSolution(playMove(s, wrong).state).state;
    await trainer.recordAttempt(p, 'adaptive', s, Date.now() - 60_000, undefined, 50_000);
    expect(await progress.wrongMovesFor(p.id)).toEqual([{ ply: 0, uci: wrong }]);
    expect(await progress.recentPuzzles(10)).toMatchObject([{ puzzleId: p.id, outcome: 'failed' }]);
    const [a] = await db.all<{ duration_ms: number }>('SELECT duration_ms FROM attempts');
    expect(a!.duration_ms).toBeLessThan(12_000); // time spent in analysis is not solving time

    const before = JSON.stringify(await progress.dumpTables());
    const an = new Analyzer(engine, new AnalysisCacheRepo(db, 10));
    await an.compare({ rootFen: preparePuzzle(p).startFen, moves: [], attempt: wrong, solution: p.moves[1]! }).result;
    expect(JSON.stringify(await progress.dumpTables())).toBe(before);
    expect((await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM analysis_cache'))!.n).toBeGreaterThan(0);

    const file = JSON.stringify(await trainer.exportProgress('1', 'TacticLab'));
    expect(file).not.toContain('analysis_cache');
    await trainer.resetProgress();
    expect((await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM analysis_cache'))!.n).toBe(0);
    await trainer.importProgress(file);
    expect(await progress.wrongMovesFor(p.id)).toEqual([{ ply: 0, uci: wrong }]);

    // A backup from before this feature (schema 1, no wrong_moves column) still imports.
    const old = JSON.parse(file);
    old.app.schemaVersion = 1;
    old.tables.attempts.forEach((r: Record<string, unknown>) => delete r.wrong_moves);
    await trainer.importProgress(JSON.stringify(old));
    expect(await progress.wrongMovesFor(p.id)).toEqual([]);
  });
});

describe('upgrade from schema 1', () => {
  it('keeps every row of a populated database', async () => {
    const db = nodeSql();
    await db.exec(MIGRATIONS[0]!);
    await db.exec('PRAGMA user_version = 1');
    await db.run("INSERT INTO kv(key, value) VALUES ('player.rating', '1437'), ('player.games', '12')");
    await db.run(
      `INSERT INTO attempts(puzzle_id, mode, started_at, duration_ms, outcome, hints, revealed, rated,
         puzzle_rating, rating_before, rating_after, local_day)
       VALUES ('abc', 'adaptive', 1, 2, 'failed', 0, 0, 1, 1400, 1450, 1437, '2026-12-17')`,
    );
    await db.run("INSERT INTO attempt_themes(attempt_id, theme) VALUES (1, 'fork')");
    await db.run("INSERT INTO bookmarks(puzzle_id, created_at) VALUES ('abc', 5)");
    const tables = ['kv', 'attempts', 'attempt_themes', 'bookmarks'];
    const dump = () => Promise.all(tables.map((t) => db.all<Record<string, unknown>>(`SELECT * FROM ${t}`)));
    const before = await dump();
    await migrate(db);
    const after = await dump();
    expect(after[1]!.map(({ wrong_moves, ...rest }) => [wrong_moves, rest])).toEqual([[null, before[1]![0]]]);
    expect([after[0], after[2], after[3]]).toEqual([before[0], before[2], before[3]]);
    expect(await new ProgressRepo(db).wrongMovesFor('abc')).toEqual([]);
  });
});

describe('bundled engine page', () => {
  it('embeds exactly the vendored files and allows no network access', () => {
    const html = readFileSync(`${__dirname}/../../assets/engine/engine.html`, 'utf8');
    const source = readFileSync(`${__dirname}/../../vendor/stockfish/SOURCE.md`, 'utf8');
    const part = (id: string) => Buffer.from(new RegExp(`id="${id}">([^<]+)<`).exec(html)![1]!, 'base64');
    const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
    expect(part('js').equals(readFileSync(ENGINE_JS))).toBe(true);
    expect(part('wasm').equals(readFileSync(ENGINE_JS.replace('.js', '.wasm')))).toBe(true);
    expect(source).toContain(sha(part('js')));
    expect(source).toContain(sha(part('wasm')));
    expect(ENGINE_ID.endsWith(sha(part('wasm')).slice(0, 8))).toBe(true);
    expect(html).toContain("default-src 'none'");
    expect(/connect-src ([^;"]+)/.exec(html)![1]).toBe('blob:');
    expect(html).not.toMatch(/<script[^>]+src=/);
  });
});
