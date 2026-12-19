import { playLine } from '../domain/analysis/position';
import type { WhiteScore } from '../domain/analysis/score';
import { customTime, formatClock, pressClock, startClock, TIME_PRESETS, timeLabel } from '../domain/game/clock';
import { classify, gameAccuracy, moveAccuracy } from '../domain/game/classify';
import {
  claimDraw,
  currentFen,
  drawOfferState,
  flag,
  gameFens,
  isOver,
  isPlayerTurn,
  makeUnrated,
  newGame,
  outcomeFor,
  playGameMove,
  resign,
  searchPosition,
  START_FEN,
  takeback,
  takebackPlies,
  type Game,
  type GameSetup,
} from '../domain/game/game';
import { expectedGameScore, ratingChange, ratingPreview, signed } from '../domain/game/gameRating';
import { filterGames, gameStats, NO_FILTER, type GameListItem } from '../domain/game/gameStats';
import { findOpening } from '../domain/game/openings';
import { parsePgn, parsePgnGame, PgnError, splitPgn, toPgn } from '../domain/game/pgn';
import {
  branchPoint,
  criticalMoments,
  deepCandidates,
  graphScores,
  inVariation,
  mistakesOf,
  reviewMoves,
  reviewTree,
  searchRoot,
  stepForward,
  summarize,
  type GameAnalysis,
} from '../domain/game/review';
import { automaticEnd, canWinOnTime, captures, claimableDraw } from '../domain/game/rules';
import { botConfig, clampStrength, matchup, pickWeakMove, recommendedStrength } from '../domain/game/strength';
import { goTo, play, ROOT, treeTokens } from '../domain/analysis/moveTree';

const setup = (over: Partial<GameSetup> = {}): GameSetup => ({
  mode: 'friendly',
  playerColor: 'w',
  strength: 1200,
  bot: botConfig(1200),
  timeControl: null,
  ...over,
});
const game = (over: Partial<GameSetup> = {}, fen?: string) => newGame(1, setup(over), 0, fen);
const playAll = (g: Game, ucis: string, ms = 1000): Game =>
  ucis.split(' ').reduce((s, u) => {
    const n = playGameMove(s, u, ms, 5);
    if (!n) throw new Error(`illegal ${u}`);
    return n;
  }, g);
const cp = (n: number): WhiteScore => ({ kind: 'cp', cp: n });
const SHUFFLE = 'g1f3 g8f6 f3g1 f6g8';

