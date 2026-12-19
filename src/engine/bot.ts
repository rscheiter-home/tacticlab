import { pickWeakMove, type BotConfig } from '../domain/game/strength';
import { DRAW_ACCEPT_CP } from '../domain/game/game';
import type { EngineService } from './EngineService';
import type { Handle } from './Analyzer';
import type { Score } from './uci';

/** The computer opponent: turns a bot configuration into a move, using the shared engine service. */

export interface BotPosition {
  /** Position after the last capture or pawn move, and the moves since (repetitions matter). */
  fen: string;
  moves: string[];
}

export interface BotMove {
  uci: string;
  /** From the computer's point of view. */
  score: Score | null;
}

/** Depth of the search that answers draw offers. A fixed depth makes the answer reproducible. */
const DRAW_DEPTH = 12;

export interface Bot {
  move(p: BotPosition, config: BotConfig, maxMs?: number): Handle<BotMove>;
  acceptsDraw(p: BotPosition): Handle<boolean>;
}

export class EngineBot implements Bot {
  constructor(
    private readonly engine: EngineService,
    private readonly random: () => number = Math.random,
  ) {}

  /** `maxMs` shortens the search when the computer is short of time. */
  move(p: BotPosition, config: BotConfig, maxMs = Infinity): Handle<BotMove> {
    const h =
      config.kind === 'engine'
        ? this.engine.search(
            {
              ...p,
              play: { elo: config.elo },
              movetimeMs: Math.round(Math.max(50, Math.min(config.movetimeMs, maxMs))),
            },
            { urgent: true },
          )
        : this.engine.search(
            { ...p, play: { elo: null }, multiPv: config.lines, depth: config.depth, movetimeMs: 1_000 },
            { urgent: true },
          );
    const result = h.result.then((r): BotMove => {
      const uci =
        config.kind === 'engine'
          ? r.bestMove
          : (pickWeakMove(r.lines, config.temperature, this.random()) ?? r.bestMove);
      if (!uci) throw new Error('The engine returned no move.');
      return { uci, score: r.lines[0]?.score ?? null };
    });
    return { result, cancel: h.cancel };
  }

  /** The position has the player to move, so the engine's score is the player's. */
  acceptsDraw(p: BotPosition): Handle<boolean> {
    const h = this.engine.search({ ...p, play: { elo: null }, depth: DRAW_DEPTH }, { urgent: true });
    const result = h.result.then((r) => {
      const s = r.lines[0]?.score;
      return !!s && (s.kind === 'cp' ? -s.value <= DRAW_ACCEPT_CP : s.value > 0);
    });
    return { result, cancel: h.cancel };
  }
}
