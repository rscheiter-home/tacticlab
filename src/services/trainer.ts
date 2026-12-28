import { buildExport, parseExport, type ProgressExport } from '../domain/exportFormat';
import type { PuzzleRecord } from '../domain/puzzle';
import { outcome as sessionOutcome, type Outcome, type SessionState } from '../domain/puzzleSession';
import { DEFAULT_RATING, clampRating, updateRating } from '../domain/rating';
import { sanitizeSettings, type Settings } from '../domain/settings';
import { onAttempt, reviewPriority, type ReviewItem } from '../domain/srs';
import { computeStreaks, localDay, weakness } from '../domain/stats';
import { STAT_TAGS, categoriesForTags } from '../domain/themes';
import {
  adaptiveTarget,
  isRatedMode,
  jitterTarget,
  planWorkout,
  rushPuzzleRating,
  workoutSize,
  type ModeKey,
  type SessionConfig,
  type WorkoutMinutes,
} from '../domain/training';
import { SCHEMA_VERSION } from '../data/migrations';
import type { ProgressRepo, WorkoutRow } from '../data/progressRepo';
import type { PuzzleRepo } from '../data/puzzleRepo';

const KV_RATING = 'player.rating';
const KV_GAMES = 'player.games';
const KV_ONBOARDED = 'player.onboarded';
const KV_SETTINGS = 'settings';

export interface PlayerState {
  rating: number;
  games: number;
  onboarded: boolean;
}

export interface AttemptResult {
  attemptId: number;
  outcome: Outcome;
  rated: boolean;
  ratingBefore: number;
  ratingAfter: number;
}

export interface WeakTheme {
  theme: string;
  attempts: number;
  solved: number;
  weakness: number;
}

/**
 * Application service: the only place that combines domain rules with
 * persistence. Screens call this; they never touch SQL directly.
 */
export class Trainer {
  constructor(
    readonly puzzles: PuzzleRepo,
    readonly progress: ProgressRepo,
    private readonly now: () => number = Date.now,
    private readonly random: () => number = Math.random,
  ) {}

  // ------------------------------------------------------------ player & settings

  async player(): Promise<PlayerState> {
    const [r, g, o] = await Promise.all([
      this.progress.getKv(KV_RATING),
      this.progress.getKv(KV_GAMES),
      this.progress.getKv(KV_ONBOARDED),
    ]);
    const rating = Number(r);
    const games = Number(g);
    return {
      rating: r && Number.isFinite(rating) ? clampRating(rating) : DEFAULT_RATING,
      games: g && Number.isFinite(games) && games >= 0 ? Math.floor(games) : 0,
      onboarded: o === '1',
    };
  }

  async completeOnboarding(startRating: number): Promise<void> {
    await this.progress.setKv(KV_RATING, String(clampRating(startRating)));
    await this.progress.setKv(KV_ONBOARDED, '1');
  }

  async settings(): Promise<Settings> {
    return sanitizeSettings(await this.progress.getJson<unknown>(KV_SETTINGS, null));
  }

  async saveSettings(s: Settings): Promise<void> {
    await this.progress.setJson(KV_SETTINGS, s);
  }

  // ------------------------------------------------------------ selection

  /**
   * Next puzzle for a session. `seen` holds ids already shown in this
   * session so they are not repeated. Returns null when nothing matches.
   */
  async nextPuzzle(config: SessionConfig, seen: string[]): Promise<PuzzleRecord | null> {
    const { rating } = await this.player();
    const settings = await this.settings();
    const recent = await this.progress.recentPuzzleIds(50);
    const exclude = [...new Set([...seen, ...recent])];

    switch (config.mode) {
      case 'single':
        return seen.includes(config.puzzleId) ? null : this.puzzles.getById(config.puzzleId);
      case 'adaptive':
        return this.puzzles.findOne({
          targetRating: jitterTarget(adaptiveTarget(rating, settings.difficulty), this.random()),
          window: 50,
          excludeIds: exclude,
          preferUnseen: true,
        });
      case 'theme':
        return this.puzzles.findOne({
          targetRating: jitterTarget(adaptiveTarget(rating, settings.difficulty), this.random()),
          window: 75,
          tags: [config.theme],
          excludeIds: exclude,
          preferUnseen: true,
        });
      case 'custom': {
        if (seen.length >= config.length) return null;
        const mid = (config.minRating + config.maxRating) / 2;
        return this.puzzles.findOne({
          targetRating: Math.round(mid + (this.random() - 0.5) * (config.maxRating - config.minRating)),
          window: Math.max(25, (config.maxRating - config.minRating) / 4),
          minRating: config.minRating,
          maxRating: config.maxRating,
          tags: config.themes,
          excludeIds: exclude,
          preferUnseen: true,
        });
      }
      case 'review': {
        const queue = await this.reviewQueue();
        return this.firstAvailable(queue.map((q) => q.puzzleId).filter((id) => !seen.includes(id)));
      }
      case 'bookmarks': {
        const marks = await this.progress.bookmarks();
        return this.firstAvailable(marks.map((b) => b.puzzleId).filter((id) => !seen.includes(id)));
      }
      case 'workout': {
        const w = await this.progress.getWorkout(config.day);
        if (!w) return null;
        return this.firstAvailable(w.puzzleIds.filter((id) => !w.completedIds.includes(id) && !seen.includes(id)));
      }
    }
  }

