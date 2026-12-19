import type { GameRecord, GameRepo, StoredRating } from '../data/gameRepo';
import type { ProgressRepo } from '../data/progressRepo';
import type { TimeControl } from '../domain/game/clock';
import { newGame, outcomeFor, REASON_TEXT, isOver, type Game, type GameMode } from '../domain/game/game';
import {
  DEFAULT_GAME_RATING,
  MIN_GAME_RATING,
  PROVISIONAL_RATED_GAMES,
  ratingChange,
  type RatingChange,
} from '../domain/game/gameRating';
import { parsePgn, toPgn, type PgnGame } from '../domain/game/pgn';
import type { GameAnalysis, GameSummary } from '../domain/game/review';
import { botConfig, clampStrength, recommendedStrength } from '../domain/game/strength';
import type { Color } from '../domain/puzzle';

/**
 * Application service for games: the only place that combines game rules,
 * the gameplay rating and storage. It has no access to the puzzle rating.
 */

const KV_START_RATING = 'game.startRating';
const KV_PREFS = 'game.prefs';

export interface GamePrefs {
  mode: GameMode;
  color: Color | 'random';
  timeControl: TimeControl;
  /** null: follow the recommendation as the rating changes. */
  strength: number | null;
  evalBar: boolean;
  arrows: boolean;
}

export const DEFAULT_PREFS: GamePrefs = {
  mode: 'rated',
  color: 'random',
  timeControl: null,
  strength: null,
  evalBar: true,
  arrows: false,
};

export function sanitizePrefs(raw: unknown): GamePrefs {
  const p: GamePrefs = { ...DEFAULT_PREFS };
  if (!raw || typeof raw !== 'object') return p;
  const r = raw as Partial<Record<keyof GamePrefs, unknown>>;
  if (r.mode === 'rated' || r.mode === 'friendly' || r.mode === 'assisted') p.mode = r.mode;
  if (r.color === 'w' || r.color === 'b' || r.color === 'random') p.color = r.color;
  if (typeof r.strength === 'number' && Number.isFinite(r.strength)) p.strength = clampStrength(r.strength);
  const t = r.timeControl as { initialMs?: unknown; incrementMs?: unknown } | null | undefined;
  if (t && typeof t.initialMs === 'number' && typeof t.incrementMs === 'number') {
    if (t.initialMs >= 60_000 && t.initialMs <= 180 * 60_000 && t.incrementMs >= 0 && t.incrementMs <= 60_000)
      p.timeControl = { initialMs: t.initialMs, incrementMs: t.incrementMs };
  }
  if (typeof r.evalBar === 'boolean') p.evalBar = r.evalBar;
  if (typeof r.arrows === 'boolean') p.arrows = r.arrows;
  return p;
}

export interface GamePlayer {
  rating: number;
  ratedGames: number;
  provisional: boolean;
  /** The one-time starting estimate can still be given. */
  needsStart: boolean;
}

export class ActiveRatedGameError extends Error {
  constructor(readonly gameId: number) {
    super('Finish or resign your current rated game first.');
  }
}

export class GameService {
  constructor(
    readonly repo: GameRepo,
    private readonly kv: Pick<ProgressRepo, 'getKv' | 'setKv' | 'getJson' | 'setJson'>,
    readonly now: () => number = Date.now,
    private readonly random: () => number = Math.random,
  ) {}

  // ------------------------------------------------------------ rating & preferences

  async player(): Promise<GamePlayer> {
    const { rating, games } = await this.repo.ratingState();
    const start = await this.kv.getKv(KV_START_RATING);
    const s = Number(start);
    return {
      rating: rating ?? (start !== null && Number.isFinite(s) ? s : DEFAULT_GAME_RATING),
      ratedGames: games,
      provisional: games < PROVISIONAL_RATED_GAMES,
      needsStart: games === 0 && start === null,
    };
  }

  /** One time only, before the first rated game. Returns whether it was accepted. */
  async setStartRating(rating: number): Promise<boolean> {
    if (!(await this.player()).needsStart) return false;
    await this.kv.setKv(KV_START_RATING, String(Math.max(MIN_GAME_RATING, Math.round(rating))));
    return true;
  }

  async prefs(): Promise<GamePrefs> {
    return sanitizePrefs(await this.kv.getJson<unknown>(KV_PREFS, null));
  }

  async savePrefs(p: GamePrefs): Promise<void> {
    await this.kv.setJson(KV_PREFS, p);
  }

  // ------------------------------------------------------------ playing

