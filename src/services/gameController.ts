import { claimableDraw } from '../domain/game/rules';
import { spend, type ClockTimes } from '../domain/game/clock';
import {
  claimDraw,
  clockRuns,
  drawOfferState,
  finish,
  flag,
  gameFens,
  isOver,
  isPlayerTurn,
  makeUnrated,
  playGameMove,
  resign,
  searchPosition,
  takeback,
  takebackPlies,
  turnOf,
  type DrawOfferState,
  type Game,
  type GameMode,
} from '../domain/game/game';
import type { RatingChange } from '../domain/game/gameRating';
import { opposite } from '../domain/analysis/score';
import type { Bot, BotMove } from '../engine/bot';
import { EngineCancelled } from '../engine/EngineService';

/**
 * Runs one game: clocks, the computer's replies, and saving after every move.
 * Not React. Screens subscribe to `view`.
 *
 * Stale results: every computer search carries a token. Anything that changes
 * the position or stops the game (takeback, resignation, suspension, leaving)
 * takes a new token, so a late answer finds a different one and is dropped.
 *
 * Pauses: `suspend` stops both clocks and the search and stores the game.
 * Clocks never run while the app is in the background or the game is closed.
 */

export interface GameView {
  game: Game;
  thinking: boolean;
  /** The engine could not answer. The clock is stopped until `retry`. */
  error: string | null;
  /** The computer is considering a draw offer. */
  offering: boolean;
  drawDeclined: boolean;
  /** Set once a finished game has been stored. */
  saved: boolean;
  saveError: string | null;
  ratingChange: RatingChange | null;
}

export interface GameControllerDeps {
  save: (g: Game) => Promise<RatingChange | null>;
  now?: () => number;
  /** Shortest time before the computer moves, so replies do not feel instant. */
  pace?: (ply: number) => number;
}

/** Between 0.45 and 1.2 s, varied by move number so the rhythm is not mechanical. */
const naturalPace = (ply: number): number => (ply < 6 ? 450 : 500 + ((ply * 7919) % 8) * 100);

export class GameController {
  view: GameView;
  private readonly listeners = new Set<() => void>();
  private readonly now: () => number;
  private readonly pace: (ply: number) => number;
  private bot: Bot | null = null;
  private running = false;
  private token = 0;
  private cancelSearch: (() => void) | null = null;
  /** Start of the current stretch of thinking; null while the clock is stopped. */
  private since: number | null = null;
  private banked = 0;
  private flagTimer: ReturnType<typeof setTimeout> | null = null;
  private replyTimer: ReturnType<typeof setTimeout> | null = null;
  private saves: Promise<unknown> = Promise.resolve();