  /**
   * First id that still exists in the puzzle database. Progress can refer to
   * puzzles that a dataset update (or an import from another dataset) no
   * longer contains; those are skipped rather than ending the session.
   */
  private async firstAvailable(ids: string[]): Promise<PuzzleRecord | null> {
    for (const id of ids) {
      const p = await this.puzzles.getById(id);
      if (p) return p;
    }
    return null;
  }

  async rushPuzzle(index: number, seen: string[]): Promise<PuzzleRecord | null> {
    const { rating } = await this.player();
    return this.puzzles.findOne({
      targetRating: rushPuzzleRating(index, rating),
      window: 40,
      excludeIds: seen,
      preferUnseen: true,
    });
  }

  // ------------------------------------------------------------ results

  /** Persist an attempt and update rating and review schedule atomically. */
  async recordAttempt(
    puzzle: PuzzleRecord,
    mode: ModeKey,
    state: SessionState,
    startedAt: number,
    workoutDay?: string,
    /** Time spent outside the puzzle (in analysis), not counted as solving time. */
    pausedMs = 0,
  ): Promise<AttemptResult> {
    const now = this.now();
    const o = sessionOutcome(state);
    // A puzzle only counts towards the rating the first time it is seen.
    const firstTime = (await this.progress.attemptCountFor(puzzle.id)) === 0;
    const rated = isRatedMode(mode) && firstTime;

    return this.progress.transaction(async () => {
      const player = await this.player();
      const ratingAfter = rated ? updateRating(player.rating, player.games, puzzle.rating, o) : player.rating;
      const attemptId = await this.progress.insertAttempt({
        puzzleId: puzzle.id,
        mode,
        startedAt,
        durationMs: Math.max(0, now - startedAt - pausedMs),
        outcome: o,
        hints: state.hintsUsed,
        revealed: state.revealed,
        rated,
        puzzleRating: puzzle.rating,
        ratingBefore: rated ? player.rating : null,
        ratingAfter: rated ? ratingAfter : null,
        localDay: localDay(startedAt),
        categories: categoriesForTags(puzzle.themes),
        wrongMoves: state.wrongMoves,
      });
      if (rated) {
        await this.progress.setKv(KV_RATING, String(ratingAfter));
        await this.progress.setKv(KV_GAMES, String(player.games + 1));
      }
      if (mode !== 'rush') {
        const existing = await this.progress.getReview(puzzle.id);
        const next = onAttempt(existing, puzzle.id, o, now);
        if (next && next !== existing) await this.progress.saveReview(next);
      }
      if (mode === 'workout' && workoutDay) await this.markWorkoutDoneInTx(workoutDay, puzzle.id, now);
      return { attemptId, outcome: o, rated, ratingBefore: player.rating, ratingAfter };
    });
  }

  /**
   * Fills in how a missed puzzle ended. The miss itself (outcome, rating,
   * review schedule) was settled by recordAttempt and does not change.
   */
  async completeAttempt(attemptId: number, state: SessionState, startedAt: number, pausedMs = 0): Promise<void> {
    await this.progress.completeAttempt(attemptId, {
      durationMs: Math.max(0, this.now() - startedAt - pausedMs),
      hints: state.hintsUsed,
      revealed: state.revealed,
      wrongMoves: state.wrongMoves,
    });
  }

  // ------------------------------------------------------------ analysis

  async weakThemes(minAttempts = 3): Promise<WeakTheme[]> {
    const stats = await this.progress.themeStats();
    return stats
      .filter((s) => STAT_TAGS.includes(s.theme) && s.attempts >= minAttempts)
      .map((s) => ({ ...s, weakness: weakness(s.solved, s.attempts) }))
      .sort((a, b) => b.weakness - a.weakness);
  }

