import { parseUciLine, type InfoLine } from './uci';

/**
 * Engine abstraction: a job queue over one UCI engine. Independent of React,
 * of the transport (WebView in the app, a child process in tests) and of
 * puzzles.
 *
 * Synchronisation rule: exactly one job owns the engine at a time, and the
 * next job does not start until the current one has received `bestmove`
 * followed by a `readyok` barrier. Output can therefore never be attributed
 * to the wrong position, whatever the timing of cancellations.
 */

export interface EngineTransport {
  /** Starts (or restarts) the engine process. Resolves when it accepts commands. */
  start(handlers: { onLine: (line: string) => void; onError: (message: string) => void }): Promise<void>;
  send(commands: string[]): void;
  dispose(): void;
}

export interface SearchRequest {
  /** Root position. `moves` (UCI) are played from here, giving the engine the game history. */
  fen: string;
  moves?: string[];
  multiPv?: number;
  /** Restrict the search to these root moves. */
  searchMoves?: string[];
  movetimeMs?: number;
  depth?: number;
  /**
   * Set for the computer opponent's moves: `elo` limits the engine's strength
   * (null: full strength). Strength belongs to the job, so an analysis search
   * always runs unrestricted and can never change how strong the opponent plays.
   */
  play?: { elo: number | null };
}

export interface SearchResult {
  /** Best completed lines by MultiPV rank. Empty when the position has no legal moves. */
  lines: InfoLine[];
  bestMove: string | null;
  depth: number;
  elapsedMs: number;
}

export interface SearchHandle {
  /** Rejects with EngineCancelled or EngineError. */
  result: Promise<SearchResult>;
  cancel(): void;
}

export class EngineCancelled extends Error {
  constructor() {
    super('Analysis cancelled');
  }
}
export class EngineError extends Error {}

export interface EngineOptions {
  hashMb: number;
  startTimeoutMs: number;
  /** How long past its budget a search may run before the engine counts as hung. */
  graceMs: number;
  now: () => number;
}

const DEFAULTS: EngineOptions = { hashMb: 32, startTimeoutMs: 20_000, graceMs: 5_000, now: () => Date.now() };

interface Job {
  req: SearchRequest;
  onUpdate?: (r: SearchResult) => void;
  resolve: (r: SearchResult) => void;
  reject: (e: Error) => void;
  urgent: boolean;
  settled: boolean;
  startedAt: number;
  lines: Map<number, InfoLine>;
  /** The lines of the last iteration in which every rank reached the same depth. */
  even: Map<number, InfoLine> | null;
  stopSent: boolean;
  /** Stopped to let an urgent search run; goes back in the queue instead of finishing. */
  preempted: boolean;
}

export type EngineStatus = 'idle' | 'starting' | 'ready' | 'failed' | 'disposed';

export class EngineService {
  status: EngineStatus = 'idle';
  /** As reported by the engine, for example "Stockfish 19 Lite WASM". */
  version: string | null = null;
  startupMs: number | null = null;

  private readonly opts: EngineOptions;
  private queue: Job[] = [];
  private current: Job | null = null;
  private starting: Promise<void> | null = null;
  private waiting: { type: 'uciok' | 'readyok'; resolve: () => void; reject: (e: Error) => void } | null = null;
  private watchdog: ReturnType<typeof setTimeout> | null = null;
  /** Bumped on every (re)start; events from an older engine process are ignored. */
  private generation = 0;
  private multiPv = 1;
  /** Strength limit the engine currently has; null when unrestricted. */
  private elo: number | null = null;
  /** The hash table holds results from analysis searches. */
  private analysisHash = false;
  private suspended = false;

  constructor(
    private readonly transport: EngineTransport,
    opts: Partial<EngineOptions> = {},
  ) {
    this.opts = { ...DEFAULTS, ...opts };
  }

  /** Starts the engine and completes the UCI handshake. Safe to call repeatedly. */
  init(): Promise<void> {
    if (this.status === 'disposed') return Promise.reject(new EngineError('The engine was shut down.'));
    if (this.status === 'ready') return Promise.resolve();
    if (!this.starting) {
      const p: Promise<void> = this.boot().finally(() => {
        // A restart may already have replaced this start with its own.
        if (this.starting === p) this.starting = null;
      });
      this.starting = p;
    }
    return this.starting;
  }