  constructor(
    game: Game,
    private readonly deps: GameControllerDeps,
  ) {
    this.now = deps.now ?? Date.now;
    this.pace = deps.pace ?? naturalPace;
    this.view = {
      game,
      thinking: false,
      error: null,
      offering: false,
      drawDeclined: false,
      saved: isOver(game),
      saveError: null,
      ratingChange: null,
    };
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getView = (): GameView => this.view;

  private set(patch: Partial<GameView>): void {
    this.view = { ...this.view, ...patch };
    for (const l of [...this.listeners]) l();
  }

  // ------------------------------------------------------------ lifecycle

  /** Connects or disconnects the engine. The computer starts thinking as soon as it can. */
  setBot(bot: Bot | null): void {
    if (bot === this.bot) return;
    this.interrupt();
    this.bot = bot;
    this.proceed();
  }

  resume(): void {
    if (this.running) return;
    this.running = true;
    this.proceed();
  }

  suspend(): void {
    if (!this.running) return;
    this.interrupt();
    this.running = false;
    if (!isOver(this.view.game)) this.persist();
  }

  /** Waits until everything that was queued is stored. */
  async flushed(): Promise<void> {
    await this.saves;
  }

  retry(): void {
    this.set({ error: null });
    this.proceed();
  }

  // ------------------------------------------------------------ clock

  /** Clocks at this moment, or null without a time limit. */
  clockNow(): ClockTimes | null {
    const { game } = this.view;
    if (!game.clock || this.since === null || !clockRuns(game)) return game.clock;
    return spend(game.clock, turnOf(game), this.now() - this.since);
  }

  private startTurn(): void {
    if (this.since !== null) return;
    this.since = this.now();
    const { game } = this.view;
    if (!clockRuns(game)) return;
    this.flagTimer = setTimeout(() => this.onFlag(), game.clock![turnOf(game)]);
  }

  /** Ends the current stretch of thinking and returns its length. */
  private stopTurn(): number {
    const ms = this.since === null ? 0 : Math.max(0, this.now() - this.since);
    this.since = null;
    if (this.flagTimer) clearTimeout(this.flagTimer);
    this.flagTimer = null;
    return ms;
  }

  /** Books the time used so far without a move, for a pause. */
  private bank(): void {
    const ms = this.stopTurn();
    if (ms === 0) return;
    this.banked += ms;
    const { game } = this.view;
    const clock = game.clock && clockRuns(game) ? spend(game.clock, turnOf(game), ms) : game.clock;
    this.set({ game: { ...game, clock, activeMs: game.activeMs + ms } });
  }

  private onFlag(): void {
    const ms = this.stopTurn();
    this.dropSearch();
    const { game } = this.view;
    this.commit(flag({ ...game, activeMs: game.activeMs + ms }, this.now()));
  }

  private outOfTime(): boolean {
    const c = this.clockNow();
    return !!c && clockRuns(this.view.game) && c[turnOf(this.view.game)] <= 0;
  }

  // ------------------------------------------------------------ flow

  private dropSearch(): void {
    this.token++;
    this.cancelSearch?.();
    this.cancelSearch = null;
    if (this.replyTimer) clearTimeout(this.replyTimer);
    this.replyTimer = null;
    if (this.view.thinking || this.view.offering) this.set({ thinking: false, offering: false });
  }

  /** Stops the search and the clock, keeping the time used. */
  private interrupt(): void {
    this.dropSearch();
    this.bank();
  }

  private proceed(): void {
    const { game, error } = this.view;
    if (!this.running || isOver(game) || error) return;
    if (isPlayerTurn(game)) this.startTurn();
    else if (this.bot && !this.cancelSearch && !this.replyTimer) this.think();
  }

  private commit(game: Game): void {
    this.banked = 0;
    this.set({ game, drawDeclined: false });
    this.persist();
    this.proceed();
  }

  private persist(): void {
    const { game } = this.view;
    this.saves = this.saves
      .then(() => this.deps.save(game))
      .then(
        (ratingChange) => {
          if (isOver(game)) this.set({ saved: true, ratingChange, saveError: null });
          else if (this.view.saveError) this.set({ saveError: null });
        },
        (e: unknown) => this.set({ saveError: e instanceof Error ? e.message : 'Saving failed.' }),
      );
  }

  /** Tries to store the game again after a failure. */
  retrySave(): void {
    this.persist();
  }

  private apply(uci: string): boolean {
    if (this.outOfTime()) {
      this.onFlag();
      return false;
    }
    const { game } = this.view;
    const ms = this.since === null ? 0 : Math.max(0, this.now() - this.since);
    const next = playGameMove(game, uci, ms, this.now(), this.banked);
    if (!next) return false;
    this.stopTurn();
    this.commit({ ...next, activeMs: game.activeMs + ms });
    return true;
  }

  private think(): void {
    const { game } = this.view;
    const token = ++this.token;
    this.startTurn();
    const started = this.now();
    const side = opposite(game.playerColor);
    // Spend about a thirtieth of the remaining time plus half the increment.
    const budget = game.clock ? game.clock[side] / 30 + (game.timeControl?.incrementMs ?? 0) / 2 : Infinity;
    const h = this.bot!.move(searchPosition(game), game.bot, budget);
    this.cancelSearch = h.cancel;
    this.set({ thinking: true });
    h.result.then(
      (m) => {
        if (token !== this.token) return;
        this.cancelSearch = null;
        const wait = Math.max(0, Math.min(this.pace(game.moves.length), budget) - (this.now() - started));
        this.replyTimer = setTimeout(() => {
          if (token !== this.token) return;
          this.replyTimer = null;
          this.set({ thinking: false });
          this.reply(m);
        }, wait);
      },
      (e: unknown) => {
        if (token !== this.token) return;
        this.interrupt();
        // A cancelled search is asked again on resume; anything else needs the user.
        if (!(e instanceof EngineCancelled)) this.set({ error: e instanceof Error ? e.message : 'The engine failed.' });
      },
    );
  }

  /** The computer claims an available draw when it does not think it is better; otherwise it moves. */
  private reply(m: BotMove): void {
    const { game } = this.view;
    const notBetter = !m.score || (m.score.kind === 'cp' ? m.score.value <= 0 : m.score.value <= 0);
    if (notBetter && claimableDraw(gameFens(game))) {
      const ms = this.stopTurn();
      this.commit(claimDraw({ ...game, activeMs: game.activeMs + ms }, this.now()));
      return;
    }
    if (!this.apply(m.uci) && !isOver(this.view.game)) {
      this.bank();
      this.set({ error: 'The engine returned an illegal move.' });
    }
  }

  // ------------------------------------------------------------ player actions

  playerMove(uci: string): boolean {
    if (!this.running || !isPlayerTurn(this.view.game)) return false;
    this.dropSearch(); // a pending draw offer lapses
    return this.apply(uci);
  }

  resign(): void {
    if (isOver(this.view.game)) return;
    this.interrupt();
    this.commit(resign(this.view.game, this.view.game.playerColor, this.now()));
  }

  claimableDraw(): ReturnType<typeof claimableDraw> {
    const { game } = this.view;
    return isPlayerTurn(game) ? claimableDraw(gameFens(game)) : null;
  }

  claimDraw(): void {
    if (!this.claimableDraw()) return;
    this.interrupt();
    this.commit(claimDraw(this.view.game, this.now()));
  }

  canTakeBack(): boolean {
    return !this.view.game.rated && takebackPlies(this.view.game) > 0;
  }

  /** In a rated game call `makeUnrated` first, after asking the player. */
  takeback(): void {
    if (!this.canTakeBack()) return;
    this.interrupt();
    this.set({ error: null });
    this.commit(takeback(this.view.game));
  }

  /** Permanent. */
  makeUnrated(mode: Exclude<GameMode, 'rated'>): void {
    const { game } = this.view;
    if (isOver(game) || (!game.rated && game.mode === mode)) return;
    this.set({ game: makeUnrated(game, mode) });
    this.persist();
  }

  offerDraw(): DrawOfferState {
    const { game } = this.view;
    const state = drawOfferState(game);
    if (state !== 'ok' || !this.bot || this.view.offering) return state;
    const token = ++this.token;
    const h = this.bot.acceptsDraw(searchPosition(game));
    this.cancelSearch = h.cancel;
    this.set({ offering: true, drawDeclined: false });
    h.result.then(
      (yes) => {
        if (token !== this.token) return;
        this.cancelSearch = null;
        this.set({ offering: false });
        const g = { ...this.view.game, drawOfferPly: game.moves.length };
        if (yes) {
          this.bank();
          this.commit(finish({ ...this.view.game, drawOfferPly: g.drawOfferPly }, 'draw', 'agreement', this.now()));
        } else {
          this.set({ game: g, drawDeclined: true });
          this.persist();
        }
      },
      () => {
        if (token !== this.token) return;
        this.cancelSearch = null;
        this.set({ offering: false });
      },
    );
    return state;
  }
}
