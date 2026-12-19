import { playLine, type LineMove } from '../analysis/position';
import { opposite } from '../analysis/score';
import type { Color } from '../puzzle';
import { pressClock, spend, startClock, type ClockTimes, type TimeControl } from './clock';
import type { Outcome } from './gameRating';
import { automaticEnd, canWinOnTime, claimableDraw, type AutomaticEnd, type ClaimableDraw } from './rules';
import type { BotConfig } from './strength';

/**
 * A game as immutable data with pure transitions. No engine, clock timers,
 * database or React here; GameController drives it.
 */

export type GameMode = 'rated' | 'friendly' | 'assisted';
export type GameResult = 'white' | 'black' | 'draw';
export type EndReason = AutomaticEnd | ClaimableDraw | 'resignation' | 'timeout' | 'timeoutDraw' | 'agreement';

export interface PlayedMove extends LineMove {
  spentMs: number;
  /** Both clocks after the move, or null without a time limit. */
  clock: ClockTimes | null;
}

export interface GameSetup {
  mode: GameMode;
  playerColor: Color;
  strength: number;
  bot: BotConfig;
  timeControl: TimeControl;
}

export interface Game extends GameSetup {
  id: number;
  /** The mode the game was started in. */
  originalMode: GameMode;
  /** Counts for the gameplay rating. Can only ever change from true to false. */
  rated: boolean;
  initialFen: string;
  moves: PlayedMove[];
  clock: ClockTimes | null;
  takebacks: number;
  startedAt: number;
  /** Time the game was on screen and running, not counting pauses. */
  activeMs: number;
  finishedAt: number | null;
  result: GameResult | null;
  reason: EndReason | null;
  /** Half-move count at the player's last draw offer. */
  drawOfferPly: number | null;
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function newGame(id: number, setup: GameSetup, startedAt: number, initialFen = START_FEN): Game {
  return {
    ...setup,
    id,
    originalMode: setup.mode,
    rated: setup.mode === 'rated',
    initialFen,
    moves: [],
    clock: startClock(setup.timeControl),
    takebacks: 0,
    startedAt,
    activeMs: 0,
    finishedAt: null,
    result: null,
    reason: null,
    drawOfferPly: null,
  };
}

export const currentFen = (g: Game): string => g.moves[g.moves.length - 1]?.fen ?? g.initialFen;
export const turnOf = (g: Game): Color => currentFen(g).split(' ')[1] as Color;
export const isOver = (g: Game): boolean => g.result !== null;
export const isPlayerTurn = (g: Game): boolean => !isOver(g) && turnOf(g) === g.playerColor;
export const gameFens = (g: Game): string[] => [g.initialFen, ...g.moves.map((m) => m.fen)];

/** What the engine needs to know: the position after the last capture or pawn move, and the moves since. */
export function searchPosition(g: Game): { fen: string; moves: string[] } {
  let i = g.moves.length;
  while (i > 0 && !/^[a-h]|x/.test(g.moves[i - 1]!.san)) i--;
  return { fen: g.moves[i - 1]?.fen ?? g.initialFen, moves: g.moves.slice(i).map((m) => m.uci) };
}

/** The clock runs from the first move on, so nobody loses time before the game has begun. */
export const clockRuns = (g: Game): boolean => g.clock !== null && !isOver(g) && g.moves.length > 0;

export function finish(g: Game, result: GameResult, reason: EndReason, at: number): Game {
  return isOver(g) ? g : { ...g, result, reason, finishedAt: at };
}

/**
 * Plays a move for the side to move. Null if it is illegal or the game is over.
 * `bankedMs` is thinking time before a pause, which the clock already shows.
 */
export function playGameMove(g: Game, uci: string, spentMs: number, at: number, bankedMs = 0): Game | null {
  if (isOver(g)) return null;
  const move = playLine(currentFen(g), [uci])[0];
  if (!move) return null;
  const side = turnOf(g);
  const clock =
    g.clock && g.timeControl ? (clockRuns(g) ? pressClock(g.clock, side, spentMs, g.timeControl) : g.clock) : null;
  const next: Game = { ...g, clock, moves: [...g.moves, { ...move, spentMs: spentMs + bankedMs, clock }] };
  const end = automaticEnd(gameFens(next));
  if (!end) return next;
  return finish(next, end === 'checkmate' ? (side === 'w' ? 'white' : 'black') : 'draw', end, at);
}

export function resign(g: Game, side: Color, at: number): Game {
  return finish(g, side === 'w' ? 'black' : 'white', 'resignation', at);
}

/** The side to move ran out of time. A draw if the other side could never mate. */
export function flag(g: Game, at: number): Game {
  if (isOver(g) || !g.clock) return g;
  const side = turnOf(g);
  const out = { ...g, clock: spend(g.clock, side, Infinity) };
  return canWinOnTime(currentFen(g), opposite(side))
    ? finish(out, side === 'w' ? 'black' : 'white', 'timeout', at)
    : finish(out, 'draw', 'timeoutDraw', at);
}

export function claimDraw(g: Game, at: number): Game {
  const claim = claimableDraw(gameFens(g));
  return claim ? finish(g, 'draw', claim, at) : g;
}

/** Moves a takeback would undo: the computer's reply and the player's move, or only the latter. */
export function takebackPlies(g: Game): number {
  if (isOver(g)) return 0;
  const n = isPlayerTurn(g) ? 2 : 1;
  return g.moves.length >= n ? n : 0;
}

/**
 * Takes back the player's last move. Position, castling and en passant rights,
 * repetitions and move counters all follow from the shorter move list; clocks
 * return to what they showed before the move. A rated game must be made
 * unrated first (see makeUnrated).
 */
export function takeback(g: Game): Game {
  const n = takebackPlies(g);
  if (n === 0 || g.rated) return g;
  const moves = g.moves.slice(0, -n);
  const clock = g.clock && (moves[moves.length - 1]?.clock ?? startClock(g.timeControl));
  return { ...g, moves, clock, takebacks: g.takebacks + 1 };
}

/** One-way: there is no function that makes a game rated again. */
export function makeUnrated(g: Game, mode: Exclude<GameMode, 'rated'>): Game {
  return isOver(g) ? g : { ...g, rated: false, mode };
}

export function outcomeFor(result: GameResult, color: Color): Outcome {
  if (result === 'draw') return 'draw';
  return (result === 'white') === (color === 'w') ? 'win' : 'loss';
}

/** Full moves played, as people count them. */
export const moveCount = (plies: number): number => Math.ceil(plies / 2);

// ------------------------------------------------------------ draw offers

export const DRAW_MIN_PLIES = 40;
export const DRAW_RETRY_PLIES = 10;

export type DrawOfferState = 'ok' | 'tooEarly' | 'tooSoon' | 'notYourTurn';

export function drawOfferState(g: Game): DrawOfferState {
  if (!isPlayerTurn(g)) return 'notYourTurn';
  if (g.moves.length < DRAW_MIN_PLIES) return 'tooEarly';
  if (g.drawOfferPly !== null && g.moves.length - g.drawOfferPly < DRAW_RETRY_PLIES) return 'tooSoon';
  return 'ok';
}

/**
 * The computer accepts exactly when it is not better: its own evaluation, from
 * a fixed-depth full-strength search, is at most 0.20 pawns.
 */
export const DRAW_ACCEPT_CP = 20;

export const REASON_TEXT: Record<EndReason, string> = {
  checkmate: 'by checkmate',
  resignation: 'by resignation',
  timeout: 'on time',
  timeoutDraw: 'time ran out, but there was not enough material to win',
  stalemate: 'by stalemate',
  insufficient: 'not enough material to mate',
  threefold: 'by threefold repetition',
  fivefold: 'by fivefold repetition',
  fifty: 'by the fifty-move rule',
  seventyfive: 'by the seventy-five-move rule',
  agreement: 'by agreement',
};

export const MODE_LABEL: Record<GameMode, string> = { rated: 'Rated', friendly: 'Friendly', assisted: 'Assisted' };