  private async boot(): Promise<void> {
    const gen = ++this.generation;
    const t0 = this.opts.now();
    this.status = 'starting';
    this.multiPv = 1;
    this.elo = null;
    this.analysisHash = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new EngineError('The engine did not start in time.')),
          this.opts.startTimeoutMs,
        );
      });
      const handshake = async () => {
        await this.transport.start({
          onLine: (l) => gen === this.generation && this.onLine(l),
          onError: (m) => gen === this.generation && this.fail(new EngineError(m)),
        });
        if (gen !== this.generation) throw new EngineCancelled();
        await this.exchange(['uci'], 'uciok');
        await this.exchange([`setoption name Hash value ${this.opts.hashMb}`, 'ucinewgame', 'isready'], 'readyok');
      };
      await Promise.race([handshake(), timeout]);
      if (gen !== this.generation) throw new EngineCancelled();
      this.status = 'ready';
      this.startupMs = this.opts.now() - t0;
      this.pump();
    } catch (e) {
      if (gen === this.generation) this.fail(e as Error);
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Queues a search. An urgent search (the position on the board) goes ahead
   * of background ones. If a background search is running, it is stopped and
   * requeued; the engine's hash table keeps most of its work.
   */
  search(req: SearchRequest, opts: { onUpdate?: (r: SearchResult) => void; urgent?: boolean } = {}): SearchHandle {
    let job!: Job;
    const result = new Promise<SearchResult>((resolve, reject) => {
      job = {
        req,
        onUpdate: opts.onUpdate,
        resolve,
        reject,
        urgent: !!opts.urgent,
        settled: false,
        startedAt: 0,
        lines: new Map(),
        even: null,
        stopSent: false,
        preempted: false,
      };
    });
    if (this.status === 'disposed') {
      this.settle(job, new EngineError('The engine was shut down.'));
    } else {
      const firstNormal = this.queue.findIndex((j) => !j.urgent);
      if (job.urgent && firstNormal >= 0) this.queue.splice(firstNormal, 0, job);
      else this.queue.push(job);
      if (this.status === 'ready') {
        if (job.urgent && this.current && !this.current.urgent && !this.current.settled && !this.suspended) {
          this.current.preempted = true;
          this.stopCurrent();
        }
        this.pump();
      } else this.init().catch(() => undefined); // a failure rejects the queued jobs
    }
    return { result, cancel: () => this.cancel(job) };
  }

  private cancel(job: Job): void {
    if (job.settled) return;
    this.settle(job, new EngineCancelled());
    this.queue = this.queue.filter((j) => j !== job);
    // A running search still owns the engine until its bestmove arrives.
    if (job === this.current) this.stopCurrent();
  }

  /** Stops all work, for example when the app goes to the background. Pending searches are cancelled. */
  suspend(): void {
    this.suspended = true;
    for (const j of [...this.queue]) this.cancel(j);
    if (this.current) this.cancel(this.current);
  }

  resume(): void {
    this.suspended = false;
    this.pump();
  }

  /** Replaces the engine process. Pending searches are rejected. */
  async restart(): Promise<void> {
    if (this.status === 'disposed') throw new EngineError('The engine was shut down.');
    this.fail(new EngineCancelled());
    this.starting = null;
    await this.init();
  }

  dispose(): void {
    if (this.status === 'disposed') return;
    this.fail(new EngineCancelled());
    this.status = 'disposed';
    this.transport.dispose();
  }

  /** Rejects everything outstanding and forgets the current engine process. */
  private fail(e: Error): void {
    this.generation++;
    this.status = 'failed';
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = null;
    const jobs = this.current ? [this.current, ...this.queue] : this.queue;
    this.current = null;
    this.queue = [];
    this.waiting?.reject(e);
    this.waiting = null;
    for (const j of jobs) this.settle(j, e);
  }

  private settle(job: Job, outcome: SearchResult | Error): void {
    if (job.settled) return;
    job.settled = true;
    if (outcome instanceof Error) job.reject(outcome);
    else job.resolve(outcome);
  }

  private exchange(commands: string[], until: 'uciok' | 'readyok'): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.waiting = { type: until, resolve, reject };
      this.transport.send(commands);
    });
  }

  private pump(): void {
    if (this.status !== 'ready' || this.suspended || this.current || this.waiting) return;
    const job = this.queue.shift();
    if (!job) return;
    this.current = job;
    const { fen, moves = [], multiPv = 1, searchMoves, movetimeMs, depth, play } = job.req;
    const commands: string[] = [];
    if (multiPv !== this.multiPv) {
      commands.push(`setoption name MultiPV value ${multiPv}`);
      this.multiPv = multiPv;
    }
    const elo = play?.elo ?? null;
    if (elo !== this.elo) {
      if (elo !== null) commands.push(`setoption name UCI_Elo value ${elo}`);
      commands.push(`setoption name UCI_LimitStrength value ${elo !== null}`);
      this.elo = elo;
    }
    // A limited opponent must not profit from what a full-strength analysis has already found.
    if (play && this.analysisHash) commands.push('setoption name Clear Hash');
    this.analysisHash = !play;
    commands.push(`position fen ${fen}${moves.length ? ` moves ${moves.join(' ')}` : ''}`);
    let go = 'go';
    if (depth) go += ` depth ${depth}`;
    if (movetimeMs || !depth) go += ` movetime ${movetimeMs ?? 800}`;
    // searchmoves must come last: some UCI parsers read moves to the end of the line.
    if (searchMoves?.length) go += ` searchmoves ${searchMoves.join(' ')}`;
    commands.push(go);
    job.startedAt = this.opts.now();
    this.transport.send(commands);
    // A depth-only search has no time budget, so it gets a generous one.
    this.armWatchdog((movetimeMs ?? (depth ? 60_000 : 800)) + this.opts.graceMs);
  }

  private stopCurrent(): void {
    if (!this.current || this.current.stopSent) return;
    this.current.stopSent = true;
    this.transport.send(['stop']);
    this.armWatchdog(this.opts.graceMs);
  }

  private armWatchdog(ms: number): void {
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => {
      this.fail(new EngineError('The engine stopped responding.'));
    }, ms);
  }

  private snapshot(job: Job, bestMove: string | null): SearchResult {
    const lines = [...(job.even ?? job.lines).values()].sort((a, b) => a.multipv - b.multipv);
    return {
      lines,
      bestMove: bestMove ?? lines[0]?.pv[0] ?? null,
      depth: lines.length ? Math.min(...lines.map((l) => l.depth)) : 0,
      elapsedMs: this.opts.now() - job.startedAt,
    };
  }

  private onLine(line: string): void {
    const m = parseUciLine(line);
    if (m.type === 'id' && m.field === 'name') this.version = m.value;
    if (this.waiting && m.type === this.waiting.type) {
      const w = this.waiting;
      this.waiting = null;
      w.resolve();
      return;
    }
    const job = this.current;
    if (!job) return;
    if (m.type === 'info') {
      if (job.settled || m.info.bound || (m.info.pv.length === 0 && m.info.depth > 0)) return;
      if (m.info.pv.length > 0) job.lines.set(m.info.multipv, m.info);
      // A search that runs out of time mid-iteration leaves the ranks at different depths. Scores are only
      // comparable at the same depth, so results come from the last iteration that every rank finished.
      if ([...job.lines.values()].every((l) => l.depth === m.info.depth)) job.even = new Map(job.lines);
      // Report once per completed iteration, when the last rank has arrived.
      if (m.info.multipv >= job.lines.size) job.onUpdate?.(this.snapshot(job, null));
    } else if (m.type === 'bestmove') {
      if (this.watchdog) clearTimeout(this.watchdog);
      this.watchdog = null;
      this.current = null;
      const result = this.snapshot(job, m.move);
      if (job.preempted && !job.settled) {
        job.preempted = false;
        job.stopSent = false;
        job.lines.clear();
        job.even = null;
        const at = this.queue.findIndex((j) => !j.urgent);
        this.queue.splice(at < 0 ? this.queue.length : at, 0, job);
      } else this.settle(job, result);
      this.exchange(['isready'], 'readyok').then(
        () => this.pump(),
        () => undefined,
      );
    }
  }
}