  /** Creates and stores a game. Only one rated game can be unfinished at a time. */
  async start(p: GamePrefs): Promise<Game> {
    const { rating } = await this.player();
    const strength = p.strength ?? recommendedStrength(rating);
    const playerColor: Color = p.color === 'random' ? (this.random() < 0.5 ? 'w' : 'b') : p.color;
    const setup = { mode: p.mode, playerColor, strength, bot: botConfig(strength), timeControl: p.timeControl };
    return this.repo.transaction(async () => {
      if (p.mode === 'rated') {
        const active = await this.repo.activeRatedId();
        if (active !== null) throw new ActiveRatedGameError(active);
      }
      const g = newGame(0, setup, this.now());
      return { ...g, id: await this.repo.insert(g, this.now()) };
    });
  }

  /** Same settings, colour and opponent as the given game. */
  async rematch(g: Game): Promise<Game> {
    const prefs = await this.prefs();
    return this.start({
      ...prefs,
      mode: g.originalMode,
      color: g.playerColor,
      strength: g.strength,
      timeControl: g.timeControl,
    });
  }

  /**
   * Stores the game. When it has ended, the result and the rating change are
   * written in one transaction, and only the call that finishes the game can
   * change the rating. Returns the rating change that belongs to the game.
   */
  async save(g: Game): Promise<RatingChange | null> {
    if (!isOver(g)) {
      await this.repo.saveActive(g, this.now());
      return null;
    }
    return this.repo.transaction(async () => {
      // Eligibility comes from storage as well: once unrated, always unrated.
      const rated = g.rated && (await this.repo.isRated(g.id));
      if (!(await this.repo.finish(g, this.now()))) return this.ratingOf(g.id);
      if (!rated) return null;
      const { rating } = await this.player();
      const { games } = await this.repo.ratingState();
      const c = ratingChange(rating, g.strength, outcomeFor(g.result!, g.playerColor), games);
      await this.repo.insertRating(g.id, c, g);
      return c;
    });
  }

  async ratingOf(gameId: number): Promise<StoredRating | null> {
    return (await this.repo.ratings()).find((r) => r.gameId === gameId) ?? null;
  }

  /**
   * Removes a game. An unfinished rated game can only be removed before the
   * player has moved; after that it has to be played or resigned.
   */
  async remove(id: number): Promise<boolean> {
    const g = await this.repo.loadGame(id);
    if (g && !isOver(g) && g.rated && !canAbort(g)) return false;
    await this.repo.remove(id);
    return true;
  }

  // ------------------------------------------------------------ PGN

  async exportPgn(r: GameRecord, opponentName = 'Computer'): Promise<string> {
    const { item } = r;
    const bot = `${opponentName} (${item.strength ?? ''})`;
    const own = (c: Color, header?: string) =>
      item.source === 'import' ? (header ?? '?') : item.playerColor === c ? 'Player' : bot;
    return toPgn({
      initialFen: r.initialFen,
      moves: r.moves,
      result: item.result,
      date: item.finishedAt ?? item.startedAt,
      white: own('w', r.headers.White),
      black: own('b', r.headers.Black),
      timeControl: item.timeControl,
      event:
        item.source === 'import' ? (r.headers.Event ?? 'Imported game') : `${item.rated ? 'Rated' : 'Casual'} game`,
      termination: r.reason ? REASON_TEXT[r.reason] : undefined,
      opening: item.opening,
      extra: item.source === 'import' ? r.headers : undefined,
    });
  }

  previewPgn(text: string): { games: PgnGame[]; errors: string[] } {
    return parsePgn(text);
  }

  async importGames(games: PgnGame[], side: Color | null): Promise<number[]> {
    const now = this.now();
    return this.repo.transaction(async () => {
      const ids: number[] = [];
      for (const g of games) ids.push(await this.repo.insertImported(g, side, pgnDate(g.headers) ?? now, now));
      return ids;
    });
  }

  // ------------------------------------------------------------ analysis

  saveAnalysis(gameId: number, a: GameAnalysis, summary: GameSummary | null): Promise<void> {
    return this.repo.saveAnalysis(gameId, a, summary, this.now());
  }
}

/** Nothing has been decided before the player's first move, so such a game may be dropped. */
export const canAbort = (g: Game): boolean => g.moves.length < (g.playerColor === 'w' ? 1 : 2);

/** "2024.03.05" in local time, at noon so that no time zone moves it to another day. */
function pgnDate(h: Record<string, string>): number | null {
  const m = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(h.UTCDate ?? h.Date ?? '');
  if (!m) return null;
  const t = new Date(+m[1]!, +m[2]! - 1, +m[3]!, 12).getTime();
  return Number.isFinite(t) && t <= Date.now() ? t : null;
}
