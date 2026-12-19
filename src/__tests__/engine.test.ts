import { EngineCancelled, EngineError, EngineService, type EngineTransport } from '../engine/EngineService';
import { parseUciLine } from '../engine/uci';

describe('UCI parsing', () => {
  it('parses a full info line', () => {
    const m = parseUciLine(
      'info depth 18 seldepth 24 multipv 3 score cp -4 nodes 854734 nps 1221048 hashfull 184 tbhits 0 time 700 pv e6d7 d4c6 b7c6',
    );
    expect(m).toEqual({
      type: 'info',
      info: {
        depth: 18,
        seldepth: 24,
        multipv: 3,
        score: { kind: 'cp', value: -4 },
        nodes: 854734,
        nps: 1221048,
        timeMs: 700,
        pv: ['e6d7', 'd4c6', 'b7c6'],
      },
    });
  });
  it('parses mates, bounds and promotions', () => {
    expect(parseUciLine('info depth 5 score mate -3 pv a7a8q')).toMatchObject({
      info: { score: { kind: 'mate', value: -3 }, multipv: 1, pv: ['a7a8q'] },
    });
    expect(parseUciLine('info depth 5 score cp 30 lowerbound nodes 1 pv e2e4')).toMatchObject({
      info: { bound: 'lower', pv: ['e2e4'] },
    });
    expect(parseUciLine('info depth 0 score mate 0')).toMatchObject({ info: { pv: [] } });
  });
  it('parses the handshake and bestmove', () => {
    expect(parseUciLine('id name Stockfish 19')).toEqual({ type: 'id', field: 'name', value: 'Stockfish 19' });
    expect(parseUciLine('option name Hash type spin default 16')).toEqual({ type: 'option', name: 'Hash' });
    expect(parseUciLine('uciok\r')).toEqual({ type: 'uciok' });
    expect(parseUciLine('bestmove e2e4 ponder e7e5')).toEqual({ type: 'bestmove', move: 'e2e4', ponder: 'e7e5' });
    expect(parseUciLine('bestmove (none)')).toEqual({ type: 'bestmove', move: null, ponder: null });
  });
  it('treats progress, free text and noise as other', () => {
    for (const l of ['info depth 3 currmove e2e4 currmovenumber 1', 'info string depth 3 score cp 1', '', 'junk']) {
      expect(parseUciLine(l).type).toBe('other');
    }
  });
});

/** Scripted engine: answers the handshake, and searches only when the test says so. */
class FakeTransport implements EngineTransport {
  sent: string[] = [];
  starts = 0;
  disposed = false;
  silent = false;
  h!: Parameters<EngineTransport['start']>[0];
  async start(h: Parameters<EngineTransport['start']>[0]) {
    this.starts++;
    this.h = h;
  }
  send(cmds: string[]) {
    this.sent.push(...cmds);
    if (this.silent) return;
    for (const c of cmds) {
      if (c === 'uci') ['id name Fake 1', 'uciok'].forEach((l) => this.h.onLine(l));
      if (c === 'isready') this.h.onLine('readyok');
    }
  }
  dispose() {
    this.disposed = true;
  }
  searches = () => this.sent.filter((c) => c.startsWith('position'));
}

const tick = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};
const A = { fen: 'A', movetimeMs: 500 };
const B = { fen: 'B', movetimeMs: 500 };

