/**
 * Plays matches between neighbouring bot strengths with the shipped engine
 * build, to check that the approximated range below 1320 is ordered and spaced
 * sensibly. Not part of the test suite (takes minutes).
 *
 *   node scripts/calibrate_bot.mjs [games per pairing] [level,level,...]      neighbours
 *   node scripts/calibrate_bot.mjs [games per pairing] [level,level,...] 1320  each against 1320
 *
 * A level is a strength, or an experimental setting such as d1t150 (depth 1, temperature 150).
 */
import { spawn } from 'node:child_process';
import { Chess } from 'chess.js';

import { botConfig, pickWeakMove } from '../src/domain/game/strength.ts';

const games = Number(process.argv[2] ?? 60);
const levels = (process.argv[3] ?? '600,800,1000,1200,1320,1500').split(',');
const anchor = process.argv[4];

const configOf = (level) => {
  const m = /^d(\d+)t(\d+)$/.exec(level);
  return m ? { kind: 'approximate', depth: +m[1], temperature: +m[2], lines: 24 } : botConfig(Number(level));
};

class Engine {
  constructor() {
    this.p = spawn(process.execPath, ['vendor/stockfish/stockfish-19-lite-single.js']);
    this.rest = '';
    this.p.stdout.on('data', (d) => {
      const parts = (this.rest + d).split('\n');
      this.rest = parts.pop();
      for (const l of parts) this.line?.(l);
    });
  }
  move(fen, strength) {
    const c = configOf(strength);
    const engine = c.kind === 'engine';
    const lines = new Map();
    return new Promise((resolve) => {
      this.line = (l) => {
        const m = /^info depth (\d+).* multipv (\d+) score (cp|mate) (-?\d+)(?! (?:lower|upper)bound).* pv (\S+)/.exec(
          l,
        );
        if (m) lines.set(+m[2], { score: { kind: m[3], value: +m[4] }, pv: [m[5]] });
        if (l.startsWith('bestmove'))
          resolve(
            engine
              ? l.split(' ')[1]
              : (pickWeakMove([...lines.values()], c.temperature, Math.random()) ?? l.split(' ')[1]),
          );
      };
      this.p.stdin.write(
        `setoption name UCI_LimitStrength value ${engine}\n` +
          (engine ? `setoption name UCI_Elo value ${c.elo}\n` : '') +
          `setoption name MultiPV value ${engine ? 1 : c.lines}\nsetoption name Clear Hash\nposition fen ${fen}\n` +
          // The engine picks its limited move at depth 1 + skill level, at most 20.
          // 6 covers the levels tested here.
          `go depth ${engine ? 6 : c.depth}\n`,
      );
    });
  }
}

async function play(e, white, black) {
  const chess = new Chess();
  while (!chess.isGameOver() && chess.history().length < 300) {
    const u = await e.move(chess.fen(), chess.turn() === 'w' ? white : black);
    chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  }
  return chess.isCheckmate() ? (chess.turn() === 'w' ? 0 : 1) : 0.5;
}

const pairs = anchor ? levels.map((l) => [anchor, l]) : levels.slice(1).map((hi, i) => [levels[i], hi]);
await Promise.all(
  pairs.map(async ([lo, hi]) => {
    const e = new Engine();
    let s = 0;
    for (let g = 0; g < games; g++) s += g % 2 ? await play(e, hi, lo) : 1 - (await play(e, lo, hi));
    const r = s / games;
    const elo = r > 0 && r < 1 ? Math.round(-400 * Math.log10(1 / r - 1)) : r ? '>700' : '<-700';
    console.log(`${hi} vs ${lo}: ${s}/${games} = ${r.toFixed(2)}, measured difference ${elo}`);
    e.p.kill();
  }),
);
