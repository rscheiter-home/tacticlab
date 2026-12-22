import { migrate, MIGRATIONS, SCHEMA_VERSION } from '../../src/data/migrations';
import { GameRepo } from '../../src/data/gameRepo';
import { ProgressRepo } from '../../src/data/progressRepo';
import { PuzzleRepo } from '../../src/data/puzzleRepo';
import { customTime } from '../../src/domain/game/clock';
import { finish, makeUnrated, playGameMove, resign, START_FEN, takeback, type Game } from '../../src/domain/game/game';
import { winChance } from '../../src/domain/analysis/score';
import { reviewMoves, reviewTree, summarize, type GameAnalysis } from '../../src/domain/game/review';
import { botConfig } from '../../src/domain/game/strength';
import { Analyzer } from '../../src/engine/Analyzer';
import { EngineBot } from '../../src/engine/bot';
import { EngineCancelled, EngineService } from '../../src/engine/EngineService';
import {
  analysisProgress,
  analyzeGame,
  emptyAnalysis,
  isUsable,
  storedComparison,
} from '../../src/engine/gameAnalysis';
import { GameController } from '../../src/services/gameController';
import { ActiveRatedGameError, DEFAULT_PREFS, GameService, sanitizePrefs } from '../../src/services/games';
import { Trainer } from '../../src/services/trainer';
import { NodeEngineTransport } from '../helpers/nodeEngine';
import { nodeSql, testDb } from '../helpers/nodeSql';

jest.setTimeout(120_000);

async function setup() {
  const db = await testDb();
  let t = 1_000_000;
  const progress = new ProgressRepo(db);
  const repo = new GameRepo(db, 3);
  const games = new GameService(
    repo,
    progress,
    () => (t += 1000),
    () => 0.1,
  );
  const trainer = new Trainer(new PuzzleRepo(db), progress);
  return { db, progress, repo, games, trainer };
}
const RATED = { ...DEFAULT_PREFS, strength: 1200, color: 'w' as const };
const FRIENDLY = { ...RATED, mode: 'friendly' as const };
const moves = (g: Game, ucis: string) => ucis.split(' ').reduce((s, u) => playGameMove(s, u, 1500, 5)!, g);

