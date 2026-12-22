import type { TimeControl } from '../domain/game/clock';
import { currentFen, isOver, type EndReason, type Game, type GameMode, type GameResult } from '../domain/game/game';
import type { RatingChange } from '../domain/game/gameRating';
import type { GameListItem } from '../domain/game/gameStats';
import { findOpening } from '../domain/game/openings';
import type { PgnGame } from '../domain/game/pgn';
import type { GameAnalysis, GameSummary } from '../domain/game/review';
import { botConfig, type BotConfig } from '../domain/game/strength';
import { playLine } from '../domain/analysis/position';
import type { Color } from '../domain/puzzle';
import type { Sql, SqlValue } from './sql';

/** Games, gameplay ratings and game analysis. Never reads or writes puzzle tables. */

/** Moves as stored: UCI, time spent, clocks after the move. SAN and positions are rebuilt by chess.js. */
interface StoredMove {
  u: string;
  t?: number;
  w?: number;
  b?: number;
}

interface GameRow {
  id: number;
  source: 'app' | 'import';
  status: 'active' | 'finished';
  mode: GameMode;
  original_mode: GameMode;
  rated: number;
  player_color: Color | null;
  strength: number | null;
  bot: string | null;
  initial_fen: string;
  moves: string;
  plies: number;
  time_initial_ms: number | null;
  time_increment_ms: number | null;
  clock_w: number | null;
  clock_b: number | null;
  takebacks: number;
  draw_offer_ply: number | null;
  started_at: number;
  updated_at: number;
  finished_at: number | null;
  active_ms: number;
  result: GameResult | null;
  reason: EndReason | null;
  eco: string | null;
  opening: string | null;
  headers: string | null;
  analysis_state: GameListItem['analysis'];
  summary: string | null;
  rating_change: number | null;
}

export interface StoredRating extends RatingChange {
  gameId: number;
  completedAt: number;
}

/** A finished or imported game for review, whichever way it came in. */
export interface GameRecord {
  item: GameListItem;
  initialFen: string;
  moves: string[];
  reason: EndReason | null;
  takebacks: number;
  headers: Record<string, string>;
}

function parseJson<T>(raw: string | null, fallback: T): T {
  if (raw === null) return fallback;
  try {
    return (JSON.parse(raw) as T) ?? fallback;
  } catch {
    return fallback;
  }
}

const timeOf = (r: GameRow): TimeControl =>
  r.time_initial_ms === null ? null : { initialMs: r.time_initial_ms, incrementMs: r.time_increment_ms ?? 0 };

function toItem(r: GameRow): GameListItem {
  const h = parseJson<Record<string, string>>(r.headers, {});
  return {
    id: r.id,
    source: r.source,
    mode: r.mode,
    originalMode: r.original_mode,
    rated: r.rated === 1,
    playerColor: r.player_color,
    strength: r.strength,
    white: r.source === 'import' ? (h.White ?? null) : null,
    black: r.source === 'import' ? (h.Black ?? null) : null,
    timeControl: timeOf(r),
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    result: r.result,
    plies: r.plies,
    activeMs: r.active_ms,
    opening: r.eco && r.opening ? { eco: r.eco, name: r.opening } : null,
    ratingChange: r.rating_change,
    analysis: r.analysis_state,
    summary: parseJson<GameSummary | null>(r.summary, null),
  };
}

const LIST_COLUMNS = `g.id, g.source, g.status, g.mode, g.original_mode, g.rated, g.player_color, g.strength, g.plies,
  g.time_initial_ms, g.time_increment_ms, g.started_at, g.updated_at, g.finished_at, g.active_ms, g.result, g.reason,
  g.eco, g.opening, g.headers, g.analysis_state, g.summary, r.rating_change`;

export class GameRepo {
  constructor(
    private readonly db: Sql,
    /** Games whose detailed engine results are kept. Older ones keep their summary and can be analysed again. */
    private readonly maxAnalyses = 300,
  ) {}

  transaction<T>(fn: () => Promise<T>): Promise<T> {
    return this.db.transaction(fn);
  }

  // ------------------------------------------------------------ games

  private columns(g: Game): Record<string, SqlValue> {
    const opening = g.initialFen.startsWith('rnbqkbnr/pppppppp/') ? findOpening(g.moves) : null;
    return {
      mode: g.mode,
      current_fen: currentFen(g),
      moves: JSON.stringify(
        g.moves.map((m): StoredMove => ({ u: m.uci, t: Math.round(m.spentMs), ...roundClock(m.clock) })),
      ),
      plies: g.moves.length,
      clock_w: g.clock ? Math.round(g.clock.w) : null,
      clock_b: g.clock ? Math.round(g.clock.b) : null,
      takebacks: g.takebacks,
      draw_offer_ply: g.drawOfferPly,
      active_ms: Math.round(g.activeMs),
      eco: opening?.eco ?? null,
      opening: opening?.name ?? null,
    };
  }

