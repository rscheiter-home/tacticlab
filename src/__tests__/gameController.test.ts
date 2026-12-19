import { customTime } from '../domain/game/clock';
import { newGame, START_FEN, type Game, type GameSetup } from '../domain/game/game';
import { botConfig } from '../domain/game/strength';
import type { Bot, BotMove, BotPosition } from '../engine/bot';
import { EngineCancelled } from '../engine/EngineService';
import { GameController } from '../services/gameController';

/** A scripted opponent: the test decides when and what it answers. */
class FakeBot implements Bot {
  asked: {
    p: BotPosition;
    maxMs?: number;
    cancelled: boolean;
    answer: (m: BotMove) => void;
    fail: (e: Error) => void;
  }[] = [];
  draws: ((yes: boolean) => void)[] = [];
  move(p: BotPosition, _c: unknown, maxMs?: number) {
    const entry = { p, maxMs, cancelled: false } as FakeBot['asked'][0];
    // Like a real engine race, a cancelled search may still deliver its answer.
    const result = new Promise<BotMove>((resolve, reject) => {
      entry.answer = resolve;
      entry.fail = reject;
    });
    this.asked.push(entry);
    return { result, cancel: () => void (entry.cancelled = true) };
  }
  acceptsDraw() {
    return { result: new Promise<boolean>((r) => this.draws.push(r)), cancel: () => undefined };
  }
}

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};
const mv = (uci: string, value = 50): BotMove => ({ uci, score: { kind: 'cp', value } });

function start(over: Partial<GameSetup> = {}, fen = START_FEN, patch: Partial<Game> = {}) {
  const game = {
    ...newGame(
      1,
      { mode: 'friendly', playerColor: 'w', strength: 1200, bot: botConfig(1200), timeControl: null, ...over },
      0,
      fen,
    ),
    ...patch,
  };
  const saved: Game[] = [];
  const bot = new FakeBot();
  const c = new GameController(game, {
    save: async (g) => {
      saved.push(g);
      return null;
    },
    pace: () => 500,
  });
  c.setBot(bot);
  c.resume();
  return { c, bot, saved };
}
const sans = (c: GameController) => c.view.game.moves.map((m) => m.san).join(' ');
const answer = async (bot: FakeBot, m: BotMove) => {
  bot.asked.at(-1)!.answer(m);
  await flush();
  jest.advanceTimersByTime(500);
  await flush();
};

beforeEach(() => jest.useFakeTimers({ now: 1_000_000 }));
afterEach(() => jest.useRealTimers());

