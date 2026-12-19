import { Chess } from 'chess.js';

import { playLine, toLineMove, type LineMove } from '../analysis/position';
import type { TimeControl } from './clock';
import { START_FEN, type GameResult } from './game';

/** PGN import and export. chess.js does the parsing; this adds checks and headers. */

export const RESULT_CODE: Record<GameResult, string> = { white: '1-0', black: '0-1', draw: '1/2-1/2' };

export interface PgnGame {
  initialFen: string;
  moves: LineMove[];
  result: GameResult | null;
  headers: Record<string, string>;
}

export class PgnError extends Error {}

export const MAX_PGN_CHARS = 2_000_000;
export const MAX_PGN_GAMES = 100;
const MAX_PLIES = 600;

/** Splits a file into games: a header section after move text starts a new one. */
export function splitPgn(text: string): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  let inMoves = false;
  // A line inside a { comment } can look like a header.
  let comment = false;
  for (const line of text.replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
    if (!comment && /^\s*\[\w+\s+"/.test(line)) {
      if (inMoves) {
        out.push(cur.join('\n'));
        cur = [];
        inMoves = false;
      }
    } else if (line.trim()) inMoves = true;
    for (const ch of line) comment = comment ? ch !== '}' : ch === '{';
    cur.push(line);
  }
  if (cur.join('').trim()) out.push(cur.join('\n'));
  return out;
}

export function parsePgnGame(pgn: string): PgnGame {
  const variant = /^\s*\[Variant\s+"([^"]*)"/im.exec(pgn)?.[1];
  if (variant && !/^(standard|chess|normal|from position)$/i.test(variant.trim()))
    throw new PgnError(`The variant "${variant}" is not supported.`);
  const chess = new Chess();
  try {
    chess.loadPgn(pgn);
  } catch (e) {
    const why = (e as Error).message.split('\n')[0]!;
    // The grammar's own message ("Expected brace comment, end of input…") helps nobody.
    throw new PgnError(
      /^Expected /.test(why)
        ? 'This is not a valid game: part of the text could not be read as chess moves.'
        : `This is not a valid game: ${why}`,
    );
  }
  const verbose = chess.history({ verbose: true });
  if (verbose.length === 0) throw new PgnError('The game has no moves.');
  if (verbose.length > MAX_PLIES) throw new PgnError(`Games over ${MAX_PLIES / 2} moves are not supported.`);
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(chess.getHeaders())) {
    if (v && v !== '?' && !/^\?+\.\?+/.test(v)) headers[k] = String(v).slice(0, 200);
  }
  const moves = verbose.map(toLineMove);
  const last = new Chess(moves[moves.length - 1]!.fen);
  // The board decides where it can; otherwise the header does.
  const result: GameResult | null = last.isCheckmate()
    ? last.turn() === 'w'
      ? 'black'
      : 'white'
    : last.isStalemate()
      ? 'draw'
      : headers.Result === '1-0'
        ? 'white'
        : headers.Result === '0-1'
          ? 'black'
          : headers.Result === '1/2-1/2'
            ? 'draw'
            : null;
  return { initialFen: verbose[0]!.before, moves, result, headers };
}

export interface PgnImport {
  games: PgnGame[];
  errors: string[];
}

/** Undoes "smart punctuation": phones turn the quotes and hyphens of typed PGN into typographic ones. */
function plainPunctuation(text: string): string {
  return text
    .replace(/(\[\w+\s+)[\u201C\u201D\u201E]([^\]\r\n]*?)[\u201C\u201D]\s*\]/g, '$1"$2"]')
    .replace(/([O0-9])[\u2010-\u2014](?=[O0-9])/g, '$1-');
}

/** Reads every game in the text. Throws only when nothing can be read; otherwise bad games are listed. */
export function parsePgn(text: string): PgnImport {
  if (text.length > MAX_PGN_CHARS) throw new PgnError('This file is too large (over 2 MB).');
  const parts = splitPgn(plainPunctuation(text));
  if (parts.length === 0) throw new PgnError('There is no game in this text.');
  const games: PgnGame[] = [];
  const errors: string[] = [];
  for (const [i, p] of parts.slice(0, MAX_PGN_GAMES).entries()) {
    try {
      games.push(parsePgnGame(p));
    } catch (e) {
      errors.push(parts.length > 1 ? `Game ${i + 1}: ${(e as Error).message}` : (e as Error).message);
    }
  }
  if (games.length === 0) throw new PgnError(errors[0]!);
  if (parts.length > MAX_PGN_GAMES) errors.push(`Only the first ${MAX_PGN_GAMES} games were read.`);
  return { games, errors };
}

export interface PgnSource {
  initialFen: string;
  moves: string[];
  result: GameResult | null;
  date: number;
  white: string;
  black: string;
  timeControl: TimeControl;
  event: string;
  termination?: string;
  opening?: { eco: string; name: string } | null;
  /** Headers of an imported game, kept as they were. */
  extra?: Record<string, string>;
}

export function toPgn(g: PgnSource): string {
  const chess = new Chess(g.initialFen);
  const d = new Date(g.date);
  const two = (n: number) => String(n).padStart(2, '0');
  // PGN has no escapes that all readers agree on.
  const set = (k: string, v: string) => chess.setHeader(k, v.replace(/["\\\r\n]/g, "'"));
  const result = g.result ? RESULT_CODE[g.result] : '*';
  set('Event', g.event);
  set('Site', 'TacticLab');
  set('Date', `${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())}`);
  set('Round', '-');
  set('White', g.white);
  set('Black', g.black);
  set('Result', result);
  set('TimeControl', g.timeControl ? `${g.timeControl.initialMs / 1000}+${g.timeControl.incrementMs / 1000}` : '-');
  if (g.termination) set('Termination', g.termination);
  if (g.opening) {
    set('ECO', g.opening.eco);
    set('Opening', g.opening.name);
  }
  for (const [k, v] of Object.entries(g.extra ?? {})) if (/^\w+$/.test(k) && k !== 'FEN' && k !== 'SetUp') set(k, v);
  set('Result', result);
  if (g.initialFen !== START_FEN) {
    set('SetUp', '1');
    set('FEN', g.initialFen);
  }
  for (const m of playLine(g.initialFen, g.moves)) chess.move(m.san);
  const text = chess.pgn({ maxWidth: 80 });
  return /(1-0|0-1|1\/2-1\/2|\*)\s*$/.test(text) ? `${text}\n` : `${text} ${result}\n`;
}