describe('game storage and rating', () => {
  it('upgrades a schema 2 database without touching puzzle progress', async () => {
    const db = nodeSql();
    for (const m of MIGRATIONS.slice(0, 2)) await db.exec(m);
    await db.exec('PRAGMA user_version = 2');
    await db.run("INSERT INTO kv VALUES ('player.rating', '1574')");
    await db.run(
      `INSERT INTO attempts(puzzle_id, mode, started_at, duration_ms, outcome, puzzle_rating, local_day)
       VALUES ('abc', 'adaptive', 1, 1, 'solved', 1500, '2026-12-18')`,
    );
    expect(await migrate(db)).toBe(SCHEMA_VERSION);
    expect(await db.first("SELECT value FROM kv WHERE key = 'player.rating'")).toEqual({ value: '1574' });
    expect(await db.first('SELECT COUNT(*) AS n FROM attempts')).toEqual({ n: 1 });
    expect(await new GameRepo(db).ratingState()).toEqual({ rating: null, games: 0 });
  });

  it('restores an unfinished game exactly', async () => {
    const { games, repo } = await setup();
    const g = await games.start({ ...FRIENDLY, timeControl: customTime(5, 3) });
    const played = takeback(moves(g, 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1 g8f6'));
    await games.save(played);
    expect(await repo.loadGame(g.id)).toEqual(played);
    expect((await repo.list('active'))[0]).toMatchObject({ id: g.id, plies: 6, finishedAt: null });
  });

  it('applies a rating change exactly once', async () => {
    const { games, repo } = await setup();
    expect(await games.player()).toEqual({ rating: 1200, ratedGames: 0, provisional: true, needsStart: true });
    const g = await games.start(RATED);
    const won = moves(g, 'e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7');
    expect(won).toMatchObject({ result: 'white', reason: 'checkmate' });
    const results = await Promise.all([games.save(won), games.save(won), games.save(won)]);
    expect(results.map((r) => r!.change)).toEqual([20, 20, 20]);
    expect(await games.player()).toMatchObject({ rating: 1220, ratedGames: 1 });
    expect(await repo.ratings()).toEqual([
      expect.objectContaining({ gameId: g.id, before: 1200, after: 1220, change: 20, k: 40, score: 1, opponent: 1200 }),
    ]);
    // A late save of an older state cannot reopen or change the finished game.
    await games.save(moves(g, 'e2e4'));
    expect((await repo.loadGame(g.id))!.result).toBe('white');
    // The stored change survives deleting the game, and so does the rating.
    await games.remove(g.id);
    expect(await repo.loadGame(g.id)).toBeNull();
    expect((await games.player()).rating).toBe(1220);
    expect(await repo.ratings()).toHaveLength(1);
  });

  it('counts resignation as a loss, and only rated games', async () => {
    const { games } = await setup();
    const a = await games.start(RATED);
    expect((await games.save(resign(moves(a, 'e2e4 e7e5'), 'w', 9)))!.change).toBe(-20);
    for (const mode of ['friendly', 'assisted'] as const) {
      const f = await games.start({ ...FRIENDLY, mode });
      expect(await games.save(resign(moves(f, 'e2e4 e7e5'), 'w', 9))).toBeNull();
    }
    expect(await games.player()).toMatchObject({ rating: 1180, ratedGames: 1 });
  });

  it('never makes an unrated game rated again', async () => {
    const { games, repo } = await setup();
    const g = moves(await games.start(RATED), 'e2e4 e7e5');
    await games.save(makeUnrated(g, 'friendly'));
    // A stale copy that still claims to be rated:
    await games.save({ ...g, rated: true });
    expect(await repo.isRated(g.id)).toBe(false);
    expect(await games.save(finish({ ...g, rated: true }, 'white', 'timeout', 9))).toBeNull();
    expect((await games.player()).ratedGames).toBe(0);
  });

  it('allows one unfinished rated game, which cannot be dropped once started', async () => {
    const { games } = await setup();
    const g = await games.start(RATED);
    await expect(games.start(RATED)).rejects.toThrow(ActiveRatedGameError);
    await expect(games.start(FRIENDLY)).resolves.toBeTruthy();
    await games.save(moves(g, 'e2e4'));
    expect(await games.remove(g.id)).toBe(false);
    await games.save(resign(moves(g, 'e2e4'), 'w', 9));
    const next = await games.start(RATED);
    expect(await games.remove(next.id)).toBe(true); // no move made: nothing to adjudicate
    expect((await games.player()).ratedGames).toBe(1);
  });

  it('accepts the starting estimate once', async () => {
    const { games } = await setup();
    expect(await games.setStartRating(1500)).toBe(true);
    expect(await games.setStartRating(800)).toBe(false);
    expect(await games.player()).toMatchObject({ rating: 1500, needsStart: false });
    const g = await games.start({ ...RATED, strength: null });
    expect(g.strength).toBe(1500);
    expect((await games.save(resign(g, 'w', 1)))!.before).toBe(1500);
  });

  it('switches to the lower K after ten games', async () => {
    const { games, repo } = await setup();
    for (let i = 0; i < 11; i++) await games.save(resign(await games.start(RATED), i % 2 ? 'b' : 'w', i + 1));
    expect((await repo.ratings()).map((r) => r.k)).toEqual([...Array(10).fill(40), 20]);
    expect((await games.player()).provisional).toBe(false);
  });

  it('chooses colours and remembers sane preferences', async () => {
    const { games } = await setup();
    expect((await games.start({ ...FRIENDLY, color: 'random' })).playerColor).toBe('w'); // random() = 0.1
    expect((await games.start({ ...FRIENDLY, color: 'b' })).playerColor).toBe('b');
    await games.savePrefs({ ...FRIENDLY, timeControl: customTime(7, 2) });
    expect(await games.prefs()).toEqual({ ...FRIENDLY, timeControl: customTime(7, 2) });
    expect(sanitizePrefs({ mode: 'x', strength: 99999, timeControl: { initialMs: -1, incrementMs: 0 } })).toEqual({
      ...DEFAULT_PREFS,
      strength: 3000,
    });
  });

  it('keeps the two ratings apart', async () => {
    const { games, trainer, db } = await setup();
    await trainer.completeOnboarding(1574);
    const dump = async () => JSON.stringify(await db.all('SELECT * FROM kv WHERE key LIKE ?', ['player.%']));
    const before = await dump();
    await games.setStartRating(1000);
    await games.save(resign(await games.start(RATED), 'w', 1));
    expect(await dump()).toBe(before);
    expect((await trainer.player()).rating).toBe(1574);
    await trainer.completeOnboarding(900);
    expect((await games.player()).rating).toBeLessThan(1000);
    expect((await games.player()).rating).toBeGreaterThan(900);
  });

  it('exports and restores games, and keeps them when an older backup is imported', async () => {
    const { games, trainer, repo, progress } = await setup();
    await trainer.completeOnboarding(1200);
    const g = await games.start(RATED);
    await games.save(resign(moves(g, 'e2e4 e7e5'), 'w', 9));
    const file = await trainer.exportProgress('1', 'TacticLab');
    const old = JSON.parse(JSON.stringify(file));
    delete old.tables.games;
    delete old.tables.game_ratings;
    old.app.schemaVersion = 2;
    await trainer.importProgress(JSON.stringify(old));
    expect((await games.player()).rating).toBe(1180);
    expect(await repo.list('finished')).toHaveLength(1);
    await trainer.resetProgress();
    expect(await repo.list('finished')).toHaveLength(0);
    expect((await games.player()).rating).toBe(1200);
    await trainer.importProgress(JSON.stringify(file));
    expect((await games.player()).rating).toBe(1180);
    expect((await repo.loadGame(g.id))!.moves.map((m) => m.san)).toEqual(['e4', 'e5']);
    const broken = JSON.parse(JSON.stringify(file));
    broken.tables.games[0].moves = '{}';
    await expect(trainer.importProgress(JSON.stringify(broken))).rejects.toThrow(/invalid moves/);
    expect(await progress.getKv('player.rating')).toBe('1200');
  });

  it('imports and exports PGN without touching the rating', async () => {
    const { games, repo } = await setup();
    const { games: parsed } = games.previewPgn(
      '[White "Ann"]\n[Black "Bob"]\n[Date "2024.03.05"]\n[Result "1-0"]\n\n1. e4 c5 2. Nf3 1-0\n',
    );
    const [id] = await games.importGames(parsed, 'b');
    const r = (await repo.record(id!))!;
    expect(r.item).toMatchObject({ source: 'import', rated: false, playerColor: 'b', white: 'Ann', result: 'white' });
    expect(r.item.opening).toMatchObject({ eco: 'B27' });
    expect(new Date(r.item.startedAt).getFullYear()).toBe(2024);
    expect((await games.player()).ratedGames).toBe(0);
    expect(await repo.loadGame(id!)).toBeNull(); // cannot be played on
    await repo.setImportedSide(id!, null);
    expect((await repo.record(id!))!.item.playerColor).toBeNull();
    await repo.setImportedSide(id!, 'w');
    const asWhite = (await repo.record(id!))!;
    expect(asWhite.item.playerColor).toBe('w');
    expect(asWhite.moves).toEqual(r.moves);
    const text = await games.exportPgn(r);
    expect(text).toContain('[White "Ann"]');
    expect(games.previewPgn(text).games[0]!.moves).toHaveLength(3);
    const own = await games.start(FRIENDLY);
    await games.save(resign(moves(own, 'e2e4 e7e5'), 'w', 9));
    await repo.setImportedSide(own.id, 'b'); // only imported games can change sides
    expect((await repo.record(own.id))!.item.playerColor).toBe('w');
    const pgn = await games.exportPgn((await repo.record(own.id))!);
    expect(pgn).toContain('[Black "Computer (1200)"]');
    expect(pgn).toContain('0-1');
  });

  it('bounds stored analyses and can clear them without losing games', async () => {
    const { games, repo, progress, db } = await setup();
    const ids: number[] = [];
    for (let i = 0; i < 5; i++) {
      const g = resign(moves(await games.start(FRIENDLY), 'e2e4'), 'w', i + 1);
      await games.save(g);
      ids.push(g.id);
      const a = { ...emptyAnalysis(1), complete: true };
      await games.saveAnalysis(g.id, a, summarize(a, ['e2e4'], 'w'));
    }
    expect(await db.first('SELECT COUNT(*) AS n FROM game_analysis')).toEqual({ n: 3 });
    expect(await repo.analysis(ids[0]!, emptyAnalysis(1).engineId)).toBeNull();
    expect(isUsable(await repo.analysis(ids[4]!, emptyAnalysis(1).engineId), 1)).toBe(true);
    await repo.remove(ids[4]!);
    expect(await db.first('SELECT COUNT(*) AS n FROM game_analysis')).toEqual({ n: 2 });
    await games.saveAnalysis(ids[4]!, emptyAnalysis(1), null); // late result for a deleted game
    await progress.clearEngineData();
    expect(await db.first('SELECT COUNT(*) AS n FROM game_analysis')).toEqual({ n: 0 });
    expect((await repo.list('finished')).map((g) => g.analysis)).toEqual(Array(4).fill('none'));
  });
});

describe('with the real engine', () => {
  const t = new NodeEngineTransport();
  const engine = new EngineService(t);
  const analyzer = new Analyzer(engine);
  let r = 0;
  const bot = new EngineBot(engine, () => (r = (r + 0.37) % 1));
  afterAll(() => engine.dispose());
  beforeAll(() => engine.init());

  it('limits strength for the opponent only, and restores it for analysis', async () => {
    t.sent = [];
    await bot.move({ fen: START_FEN, moves: [] }, { kind: 'engine', elo: 1500, movetimeMs: 60 }).result;
    await analyzer.analyze({ rootFen: START_FEN, movetimeMs: 60 }).result;
    await bot.move({ fen: START_FEN, moves: ['e2e4'] }, { kind: 'engine', elo: 1500, movetimeMs: 60 }).result;
    await bot.move({ fen: START_FEN, moves: [] }, botConfig(800)).result;
    const relevant = t.sent.filter((c) => /Elo|Limit|Clear Hash|^go/.test(c));
    expect(relevant).toEqual([
      'setoption name UCI_Elo value 1500',
      'setoption name UCI_LimitStrength value true',
      'go movetime 60',
      'setoption name UCI_LimitStrength value false',
      'go movetime 60',
      'setoption name UCI_Elo value 1500',
      'setoption name UCI_LimitStrength value true',
      'setoption name Clear Hash',
      'go movetime 60',
      'setoption name UCI_LimitStrength value false',
      'go depth 1 movetime 1000',
    ]);
  });

  it('keeps the right strength when a board analysis is waiting behind the opponent', async () => {
    t.sent = [];
    const a = bot.move({ fen: START_FEN, moves: [] }, { kind: 'engine', elo: 1400, movetimeMs: 80 });
    const b = analyzer.analyze({ rootFen: START_FEN, moves: ['d2d4'], movetimeMs: 80 }, { urgent: true });
    const c = bot.move({ fen: START_FEN, moves: ['e2e4'] }, { kind: 'engine', elo: 1400, movetimeMs: 80 });
    b.cancel();
    await expect(b.result).rejects.toThrow(EngineCancelled);
    await Promise.all([a.result, c.result]);
    expect(t.sent.filter((x) => x.startsWith('setoption name UCI_Limit'))).toEqual([
      'setoption name UCI_LimitStrength value true',
    ]);
  });

  it('plays a legal game at the lowest strength, and answers draw offers', async () => {
    const { games, repo } = await setup();
    const g = await games.start({ ...FRIENDLY, strength: 600 });
    const c = new GameController(g, { save: (x) => games.save(x), pace: () => 0 });
    c.setBot(bot);
    c.resume();
    for (let i = 0; i < 12 && c.view.game.result === null; i++) {
      // The player always makes the engine's move at a modest level.
      const p = await bot.move(
        { fen: c.view.game.moves.at(-1)?.fen ?? START_FEN, moves: [] },
        { kind: 'engine', elo: 1400, movetimeMs: 40 },
      ).result;
      const n = c.view.game.moves.length;
      expect(c.playerMove(p.uci)).toBe(true);
      await new Promise<void>((done) => {
        const check = () => {
          if (c.view.game.moves.length >= n + 2 || c.view.game.result || c.view.error) done();
          else setTimeout(check, 5);
        };
        check();
      });
      expect(c.view.error).toBeNull();
    }
    await c.flushed();
    expect((await repo.loadGame(g.id))!.moves).toEqual(c.view.game.moves);
    const queenUp = { fen: '3qk3/8/8/8/8/8/8/4K3 w - - 0 60', moves: [] };
    expect(await bot.acceptsDraw(queenUp).result).toBe(false); // Black, the computer, is winning
    expect(await bot.acceptsDraw({ fen: '4k3/8/8/8/8/8/8/3QK3 w - - 0 60', moves: [] }).result).toBe(true);
  });

  // Legal's trap: 4... Bh5?? allows 5. Nxe5, and 5... Bxd1 6. Bxf7+ Ke7 7. Nd5#.
  const LEGAL = 'e2e4 e7e5 g1f3 d7d6 f1c4 c8g4 b1c3 g4h5 f3e5 h5d1 c4f7 e8e7 c3d5'.split(' ');
  const tree = reviewTree(START_FEN, LEGAL);
  const run = (prior: GameAnalysis | null, on: (a: GameAnalysis) => void = () => undefined) =>
    analyzeGame({ review: tree, first: 'w', prior, scanner: new Analyzer(engine), analyzer }, on);

  it('cancels, resumes and completes a full-game analysis', async () => {
    let last: GameAnalysis | null = null;
    const seen: number[] = [];
    const h = run(null, (a) => {
      last = a;
      seen.push(analysisProgress(a, LEGAL, 'w'));
      if (a.scan.filter(Boolean).length === 5) h.cancel();
    });
    await expect(h.result).rejects.toThrow(EngineCancelled);
    expect(last!.scan.filter(Boolean)).toHaveLength(5);
    t.sent = [];
    const done = await run(JSON.parse(JSON.stringify(last))).result;
    expect(done.complete).toBe(true);
    expect(done.scan.slice(0, 5)).toEqual(last!.scan.slice(0, 5)); // nothing searched twice
    expect(t.sent.some((x) => x.includes('UCI_LimitStrength value true'))).toBe(false);
    expect([...seen].sort((a, b) => a - b)).toEqual(seen);

    const reviews = reviewMoves(done, LEGAL, 'w');
    // 5... Bxd1 walks into mate. White's final move is mate.
    expect(['blunder', 'missedWin']).toContain(reviews[9]!.class);
    expect(reviews[9]!.after).toMatchObject({ kind: 'mate', winner: 'w' });
    expect(reviews[12]).toMatchObject({ class: 'best', after: { kind: 'mate', winner: 'w', moves: 0 } });
    expect(done.scan[13]!.score).toEqual({ kind: 'mate', winner: 'w', moves: 0 });
    const c = storedComparison(done, tree, 9)!;
    expect(c.attempt!.move.san).toBe('Bxd1');
    expect(winChance(c.solution.score, 'b')).toBeGreaterThan(winChance(c.attempt!.score, 'b'));
    const s = summarize(done, LEGAL, 'w');
    expect(s.w.accuracy!).toBeGreaterThan(s.b.accuracy!);
    // A finished analysis is returned without any search.
    t.sent = [];
    expect((await run(done).result).complete).toBe(true);
    expect(t.sent.filter((x) => x.startsWith('go'))).toEqual([]);
  });
});