describe('GameController', () => {
  it('alternates moves and saves after each one', async () => {
    const { c, bot, saved } = start();
    expect(c.playerMove('e2e5')).toBe(false);
    expect(c.playerMove('e2e4')).toBe(true);
    expect(c.view.thinking).toBe(true);
    expect(c.playerMove('d2d4')).toBe(false); // not the player's turn
    bot.asked[0]!.answer(mv('e7e5'));
    await flush();
    expect(sans(c)).toBe('e4'); // paced: the reply is not instant
    jest.advanceTimersByTime(500);
    await flush();
    expect(sans(c)).toBe('e4 e5');
    expect(saved.map((g) => g.moves.length)).toEqual([1, 2]);
  });

  it('lets the computer begin when the player is Black', async () => {
    const { c, bot } = start({ playerColor: 'b' });
    expect(bot.asked).toHaveLength(1);
    await answer(bot, mv('d2d4'));
    expect(sans(c)).toBe('d4');
    expect(c.playerMove('d7d5')).toBe(true);
  });

  it('waits for the engine without using its time', async () => {
    const bot = new FakeBot();
    const g = newGame(
      1,
      { mode: 'friendly', playerColor: 'w', strength: 1500, bot: botConfig(1500), timeControl: customTime(5) },
      0,
    );
    const c = new GameController(g, { save: async () => null, pace: () => 0 });
    c.resume();
    c.playerMove('e2e4');
    jest.advanceTimersByTime(60_000);
    expect(c.clockNow()).toEqual({ w: 300_000, b: 300_000 });
    c.setBot(bot);
    expect(bot.asked[0]!.maxMs).toBe(10_000);
  });

  it('drops a stale answer after a takeback', async () => {
    const { c, bot } = start();
    c.playerMove('e2e4');
    c.takeback();
    expect(bot.asked[0]!.cancelled).toBe(true);
    c.playerMove('d2d4');
    bot.asked[0]!.answer(mv('e7e5'));
    await flush();
    jest.advanceTimersByTime(1000);
    expect(sans(c)).toBe('d4');
    await answer(bot, mv('d7d5'));
    expect(sans(c)).toBe('d4 d5');
    expect(c.view.game.takebacks).toBe(1);
  });

  it('drops an answer that was already waiting to be played', async () => {
    const { c, bot } = start();
    c.playerMove('e2e4');
    bot.asked[0]!.answer(mv('e7e5'));
    await flush();
    c.resign();
    jest.advanceTimersByTime(1000);
    await flush();
    expect(sans(c)).toBe('e4');
    expect(c.view).toMatchObject({ thinking: false, saved: true, game: { result: 'black', reason: 'resignation' } });
  });

  it('refuses takebacks in a rated game until it is made unrated', async () => {
    const { c, bot, saved } = start({ mode: 'rated' });
    c.playerMove('e2e4');
    await answer(bot, mv('e7e5'));
    c.takeback();
    expect(sans(c)).toBe('e4 e5');
    c.makeUnrated('friendly');
    c.takeback();
    expect(c.view.game).toMatchObject({ rated: false, mode: 'friendly', originalMode: 'rated', moves: [] });
    await flush();
    expect(saved.at(-1)!.rated).toBe(false);
  });

  it('runs the clock, pauses it when suspended, and flags', async () => {
    const { c, bot, saved } = start({ timeControl: customTime(1) });
    c.playerMove('e2e4');
    await answer(bot, mv('e7e5')); // the computer used 0.5 s
    expect(c.clockNow()).toEqual({ w: 60_000, b: 59_500 });
    jest.advanceTimersByTime(20_000);
    expect(c.clockNow()!.w).toBe(40_000);
    c.suspend();
    await flush();
    expect(saved.at(-1)!.clock!.w).toBe(40_000);
    jest.advanceTimersByTime(3_600_000);
    expect(c.clockNow()!.w).toBe(40_000);
    c.resume();
    jest.advanceTimersByTime(10_000);
    c.playerMove('g1f3');
    expect(c.view.game.moves[2]).toMatchObject({ spentMs: 30_000, clock: { w: 30_000 } });
    await answer(bot, mv('b8c6'));
    jest.advanceTimersByTime(30_000);
    await flush();
    expect(c.view.game).toMatchObject({ result: 'black', reason: 'timeout', clock: { w: 0 } });
    expect(c.view.saved).toBe(true);
  });

  it('thinks again after a suspension during its turn', async () => {
    const { c, bot } = start();
    c.playerMove('e2e4');
    c.suspend();
    expect(bot.asked[0]!.cancelled).toBe(true);
    bot.asked[0]!.fail(new EngineCancelled());
    await flush();
    expect(c.view.error).toBeNull();
    c.resume();
    expect(bot.asked).toHaveLength(2);
    await answer(bot, mv('c7c5'));
    expect(sans(c)).toBe('e4 c5');
  });

  it('stops the clock on an engine failure and recovers', async () => {
    const { c, bot } = start({ timeControl: customTime(5) });
    c.playerMove('e2e4');
    bot.asked[0]!.fail(new Error('boom'));
    await flush();
    expect(c.view).toMatchObject({ error: 'boom', thinking: false });
    jest.advanceTimersByTime(600_000);
    expect(c.view.game.result).toBeNull();
    c.retry();
    await answer(bot, mv('e7e5'));
    expect(sans(c)).toBe('e4 e5');
  });

  it('lets the player claim a draw, and the computer when it is not better', async () => {
    const shuffle = ['g8f6', 'f6g8'];
    const run = async (value: number) => {
      const x = start();
      for (let i = 0; i < 4; i++) {
        x.c.playerMove(i % 2 ? 'f3g1' : 'g1f3');
        await answer(x.bot, mv(shuffle[i % 2]!, value));
      }
      return x;
    };
    const p = await run(50);
    expect(p.c.claimableDraw()).toBe('threefold');
    p.c.claimDraw();
    expect(p.c.view.game.reason).toBe('threefold');
    // 5. Nf3 repeats the position after 1. Nf3 a third time, with the computer to move.
    for (const [value, reason] of [
      [-10, 'threefold'],
      [80, null],
    ] as const) {
      const b = await run(50);
      b.c.playerMove('g1f3');
      await answer(b.bot, mv('g8f6', value));
      expect(b.c.view.game.reason).toBe(reason);
    }
  });

  it('handles draw offers', async () => {
    const mid = { game: start().c.view.game };
    const moves = Array(40).fill({
      uci: 'a2a3',
      san: 'Ra3',
      fen: START_FEN,
      from: 'a2',
      to: 'a3',
      spentMs: 0,
      clock: null,
    });
    const { c, bot } = start({}, START_FEN, { ...mid.game, moves });
    expect(c.offerDraw()).toBe('ok');
    expect(c.view.offering).toBe(true);
    bot.draws[0]!(false);
    await flush();
    expect(c.view).toMatchObject({ drawDeclined: true, offering: false, game: { result: null, drawOfferPly: 40 } });
    expect(c.offerDraw()).toBe('tooSoon');
    const again = start({}, START_FEN, { ...mid.game, moves });
    again.c.offerDraw();
    again.bot.draws[0]!(true);
    await flush();
    expect(again.c.view.game).toMatchObject({ result: 'draw', reason: 'agreement' });
  });
});