  /** Due review items, highest priority first. */
  async reviewQueue(): Promise<ReviewItem[]> {
    const now = this.now();
    const due = await this.progress.dueReviews(now);
    if (due.length === 0) return [];
    const stats = await this.progress.themeStats();
    const weak = new Map(stats.map((s) => [s.theme, weakness(s.solved, s.attempts)]));
    const themes = await this.progress.puzzleThemes(due.map((d) => d.puzzleId));
    const score = (item: ReviewItem) => {
      const cats = categoriesForTags(themes.get(item.puzzleId) ?? []);
      const w = Math.max(0, ...cats.map((c) => weak.get(c) ?? 0));
      return reviewPriority(item, now, w);
    };
    return due
      .map((d) => ({ d, s: score(d) }))
      .sort((a, b) => b.s - a.s)
      .map((x) => x.d);
  }

  async streaks() {
    return computeStreaks(await this.progress.activeDays(), localDay(this.now()));
  }

  // ------------------------------------------------------------ daily workout

  /** Marks a workout puzzle as done without an attempt (an untouched skip). */
  async skipWorkoutPuzzle(day: string, puzzleId: string): Promise<void> {
    const now = this.now();
    await this.progress.transaction(() => this.markWorkoutDoneInTx(day, puzzleId, now));
  }

  private async markWorkoutDoneInTx(day: string, puzzleId: string, now: number): Promise<void> {
    const w = await this.progress.getWorkout(day);
    if (w && w.puzzleIds.includes(puzzleId) && !w.completedIds.includes(puzzleId)) {
      await this.progress.saveWorkout({ ...w, completedIds: [...w.completedIds, puzzleId] }, now);
    }
  }

  today(): string {
    return localDay(this.now());
  }

  async todayWorkout(): Promise<WorkoutRow | null> {
    return this.progress.getWorkout(this.today());
  }

  /** Create (or recreate) today's workout for the given time budget. */
  async buildWorkout(minutes: WorkoutMinutes): Promise<WorkoutRow> {
    const day = this.today();
    const totals = await this.progress.totals();
    const size = workoutSize(minutes, totals.avgSolveMs);
    const reviewQueue = await this.reviewQueue();
    const weak = (await this.weakThemes()).filter((w) => w.weakness > 0.35).slice(0, 3);
    const plan = planWorkout(size, reviewQueue.length, weak.length > 0);
    const { rating } = await this.player();
    const settings = await this.settings();
    const target = adaptiveTarget(rating, settings.difficulty);

    const ids: string[] = reviewQueue.slice(0, plan.review).map((r) => r.puzzleId);
    const recent = await this.progress.recentPuzzleIds(50);
    const exclude = () => [...ids, ...recent];
    for (let i = 0; i < plan.weakTheme; i++) {
      const theme = weak[i % weak.length]!.theme;
      // Weak themes are practised slightly below the player's level.
      const p = await this.puzzles.findOne({
        targetRating: jitterTarget(target - 100, this.random()),
        window: 75,
        tags: [theme],
        excludeIds: exclude(),
        preferUnseen: true,
      });
      if (p) ids.push(p.id);
    }
    while (ids.length < size) {
      const p = await this.puzzles.findOne({
        targetRating: jitterTarget(target, this.random()),
        window: 50,
        excludeIds: exclude(),
        preferUnseen: true,
      });
      if (!p) break;
      ids.push(p.id);
    }
    // Interleave so reviews are not all at the start.
    const shuffled = ids
      .map((id) => ({ id, k: this.random() }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.id);
    const w: WorkoutRow = { day, minutes, puzzleIds: shuffled, completedIds: [] };
    await this.progress.saveWorkout(w, this.now());
    return w;
  }

  // ------------------------------------------------------------ export / import

  async exportProgress(appVersion: string, appName: string): Promise<ProgressExport> {
    const tables = await this.progress.dumpTables();
    const meta = await this.puzzles.meta().catch(() => ({}) as Record<string, string>);
    return buildExport(
      tables,
      { name: appName, version: appVersion, schemaVersion: SCHEMA_VERSION },
      meta['dataset_version'] ?? null,
      new Date(this.now()),
    );
  }

  /** Validates then replaces all progress. Returns the number of attempts imported. */
  async importProgress(text: string): Promise<number> {
    const data = parseExport(text, SCHEMA_VERSION);
    await this.progress.replaceAll(data.tables, !data.tables['games']);
    return data.tables['attempts']?.length ?? 0;
  }

  /** Erase all progress but keep settings. */
  async resetProgress(): Promise<void> {
    const settings = await this.settings();
    await this.progress.resetAll();
    await this.saveSettings(settings);
  }
}