describe('game rules', () => {
  it('ends by checkmate for the side that gave it', () => {
    const g = playAll(game(), 'f2f3 e7e5 g2g4 d8h4');
    expect([g.result, g.reason]).toEqual(['black', 'checkmate']);
    expect(outcomeFor(g.result!, 'w')).toBe('loss');
    expect(playGameMove(g, 'a2a3', 0, 0)).toBeNull();
  });

  it('rejects illegal moves and moves for the wrong side', () => {
    expect(playGameMove(game(), 'e2e5', 0, 0)).toBeNull();
    expect(playGameMove(game(), 'e7e5', 0, 0)).toBeNull();
  });

  it('plays castling, en passant and every promotion', () => {
    expect(playAll(game(), 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1').moves.at(-1)!.san).toBe('O-O');
    const ep = playAll(game(), 'e2e4 a7a6 e4e5 d7d5 e5d6');
    expect(ep.moves.at(-1)!.san).toBe('exd6');
    for (const p of 'qrbn') {
      const g = playAll(game({}, '7k/P7/8/8/8/8/8/K7 w - - 0 1'), `a7a8${p}`);
      expect(g.moves[0]!.san).toContain(`a8=${p.toUpperCase()}`);
    }
  });

  it('ends by stalemate and insufficient material', () => {
    expect(playAll(game({}, '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1'), 'f1f7').reason).toBe('stalemate');
    expect(playAll(game({}, '7k/8/8/8/8/8/1p6/K7 w - - 0 1'), 'a1b2').reason).toBe('insufficient');
  });

  it('offers threefold repetition as a claim and ends at the fifth', () => {
    const twice = playAll(game(), SHUFFLE);
    expect(claimableDraw(gameFens(twice))).toBeNull();
    expect(isOver(claimDraw(twice, 0))).toBe(false);
    const three = playAll(twice, SHUFFLE);
    expect(isOver(three)).toBe(false);
    expect(claimDraw(three, 9)).toMatchObject({ result: 'draw', reason: 'threefold', finishedAt: 9 });
    const five = playAll(playAll(three, SHUFFLE), SHUFFLE);
    expect(five.reason).toBe('fivefold');
  });

  it('counts a repetition only with equal castling rights', () => {
    const g = playAll(game(), 'e2e4 e7e5 e1e2 e8e7 e2e1 e7e8 e1e2 e8e7 e2e1 e7e8');
    // The position after 1... e5 had castling rights, so this is only the second occurrence.
    expect(claimableDraw(gameFens(g))).toBeNull();
  });

  it('offers the fifty-move rule as a claim and ends at seventy-five', () => {
    expect(claimableDraw(['7k/8/8/8/8/8/R7/K7 w - - 99 80'])).toBeNull();
    expect(claimableDraw(['7k/8/8/8/8/8/R7/K7 w - - 100 80'])).toBe('fifty');
    expect(automaticEnd(['7k/8/8/8/8/8/R7/K7 w - - 149 99'])).toBeNull();
    expect(automaticEnd(['7k/8/8/8/8/8/R7/K7 w - - 150 99'])).toBe('seventyfive');
    // Checkmate comes first.
    expect(automaticEnd(['R6k/6pp/8/8/8/8/8/K7 b - - 150 99'])).toBe('checkmate');
  });

  it('records resignation for the other side', () => {
    expect(resign(game({ playerColor: 'b' }), 'b', 3)).toMatchObject({ result: 'white', reason: 'resignation' });
  });

  it('knows who can still win on time', () => {
    expect(canWinOnTime('7k/8/8/8/8/8/8/K6Q w - - 0 1', 'b')).toBe(false); // lone king
    expect(canWinOnTime('7k/8/8/8/8/8/P7/K7 w - - 0 1', 'w')).toBe(true);
    expect(canWinOnTime('7k/8/8/8/8/8/7q/KN6 w - - 0 1', 'w')).toBe(false); // knight against queen
    expect(canWinOnTime('7k/7p/8/8/8/8/8/KN6 w - - 0 1', 'w')).toBe(true);
    expect(canWinOnTime('7k/8/8/8/8/8/7r/KB6 w - - 0 1', 'w')).toBe(false);
    expect(canWinOnTime('6bk/8/8/8/8/8/8/KB6 w - - 0 1', 'w')).toBe(false); // b1 and g8: same colour
    expect(canWinOnTime('5b1k/8/8/8/8/8/8/KB6 w - - 0 1', 'w')).toBe(true);
  });

  it('lists captured pieces and the balance, also after a promotion', () => {
    const g = playAll(game(), 'e2e4 d7d5 e4d5 d8d5');
    expect(captures(START_FEN, currentFen(g))).toEqual({ taken: { w: ['p'], b: ['p'] }, balance: 0 });
    const p = captures('7k/P7/8/8/8/8/8/K7 w - - 0 1', 'Q6k/8/8/8/8/8/8/K7 b - - 0 1');
    expect(p).toEqual({ taken: { w: [], b: [] }, balance: 9 });
  });
});

describe('clock', () => {
  const tc = customTime(5, 3)!;

  it('starts after the first move and adds the increment', () => {
    let g = playAll(game({ timeControl: tc }), 'e2e4', 20_000);
    expect(g.clock).toEqual({ w: 300_000, b: 300_000 });
    g = playAll(g, 'e7e5', 10_000);
    expect(g.clock).toEqual({ w: 300_000, b: 293_000 });
    expect(g.moves[1]).toMatchObject({ spentMs: 10_000, clock: { w: 300_000, b: 293_000 } });
    expect(pressClock(g.clock!, 'w', 400_000, tc).w).toBe(3_000);
  });

  it('loses on time, or draws when the opponent cannot mate', () => {
    const g = playAll(game({ timeControl: tc }), 'e2e4');
    expect(flag(g, 1)).toMatchObject({ result: 'white', reason: 'timeout', clock: { b: 0 } });
    const lone = { ...game({ timeControl: tc }, '7k/8/8/8/8/8/8/K6Q w - - 0 1') };
    expect(flag(lone, 1)).toMatchObject({ result: 'draw', reason: 'timeoutDraw' });
    expect(flag(game(), 1).result).toBeNull(); // no clock
  });

  it('formats times and time controls', () => {
    expect([300_000, 59_001, 9_950, 0, 3_723_000].map(formatClock)).toEqual([
      '5:00',
      '1:00',
      '0:09.9',
      '0:00.0',
      '1:02:03',
    ]);
    expect(TIME_PRESETS.map((p) => timeLabel(p.tc))).toEqual(['No time limit', '5 + 3', '10 min', '15 + 10', '30 min']);
    expect(startClock(null)).toBeNull();
  });
});

describe('takebacks and eligibility', () => {
  it('undoes the reply and the own move, with clocks, castling, en passant and repetitions', () => {
    const tc = customTime(10)!;
    const g = playAll(game({ timeControl: tc }), 'e2e4 e7e5 e1e2 b8c6', 5_000);
    const t = takeback(g);
    expect(t.moves.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(currentFen(t)).toContain(' KQkq ');
    expect(t.clock).toEqual({ w: 600_000, b: 595_000 });
    expect(t.takebacks).toBe(1);
    const ep = playAll(game(), 'e2e4 a7a6 e4e5 d7d5 h2h3 h7h6');
    expect(currentFen(takeback(ep)).split(' ')[3]).toBe('d6');
    const rep = playAll(game(), `${SHUFFLE} ${SHUFFLE}`);
    expect(claimableDraw(gameFens(takeback(rep)))).toBeNull();
  });

  it('undoes only the own move while the computer is thinking', () => {
    const g = playAll(game(), 'e2e4 e7e5 g1f3');
    expect(takebackPlies(g)).toBe(1);
    expect(isPlayerTurn(takeback(g))).toBe(true);
    // As Black, the computer's first move cannot be taken back.
    expect(takebackPlies(playAll(game({ playerColor: 'b' }), 'e2e4'))).toBe(0);
  });

  it('never takes back in a rated game, and unrated is permanent', () => {
    const g = playAll(game({ mode: 'rated' }), 'e2e4 e7e5');
    expect(g.rated).toBe(true);
    expect(takeback(g)).toBe(g);
    const u = makeUnrated(g, 'friendly');
    expect(u).toMatchObject({ rated: false, mode: 'friendly', originalMode: 'rated', strength: 1200 });
    expect(takeback(u).moves).toHaveLength(0);
    expect(makeUnrated(u, 'assisted').rated).toBe(false);
  });

  it('limits draw offers', () => {
    expect(drawOfferState(game())).toBe('tooEarly');
    expect(drawOfferState(playAll(game(), 'e2e4'))).toBe('notYourTurn');
    const long = { ...game(), moves: Array(40).fill(playLine(START_FEN, ['e2e4', 'e7e5'])[1]) } as Game;
    expect(drawOfferState(long)).toBe('ok');
    expect(drawOfferState({ ...long, drawOfferPly: 34 })).toBe('tooSoon');
  });

  it('gives the engine the history since the last irreversible move', () => {
    const g = playAll(game(), `e2e4 e7e5 ${SHUFFLE}`);
    expect(searchPosition(g)).toEqual({ fen: g.moves[1]!.fen, moves: SHUFFLE.split(' ') });
    expect(searchPosition(game())).toEqual({ fen: START_FEN, moves: [] });
  });
});

describe('gameplay rating', () => {
  it('follows the Elo formula with whole numbers', () => {
    expect(expectedGameScore(1200, 1200)).toBe(0.5);
    expect(expectedGameScore(1200, 1600)).toBeCloseTo(0.0909, 4);
    expect(ratingChange(1200, 1200, 'win', 0)).toMatchObject({ before: 1200, after: 1220, change: 20, k: 40 });
    expect(ratingChange(1200, 1600, 'win', 0).change).toBe(36);
    expect(ratingChange(1200, 1600, 'draw', 0).change).toBe(16);
    expect(ratingChange(1200, 1200, 'draw', 0).change).toBe(0);
  });

  it('uses K 40 for ten games, then 20', () => {
    expect(ratingChange(1500, 1500, 'loss', 9)).toMatchObject({ k: 40, change: -20, provisional: true });
    expect(ratingChange(1500, 1500, 'loss', 10)).toMatchObject({ k: 20, change: -10, provisional: false });
  });

  it('previews exactly what will happen and has a floor', () => {
    expect(ratingPreview(1340, 1300, 3)).toEqual({
      win: ratingChange(1340, 1300, 'win', 3).change,
      draw: ratingChange(1340, 1300, 'draw', 3).change,
      loss: ratingChange(1340, 1300, 'loss', 3).change,
    });
    const low = ratingChange(105, 100, 'loss', 0);
    expect([low.after, low.change]).toEqual([100, -5]);
    expect([5, -5, 0].map(signed)).toEqual(['+5', '−5', '±0']);
  });
});

describe('opponent strength', () => {
  it('recommends within the supported range', () => {
    expect(recommendedStrength(1213)).toBe(1225);
    expect([clampStrength(100), clampStrength(9000)]).toEqual([600, 3000]);
    expect([1500, 1250, 1150, 950, 700].map((s) => matchup(s, 1150))).toEqual([
      'muchHarder',
      'even',
      'even',
      'easier',
      'muchEasier',
    ]);
  });

  it('uses the engine limit where it exists and approximates below it', () => {
    expect(botConfig(1325)).toMatchObject({ kind: 'engine', elo: 1325 });
    expect(botConfig(3000)).toMatchObject({ kind: 'engine', elo: 3000 });
    const temps = [600, 700, 800, 1000, 1200, 1300].map((s) => {
      const c = botConfig(s);
      if (c.kind !== 'approximate') throw new Error('expected approximation');
      return c.temperature;
    });
    expect([...temps].sort((a, b) => b - a)).toEqual(temps);
  });

  it('prefers better moves and rarely picks a blunder', () => {
    const line = (uci: string, value: number) => ({
      depth: 1,
      multipv: 1,
      score: { kind: 'cp' as const, value },
      pv: [uci],
    });
    const lines = [line('a2a3', 40), line('b2b3', 0), line('c2c3', -80), line('d2d3', -900)];
    const picks = Array.from({ length: 1000 }, (_, i) => pickWeakMove(lines, 150, i / 1000));
    const n = (u: string) => picks.filter((p) => p === u).length;
    expect(n('a2a3')).toBeGreaterThan(n('b2b3'));
    expect(n('b2b3')).toBeGreaterThan(n('c2c3'));
    expect(n('c2c3')).toBeGreaterThan(100); // plausible inaccuracies do happen
    expect(n('d2d3')).toBeLessThan(5);
    expect(pickWeakMove([], 100, 0.5)).toBeNull();
  });
});

describe('move classification', () => {
  it('classifies by lost winning chances, for both sides', () => {
    const c = (best: number, played: number) => classify(cp(best), cp(played), 'w', false);
    expect([c(20, 20), c(20, 5), c(20, -20), c(20, -60), c(20, -120), c(20, -400)]).toEqual([
      'best',
      'excellent',
      'good',
      'inaccuracy',
      'mistake',
      'blunder',
    ]);
    expect(classify(cp(-20), cp(400), 'b', false)).toBe('blunder');
  });

  it('does not punish moves in decided positions', () => {
    expect(classify(cp(1500), cp(700), 'w', false)).toBe('good');
    expect(classify(cp(-1200), { kind: 'mate', winner: 'b', moves: 2 }, 'w', false)).toBe('good');
    // A mate traded for a completely winning position is no error.
    expect(classify({ kind: 'mate', winner: 'w', moves: 4 }, cp(1000), 'w', false)).toBe('good');
  });

  it('names missed wins and missed mates', () => {
    expect(classify(cp(600), cp(0), 'w', false)).toBe('missedWin');
    expect(classify(cp(600), cp(-600), 'w', false)).toBe('blunder');
    expect(classify({ kind: 'mate', winner: 'b', moves: 3 }, cp(-200), 'b', false)).toBe('missedMate');
  });

  it('computes a reproducible accuracy', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 1);
    expect(moveAccuracy(20)).toBeGreaterThan(38);
    expect(moveAccuracy(20)).toBeLessThan(42);
    const flat = Array(21).fill(50);
    expect(gameAccuracy(flat, Array(20).fill(0), 'w')).toBeCloseTo(100, 1);
    const losses = Array(20).fill(0);
    losses[4] = 40;
    const dropped = flat.map((v, i) => (i > 4 ? 10 : v));
    expect(gameAccuracy(dropped, losses, 'w')!).toBeLessThan(80);
    expect(gameAccuracy(dropped, losses, 'b')).toBeCloseTo(100, 1);
    expect(gameAccuracy([50, 50], [0], 'b')).toBeNull();
  });
});

describe('game review', () => {
  const moves = 'e2e4 e7e5 d1h5 g8f6 h5e5'.split(' ');
  const entry = (n: number, best: string | null) => ({ score: cp(n), best, depth: 12 });
  const base: GameAnalysis = {
    engineId: 'x',
    params: { scanMs: 1, compareMs: 1, version: 1 },
    scan: [
      entry(30, 'e2e4'),
      entry(30, 'e7e5'),
      entry(30, 'g1f3'),
      entry(-20, 'b8c6'),
      entry(300, 'h5e5'),
      entry(310, 'f8e7'),
    ],
    deep: {},
    complete: false,
  };

  it('judges from the scan, then from the checked comparison', () => {
    const first = reviewMoves(base, moves, 'w');
    expect(first.map((r) => r!.class)).toEqual(['best', 'best', 'good', 'blunder', 'best']);
    expect(first[3]!.preliminary).toBe(true);
    expect(deepCandidates(base, moves, 'w')).toEqual([3, 2]);
    const checked: GameAnalysis = {
      ...base,
      deep: {
        3: {
          attempt: 'g8f6',
          solution: 'b8c6',
          lines: [
            { uci: ['g8f6', 'h5e5'], score: cp(120), depth: 18 },
            { uci: ['b8c6'], score: cp(0), depth: 18 },
          ],
        },
      },
    };
    const r = reviewMoves(checked, moves, 'w');
    expect(r[3]).toMatchObject({ class: 'mistake', best: 'b8c6', preliminary: false, after: cp(120) });
    expect(graphScores(checked, r)).toEqual([cp(30), cp(30), cp(30), cp(0), cp(120), cp(310)]);
    expect(criticalMoments(r).map((m) => m.ply)).toEqual([3]);
    expect(mistakesOf(r, 'b').map((m) => m.ply)).toEqual([3]);
    expect(mistakesOf(r, 'w')).toEqual([]);
    const s = summarize(checked, moves, 'w');
    expect(s.b.counts.mistake).toBe(1);
    expect(s.w.accuracy!).toBeGreaterThan(s.b.accuracy!);
  });

  it('handles a partly finished scan', () => {
    const partial = { ...base, scan: [...base.scan.slice(0, 2), null, null, null, null] };
    expect(reviewMoves(partial, moves, 'w').map((r) => r?.class ?? null)).toEqual(['best', null, null, null, null]);
    expect(summarize(partial, moves, 'w').w.accuracy).toBeNull();
  });

  it('keeps the game as the main line while variations branch and return', () => {
    let t = reviewTree(START_FEN, moves);
    const before = t.tree.nodes.slice(0, 6).map((n) => n.move?.uci ?? null);
    t = { ...t, tree: goTo(t.tree, 2) };
    expect(stepForward(t)).toBe(3);
    t = { ...t, tree: play(t.tree, 'g1f3')! };
    expect([inVariation(t), branchPoint(t)]).toEqual([true, 2]);
    t = { ...t, tree: play(t.tree, 'b8c6')! };
    const second = { ...t, tree: play(goTo(t.tree, 6), 'd7d6')! }; // a branch inside the variation
    expect(branchPoint(second)).toBe(2);
    expect(second.tree.nodes).toHaveLength(9);
    const back = { ...second, tree: goTo(second.tree, branchPoint(second)) };
    expect(inVariation(back)).toBe(false);
    expect(stepForward(back)).toBe(3); // forward follows the game again, not the variation
    expect(second.tree.nodes.slice(0, 6).map((n) => n.move?.uci ?? null)).toEqual(before);
    const main = treeTokens(second.tree).filter((k) => k.type === 'move' && k.depth === 0);
    expect(main).toHaveLength(5);
    // Replaying a game move while exploring stays in the game.
    expect(inVariation({ ...back, tree: play(back.tree, 'd1h5')! })).toBe(false);
  });

  it('judges an unclaimed threefold repetition on its own', () => {
    const t = reviewTree(START_FEN, `${SHUFFLE} ${SHUFFLE} e2e4`.split(' '));
    expect(searchRoot(t.tree, 4)).toEqual({ rootFen: t.tree.nodes[ROOT]!.fen, moves: SHUFFLE.split(' ') });
    expect(searchRoot(t.tree, 8)).toEqual({ rootFen: t.tree.nodes[8]!.fen, moves: [] });
    expect(searchRoot(t.tree, 9).moves).toEqual([]);
  });
});

describe('openings', () => {
  it('finds the deepest name, also by transposition', () => {
    const name = (m: string) => findOpening(playLine(START_FEN, m.split(' ')));
    expect(name('e2e4 c7c5')).toEqual({ eco: 'B20', name: 'Sicilian Defense', ply: 2 });
    expect(name('e2e4 e7e5 g1f3 b8c6 f1b5 h7h5')!.name).toContain('Ruy Lopez');
    expect(name('c2c4 e7e6 d2d4 d7d5')!.name).toBe("Queen's Gambit Declined");
    expect(findOpening([])).toBeNull();
  });
});

describe('PGN', () => {
  const src = {
    initialFen: START_FEN,
    moves: 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6'.split(' '),
    result: 'white' as const,
    date: new Date(2026, 11, 19, 12).getTime(),
    white: 'Player',
    black: 'Computer "1200"',
    timeControl: customTime(5, 3),
    event: 'Rated game',
    opening: { eco: 'C70', name: 'Ruy Lopez: Morphy Defense' },
  };

  it('round-trips a game', () => {
    const text = toPgn(src);
    expect(text).toContain('[TimeControl "300+3"]');
    expect(text).toContain('[Date "2026.12.19"]');
    expect(text).toContain('[Black "Computer \'1200\'"]');
    expect(text.trim().endsWith('1-0')).toBe(true);
    const back = parsePgnGame(text);
    expect(back.moves.map((m) => m.uci)).toEqual(src.moves);
    expect([back.result, back.headers.ECO]).toEqual(['white', 'C70']);
  });

  it('round-trips a game from another starting position', () => {
    const fen = '7k/P7/8/8/8/8/8/K7 w - - 0 1';
    const back = parsePgnGame(toPgn({ ...src, initialFen: fen, moves: ['a7a8n'], result: null }));
    expect([back.initialFen, back.moves[0]!.san, back.result]).toEqual([fen, 'a8=N', null]);
  });

  it('reads comments, variations, NAGs and several games', () => {
    const one = '[Event "A"]\n[Result "0-1"]\n\n1. e4 {best [by] test} e5 (1... c5 2. Nf3) 2. Nf3 $1 Nc6 0-1\n';
    const two = '[Event "B"]\n\n1. f3 e5 2. g4 Qh4# *\n';
    expect(splitPgn(one + '\n' + two)).toHaveLength(2);
    const r = parsePgn(one + '\n' + two);
    expect(r.games.map((g) => [g.moves.length, g.result])).toEqual([
      [4, 'black'],
      [4, 'black'], // the board shows checkmate even without a result
    ]);
    expect(parsePgn('1. e4 e5 2. Nf3').games[0]!.moves).toHaveLength(3);
  });

  it('accepts the curly quotes and dashes a phone keyboard makes', () => {
    const r = parsePgn(
      '[White \u201CMorphy\u201D] [Result \u201C1-0\u201D] 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. O\u2013O 1\u20130',
    );
    expect(r.games[0]!.headers.White).toBe('Morphy');
    expect(r.games[0]!.moves).toHaveLength(7);
    expect(r.games[0]!.result).toBe('white');
  });

  it('explains unreadable text without parser jargon', () => {
    expect(() => parsePgn('1. e4 [?] e5')).toThrow(/could not be read as chess moves/);
  });

  it('rejects what it cannot read, and keeps the good games of a file', () => {
    expect(() => parsePgn('')).toThrow(PgnError);
    expect(() => parsePgn('hello world')).toThrow(PgnError);
    expect(() => parsePgn('1. e4 e5 2. Ke3')).toThrow(/not a valid game/);
    expect(() => parsePgn('[Variant "Atomic"]\n\n1. e4 e5')).toThrow(/Atomic/);
    expect(() => parsePgn('[Event "x"]\n\n*')).toThrow(/no moves/);
    const mixed = parsePgn('[Event "A"]\n\n1. e4 e5 *\n\n[Event "B"]\n\n1. e4 e9 *\n');
    expect([mixed.games.length, mixed.errors.length]).toEqual([1, 1]);
    expect(mixed.errors[0]).toMatch(/^Game 2/);
  });
});

describe('statistics and filters', () => {
  const item = (id: number, over: Partial<GameListItem>): GameListItem => ({
    id,
    source: 'app',
    mode: 'rated',
    originalMode: 'rated',
    rated: true,
    playerColor: 'w',
    strength: 1200,
    white: null,
    black: null,
    timeControl: null,
    startedAt: id * 1000,
    finishedAt: id * 1000,
    result: 'white',
    plies: 41,
    activeMs: 60_000,
    opening: null,
    ratingChange: null,
    analysis: 'none',
    summary: null,
    ...over,
  });
  const counts = { best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 1, blunder: 2, missedWin: 1, missedMate: 0 };
  const side = { accuracy: 80, counts };
  const items = [
    item(1, {}),
    item(2, {}),
    item(3, { result: 'draw', rated: false, mode: 'friendly' }),
    item(4, { playerColor: 'b', result: 'black', strength: 1600, timeControl: customTime(10) }),
    item(5, { playerColor: 'b', strength: 2100, analysis: 'complete', summary: { w: side, b: side } }),
    item(6, { source: 'import', rated: false, mode: 'friendly', strength: null, result: 'black' }),
    item(7, { finishedAt: null, result: null }),
  ];

  it('separates rated from all games and ignores imported and unfinished ones', () => {
    const s = gameStats(items);
    expect(s.all).toEqual({ games: 5, win: 3, draw: 1, loss: 1 });
    expect(s.rated).toEqual({ games: 4, win: 3, draw: 0, loss: 1 });
    expect([s.longestStreak, s.currentStreak]).toEqual([2, 0]);
    expect(s.byColor.map((b) => b.games)).toEqual([3, 2]);
    expect(s.byStrength.map((b) => b.games)).toEqual([0, 3, 1, 1]);
    expect(s.byTime[0]).toMatchObject({ label: 'No time limit', games: 4 });
    expect([s.avgMoves, s.analyzed, s.avgAccuracy, s.avgMistakes, s.avgBlunders]).toEqual([21, 1, 80, 2, 2]);
  });

  it('applies the time window', () => {
    expect(gameStats(items, 4000).all.games).toBe(2);
    expect(gameStats([], 0).avgAccuracy).toBeNull();
  });

  it('filters the history', () => {
    const ids = (f: object) => filterGames(items, { ...NO_FILTER, ...f }).map((g) => g.id);
    expect(ids({ outcome: 'win' })).toEqual([1, 2, 4]);
    expect(ids({ mode: 'import' })).toEqual([6]);
    expect(ids({ rated: false })).toEqual([3, 6]);
    expect(ids({ color: 'b', strength: 'top' })).toEqual([5]);
    expect(ids({ analyzed: true })).toEqual([5]);
  });
});