  async insert(g: Game, now: number): Promise<number> {
    const cols: Record<string, SqlValue> = {
      ...this.columns(g),
      source: 'app',
      status: 'active',
      original_mode: g.originalMode,
      rated: g.rated ? 1 : 0,
      player_color: g.playerColor,
      strength: g.strength,
      bot: JSON.stringify(g.bot),
      initial_fen: g.initialFen,
      time_initial_ms: g.timeControl?.initialMs ?? null,
      time_increment_ms: g.timeControl?.incrementMs ?? null,
      started_at: g.startedAt,
      updated_at: now,
    };
    return this.insertRow(cols);
  }

  private async insertRow(cols: Record<string, SqlValue>): Promise<number> {
    const names = Object.keys(cols);
    const r = await this.db.run(
      `INSERT INTO games(${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
      Object.values(cols),
    );
    return r.lastInsertRowId;
  }

  /**
   * Stores the state of an unfinished game. A finished game is never changed,
   * and a game that became unrated stays unrated whatever the caller passes.
   */
  async saveActive(g: Game, now: number): Promise<boolean> {
    const cols = this.columns(g);
    const names = Object.keys(cols);
    const r = await this.db.run(
      `UPDATE games SET ${names.map((n) => `${n} = ?`).join(', ')}, rated = MIN(rated, ?), updated_at = ?
       WHERE id = ? AND status = 'active'`,
      [...Object.values(cols), g.rated ? 1 : 0, now, g.id],
    );
    return r.changes === 1;
  }

  /** Marks a game as finished. False if it already was, so follow-up work can run exactly once. */
  async finish(g: Game, now: number): Promise<boolean> {
    if (!isOver(g) || !(await this.saveActive(g, now))) return false;
    const r = await this.db.run(
      `UPDATE games SET status = 'finished', result = ?, reason = ?, finished_at = ? WHERE id = ? AND status = 'active'`,
      [g.result, g.reason, g.finishedAt, g.id],
    );
    return r.changes === 1;
  }

  private row(id: number): Promise<GameRow | null> {
    return this.db.first<GameRow>(
      `SELECT g.*, r.rating_change FROM games g LEFT JOIN game_ratings r ON r.game_id = g.id WHERE g.id = ?`,
      [id],
    );
  }

  async isRated(id: number): Promise<boolean> {
    return (await this.db.first<{ rated: number }>('SELECT rated FROM games WHERE id = ?', [id]))?.rated === 1;
  }

  /** The full state of a game played in the app. Null for imported or unreadable games. */
  async loadGame(id: number): Promise<Game | null> {
    const r = await this.row(id);
    if (!r || r.source !== 'app' || !r.player_color || r.strength === null) return null;
    const stored = parseJson<StoredMove[]>(r.moves, []);
    const line = playLine(
      r.initial_fen,
      stored.map((m) => m.u),
    );
    const timeControl = timeOf(r);
    const clock = (w?: number | null, b?: number | null) =>
      timeControl ? { w: w ?? timeControl.initialMs, b: b ?? timeControl.initialMs } : null;
    return {
      id: r.id,
      mode: r.mode,
      originalMode: r.original_mode,
      rated: r.rated === 1,
      playerColor: r.player_color,
      strength: r.strength,
      bot: parseJson<BotConfig>(r.bot, botConfig(r.strength)),
      timeControl,
      initialFen: r.initial_fen,
      moves: line.map((m, i) => ({ ...m, spentMs: stored[i]!.t ?? 0, clock: clock(stored[i]!.w, stored[i]!.b) })),
      clock: clock(r.clock_w, r.clock_b),
      takebacks: r.takebacks,
      startedAt: r.started_at,
      activeMs: r.active_ms,
      finishedAt: r.finished_at,
      result: r.result,
      reason: r.reason,
      drawOfferPly: r.draw_offer_ply,
    };
  }

  async record(id: number): Promise<GameRecord | null> {
    const r = await this.row(id);
    if (!r) return null;
    const moves = parseJson<StoredMove[]>(r.moves, []).map((m) => m.u);
    return {
      item: toItem(r),
      initialFen: r.initial_fen,
      moves: playLine(r.initial_fen, moves).map((m) => m.uci),
      reason: r.reason,
      takebacks: r.takebacks,
      headers: parseJson<Record<string, string>>(r.headers, {}),
    };
  }

  async list(status: 'active' | 'finished', limit = -1): Promise<GameListItem[]> {
    const rows = await this.db.all<GameRow>(
      `SELECT ${LIST_COLUMNS} FROM games g LEFT JOIN game_ratings r ON r.game_id = g.id
       WHERE g.status = ? ORDER BY COALESCE(g.finished_at, g.updated_at) DESC, g.id DESC LIMIT ?`,
      [status, limit],
    );
    return rows.map(toItem);
  }

  async activeRatedId(): Promise<number | null> {
    const r = await this.db.first<{ id: number }>("SELECT id FROM games WHERE status = 'active' AND rated = 1");
    return r?.id ?? null;
  }

  /** Deletes the game and its analysis. Its rating change stays in the rating history. */
  async remove(id: number): Promise<void> {
    await this.db.run('DELETE FROM games WHERE id = ?', [id]);
  }

  /** The side an imported game is reviewed from. The recorded moves are not touched. */
  async setImportedSide(id: number, side: Color | null): Promise<void> {
    await this.db.run("UPDATE games SET player_color = ? WHERE id = ? AND source = 'import'", [side, id]);
  }

  async insertImported(g: PgnGame, playerColor: Color | null, playedAt: number, now: number): Promise<number> {
    const last = g.moves[g.moves.length - 1]!;
    const opening = g.initialFen.startsWith('rnbqkbnr/pppppppp/') ? findOpening(g.moves) : null;
    return this.insertRow({
      source: 'import',
      status: 'finished',
      mode: 'friendly',
      original_mode: 'friendly',
      rated: 0,
      player_color: playerColor,
      initial_fen: g.initialFen,
      current_fen: last.fen,
      moves: JSON.stringify(g.moves.map((m): StoredMove => ({ u: m.uci }))),
      plies: g.moves.length,
      started_at: playedAt,
      updated_at: now,
      finished_at: playedAt,
      result: g.result,
      eco: opening?.eco ?? null,
      opening: opening?.name ?? null,
      headers: JSON.stringify(g.headers),
    });
  }

  // ------------------------------------------------------------ ratings

  async insertRating(gameId: number, c: RatingChange, g: Game): Promise<void> {
    await this.db.run(
      `INSERT INTO game_ratings(game_id, completed_at, opponent_rating, expected, score, k, rating_before, rating_after,
         rating_change, provisional, player_color, time_initial_ms, time_increment_ms)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        gameId,
        g.finishedAt!,
        c.opponent,
        c.expected,
        c.score,
        c.k,
        c.before,
        c.after,
        c.change,
        c.provisional ? 1 : 0,
        g.playerColor,
        g.timeControl?.initialMs ?? null,
        g.timeControl?.incrementMs ?? null,
      ],
    );
  }

  /** Every rated game, oldest first. */
  async ratings(): Promise<StoredRating[]> {
    const rows = await this.db.all<{
      game_id: number;
      completed_at: number;
      opponent_rating: number;
      expected: number;
      score: number;
      k: number;
      rating_before: number;
      rating_after: number;
      rating_change: number;
      provisional: number;
    }>('SELECT * FROM game_ratings ORDER BY id');
    return rows.map((r) => ({
      gameId: r.game_id,
      completedAt: r.completed_at,
      opponent: r.opponent_rating,
      expected: r.expected,
      score: r.score,
      k: r.k,
      before: r.rating_before,
      after: r.rating_after,
      change: r.rating_change,
      provisional: r.provisional === 1,
    }));
  }

  /** Current rating and number of rated games. Null rating before the first one. */
  async ratingState(): Promise<{ rating: number | null; games: number }> {
    const last = await this.db.first<{ a: number }>('SELECT rating_after AS a FROM game_ratings ORDER BY id DESC LIMIT 1');
    const n = await this.db.first<{ n: number }>('SELECT COUNT(*) AS n FROM game_ratings');
    return { rating: last?.a ?? null, games: n?.n ?? 0 };
  }

  // ------------------------------------------------------------ analysis

  async analysis(gameId: number, engineId: string): Promise<GameAnalysis | null> {
    const r = await this.db.first<{ data: string }>(
      'SELECT data FROM game_analysis WHERE game_id = ? AND engine_id = ?',
      [gameId, engineId],
    );
    const a = parseJson<GameAnalysis | null>(r?.data ?? null, null);
    return a && Array.isArray(a.scan) && a.deep ? a : null;
  }

  async saveAnalysis(gameId: number, a: GameAnalysis, summary: GameSummary | null, now: number): Promise<void> {
    await this.db.transaction(async () => {
      const r = await this.db.run('UPDATE games SET analysis_state = ?, summary = ? WHERE id = ?', [
        a.complete ? 'complete' : 'partial',
        summary ? JSON.stringify(summary) : null,
        gameId,
      ]);
      if (r.changes === 0) return; // deleted meanwhile
      await this.db.run(
        `INSERT INTO game_analysis(game_id, engine_id, data, updated_at) VALUES (?,?,?,?)
         ON CONFLICT(game_id) DO UPDATE SET engine_id = excluded.engine_id, data = excluded.data,
           updated_at = excluded.updated_at`,
        [gameId, a.engineId, JSON.stringify(a), now],
      );
      await this.db.run(
        `DELETE FROM game_analysis WHERE game_id IN
           (SELECT game_id FROM game_analysis ORDER BY updated_at DESC, game_id DESC LIMIT -1 OFFSET ?)`,
        [this.maxAnalyses],
      );
    });
  }
}

function roundClock(c: { w: number; b: number } | null): { w?: number; b?: number } {
  return c ? { w: Math.round(c.w), b: Math.round(c.b) } : {};
}