describe('EngineService', () => {
  let t: FakeTransport;
  let e: EngineService;
  beforeEach(() => {
    jest.useFakeTimers();
    t = new FakeTransport();
    e = new EngineService(t, { graceMs: 1000, startTimeoutMs: 2000 });
  });
  afterEach(() => {
    e.dispose();
    jest.useRealTimers();
  });

  it('completes the handshake once and reports the version', async () => {
    await Promise.all([e.init(), e.init()]);
    expect(e.status).toBe('ready');
    expect(e.version).toBe('Fake 1');
    expect(t.starts).toBe(1);
    expect(t.sent).toEqual(['uci', 'setoption name Hash value 32', 'ucinewgame', 'isready']);
  });

  it('reports the last iteration that every line finished, so scores share a depth', async () => {
    await e.init();
    const h = e.search({ ...A, multiPv: 2 });
    const info = (d: number, rank: number, cp: number) =>
      t.h.onLine(`info depth ${d} multipv ${rank} score cp ${cp} pv e2e${rank + 2}`);
    info(14, 1, 10);
    info(14, 2, 5);
    info(15, 1, 90); // time runs out before the second line reaches depth 15
    t.h.onLine('bestmove e2e3');
    const r = await h.result;
    expect(r.depth).toBe(14);
    expect(r.lines.map((l) => [l.depth, l.score.value])).toEqual([
      [14, 10],
      [14, 5],
    ]);
  });

  it('sends position history, MultiPV, limits and searchmoves', async () => {
    await e.init();
    const h = e.search({
      fen: 'F',
      moves: ['e2e4', 'e7e5'],
      multiPv: 2,
      movetimeMs: 700,
      depth: 9,
      searchMoves: ['g1f3', 'd2d4'],
    });
    expect(t.sent.slice(-3)).toEqual([
      'setoption name MultiPV value 2',
      'position fen F moves e2e4 e7e5',
      'go depth 9 movetime 700 searchmoves g1f3 d2d4',
    ]);
    t.h.onLine('bestmove g1f3');
    await expect(h.result).resolves.toMatchObject({ bestMove: 'g1f3' });
  });

  it('streams updates and ignores bound scores', async () => {
    await e.init();
    const seen: number[] = [];
    const h = e.search(A, { onUpdate: (r) => seen.push(r.depth) });
    t.h.onLine('info depth 1 multipv 1 score cp 10 pv e2e4');
    t.h.onLine('info depth 2 multipv 1 score cp 900 lowerbound pv e2e4');
    t.h.onLine('info depth 2 multipv 1 score cp 20 pv d2d4');
    t.h.onLine('bestmove d2d4');
    const r = await h.result;
    expect(seen).toEqual([1, 2]);
    expect(r.lines[0]).toMatchObject({ depth: 2, score: { kind: 'cp', value: 20 } });
  });

  it('never attributes late output of a cancelled search to the next one', async () => {
    await e.init();
    const updates: string[] = [];
    const a = e.search(A, { onUpdate: () => updates.push('a') });
    a.result.catch(() => undefined);
    a.cancel();
    const b = e.search(B, { onUpdate: (r) => updates.push(`b${r.lines[0]!.pv[0]}`) });
    await expect(a.result).rejects.toBeInstanceOf(EngineCancelled);
    expect(t.sent[t.sent.length - 1]).toBe('stop');
    // B must not start before A's bestmove, and A's late lines must go nowhere.
    t.h.onLine('info depth 9 multipv 1 score cp 999 pv a2a4');
    expect(t.searches()).toEqual(['position fen A']);
    t.silent = true;
    t.h.onLine('bestmove a2a4');
    await tick();
    expect(t.searches()).toEqual(['position fen A']); // still waiting for readyok
    t.h.onLine('readyok');
    await tick();
    expect(t.searches()).toEqual(['position fen A', 'position fen B']);
    t.h.onLine('info depth 3 multipv 1 score cp 5 pv h2h4');
    t.h.onLine('bestmove h2h4');
    await expect(b.result).resolves.toMatchObject({ bestMove: 'h2h4' });
    expect(updates).toEqual(['bh2h4']);
  });

  it('a queued search that is cancelled never reaches the engine; urgent ones go first', async () => {
    await e.init();
    const a = e.search(A, { urgent: true });
    const b = e.search(B);
    b.result.catch(() => undefined);
    const c = e.search({ fen: 'C' });
    const d = e.search({ fen: 'D' }, { urgent: true });
    b.cancel();
    for (const h of [a, d, c]) {
      t.h.onLine('bestmove e2e4');
      await h.result;
      await tick();
    }
    expect(t.searches()).toEqual(['position fen A', 'position fen D', 'position fen C']);
  });

  it('lets an urgent search interrupt a background one, which then runs again', async () => {
    await e.init();
    const a = e.search(A);
    const b = e.search(B, { urgent: true });
    expect(t.sent[t.sent.length - 1]).toBe('stop');
    t.h.onLine('bestmove a2a3');
    await tick();
    t.h.onLine('bestmove b2b3');
    await expect(b.result).resolves.toMatchObject({ bestMove: 'b2b3' });
    await tick();
    t.h.onLine('bestmove c2c3');
    await expect(a.result).resolves.toMatchObject({ bestMove: 'c2c3' });
    expect(t.searches()).toEqual(['position fen A', 'position fen B', 'position fen A']);
  });

  it('suspends and resumes', async () => {
    await e.init();
    const a = e.search(A);
    const rejected = expect(a.result).rejects.toBeInstanceOf(EngineCancelled);
    e.suspend();
    await rejected;
    expect(t.sent[t.sent.length - 1]).toBe('stop');
    t.h.onLine('bestmove e2e4');
    await tick();
    const b = e.search(B);
    await tick();
    expect(t.searches()).toHaveLength(1);
    e.resume();
    expect(t.searches()).toHaveLength(2);
    t.h.onLine('bestmove e2e4');
    await b.result;
  });

  it('fails a hung search, then restarts for the next one', async () => {
    await e.init();
    const a = e.search(A);
    const rejected = expect(a.result).rejects.toThrow('stopped responding');
    jest.advanceTimersByTime(1600);
    await rejected;
    expect(e.status).toBe('failed');
    const b = e.search(B);
    await tick();
    expect(t.starts).toBe(2);
    t.h.onLine('bestmove e2e4');
    await expect(b.result).resolves.toBeDefined();
  });

  it('reports a start timeout and an engine crash', async () => {
    t.silent = true;
    const p = expect(e.init()).rejects.toBeInstanceOf(EngineError);
    await tick();
    jest.advanceTimersByTime(2100);
    await p;
    t.silent = false;
    await e.init();
    const a = expect(e.search(A).result).rejects.toThrow('boom');
    t.h.onError('boom');
    await a;
  });

  it('ignores an old process after a restart, and refuses work after dispose', async () => {
    await e.init();
    const old = t.h;
    await e.restart();
    const a = e.search(A);
    old.onLine('bestmove a2a3');
    await tick();
    t.h.onLine('bestmove e2e4');
    await expect(a.result).resolves.toMatchObject({ bestMove: 'e2e4' });
    e.dispose();
    expect(t.disposed).toBe(true);
    await expect(e.search(B).result).rejects.toBeInstanceOf(EngineError);
    await expect(e.init()).rejects.toBeInstanceOf(EngineError);
  });
});
