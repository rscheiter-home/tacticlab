import type { PuzzleRecord } from '../domain/puzzle';
import type { SessionState } from '../domain/puzzleSession';
import type { ModeKey } from '../domain/training';
import type { AttemptResult, Trainer } from './trainer';

type Store = Pick<Trainer, 'recordAttempt' | 'completeAttempt'>;

/**
 * Stores one try at one puzzle, exactly once.
 *
 * A miss is stored as soon as the wrong move is played. It used to wait for
 * the end of the puzzle, so closing the puzzle, or iOS ending the app in the
 * background, erased it and the same puzzle could be solved for full credit.
 */
export class AttemptRecorder {
  private stored: Promise<AttemptResult> | null = null;
  private missed: SessionState | null = null;
  private finished = false;

  constructor(
    private readonly store: Store,
    private readonly puzzle: PuzzleRecord,
    private readonly mode: ModeKey,
    private readonly startedAt: number,
    private readonly workoutDay?: string,
  ) {}

  /** First wrong move: rating, review schedule and workout slot are settled now. */
  async miss(state: SessionState, pausedMs: number): Promise<void> {
    if (this.stored || this.finished) return;
    this.missed = state;
    const write = this.write(state, pausedMs);
    this.stored = write;
    try {
      await write;
    } catch {
      // Not stored: finish() writes the whole attempt instead.
      this.stored = null;
    }
  }

  /** End of the puzzle. Returns null when it was already finished (a retry). */
  async finish(state: SessionState, pausedMs: number): Promise<AttemptResult | null> {
    if (this.finished) return null;
    this.finished = true;
    const s = this.withMiss(state);
    const early = await this.stored?.catch(() => null);
    if (!early) return this.write(s, pausedMs);
    await this.store.completeAttempt(early.attemptId, s, this.startedAt, pausedMs);
    return early;
  }

  /** While a wrong move is still being shown, the caller's state does not contain it yet. */
  private withMiss(state: SessionState): SessionState {
    const m = this.missed;
    if (!m) return state;
    const wrongMoves = state.wrongMoves.length >= m.wrongMoves.length ? state.wrongMoves : m.wrongMoves;
    return { ...state, failed: true, wrongMoves };
  }

  private write(state: SessionState, pausedMs: number): Promise<AttemptResult> {
    return this.store.recordAttempt(this.puzzle, this.mode, state, this.startedAt, this.workoutDay, pausedMs);
  }
}
