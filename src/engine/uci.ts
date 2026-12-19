/**
 * UCI protocol parsing. Pure: no transport, no UI.
 * Scores here are exactly as the engine reports them, from the point of view
 * of the side to move. See src/domain/analysis/score.ts for normalisation.
 */

/** mate > 0: side to move mates in n moves; mate <= 0: side to move is mated in |n|. */
export type Score = { kind: 'cp'; value: number } | { kind: 'mate'; value: number };

export interface InfoLine {
  depth: number;
  seldepth?: number;
  multipv: number;
  score: Score;
  /** An aspiration-window bound rather than an exact score. */
  bound?: 'lower' | 'upper';
  nodes?: number;
  nps?: number;
  timeMs?: number;
  pv: string[];
}

export type UciMessage =
  | { type: 'id'; field: 'name' | 'author'; value: string }
  | { type: 'option'; name: string }
  | { type: 'uciok' }
  | { type: 'readyok' }
  | { type: 'info'; info: InfoLine }
  | { type: 'bestmove'; move: string | null; ponder: string | null }
  | { type: 'other'; text: string };

const MOVE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

function parseInfo(tokens: string[]): InfoLine | null {
  const out: Partial<InfoLine> = { multipv: 1, pv: [] };
  let i = 1;
  const int = () => {
    const n = Number(tokens[++i]);
    return Number.isInteger(n) ? n : undefined;
  };
  for (; i < tokens.length; i++) {
    switch (tokens[i]) {
      case 'string':
        return null; // free text to the end of the line
      case 'depth':
        out.depth = int();
        break;
      case 'seldepth':
        out.seldepth = int();
        break;
      case 'multipv':
        out.multipv = int() ?? 1;
        break;
      case 'nodes':
        out.nodes = int();
        break;
      case 'nps':
        out.nps = int();
        break;
      case 'time':
        out.timeMs = int();
        break;
      case 'score': {
        const kind = tokens[++i];
        const value = int();
        if ((kind !== 'cp' && kind !== 'mate') || value === undefined) return null;
        out.score = { kind, value };
        break;
      }
      case 'lowerbound':
        out.bound = 'lower';
        break;
      case 'upperbound':
        out.bound = 'upper';
        break;
      case 'pv':
        out.pv = tokens.slice(i + 1).filter((t) => MOVE.test(t));
        i = tokens.length;
        break;
    }
  }
  // Progress lines ("currmove ...") have no score and are not evaluations.
  if (out.depth === undefined || !out.score) return null;
  return out as InfoLine;
}

export function parseUciLine(line: string): UciMessage {
  const text = line.trim();
  const tokens = text.split(/\s+/);
  switch (tokens[0]) {
    case 'uciok':
      return { type: 'uciok' };
    case 'readyok':
      return { type: 'readyok' };
    case 'id':
      if (tokens[1] === 'name' || tokens[1] === 'author')
        return { type: 'id', field: tokens[1], value: tokens.slice(2).join(' ') };
      break;
    case 'option': {
      const m = /^option name (.+?) type /.exec(text);
      if (m) return { type: 'option', name: m[1]! };
      break;
    }
    case 'bestmove': {
      const valid = (t: string | undefined) => (t && MOVE.test(t) ? t : null);
      return {
        type: 'bestmove',
        move: valid(tokens[1]),
        ponder: tokens[2] === 'ponder' ? valid(tokens[3]) : null,
      };
    }
    case 'info': {
      const info = parseInfo(tokens);
      if (info) return { type: 'info', info };
      break;
    }
  }
  return { type: 'other', text };
}
