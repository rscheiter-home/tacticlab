import { Chess, type PieceSymbol } from 'chess.js';

import { allowsMate, type Candidate, type Comparison } from './compare';
import type { Color } from '../puzzle';
import { PIECE_NAME, PIECE_VALUE, type MaterialChange } from './material';
import { numberedLine } from './position';
import { colorName, cpFor, formatScore, matesFor, opposite, winChance, type WhiteScore } from './score';

/**
 * Plain-language explanations derived only from engine results and the rules
 * of chess. Every sentence quotes a concrete line; when no rule applies the
 * engine's continuation is shown without interpretation.
 */

export type ExplanationKind =
  | 'allowsMate'
  | 'stalemate'
  | 'missedMate'
  | 'slowerMate'
  | 'materialLoss'
  | 'advantageLost'
  | 'missedGain'
  | 'missedCapture'
  | 'comparable'
  | 'enginePrefers'
  | 'line';

export interface Explanation {
  kind: ExplanationKind;
  tone: 'bad' | 'good' | 'neutral';
  text: string;
  /** The continuation the sentence rests on, in numbered SAN. */
  evidence: string | null;
}

/**
 * Extension point. The built-in rules are synchronous and offline; an
 * optional tutor (for example an AI model, opt-in) could implement the same
 * interface and receive the same verified facts. None is included.
 */
export interface Explainer {
  explain(facts: Comparison): Explanation[] | Promise<Explanation[]>;
}

const article = (p: PieceSymbol) => `a ${PIECE_NAME[p]}`;

function list(pieces: PieceSymbol[], first: (p: PieceSymbol) => string): string {
  const counts = new Map<PieceSymbol, number>();
  for (const p of pieces) counts.set(p, (counts.get(p) ?? 0) + 1);
  const parts = [...counts].map(([p, n]) =>
    n === 1 ? first(p) : `${['two', 'three', 'four'][n - 2] ?? n} ${PIECE_NAME[p]}s`,
  );
  return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** Removes equal trades from both lists: a queen swap is neither a loss nor a gain. */
function netPieces(m: MaterialChange): { lost: PieceSymbol[]; won: PieceSymbol[] } {
  const won = [...m.won];
  const lost = m.lost.filter((p) => {
    const i = won.indexOf(p);
    if (i < 0) return true;
    won.splice(i, 1);
    return false;
  });
  return { lost, won };
}

/** Who a sentence is about: the player ("you lose a rook") or a side by name ("Black loses a rook"). */
export type Voice = 'you' | 'they';

/** "lose your queen for a knight", "lose a rook", "win a rook", or null when nothing conclusive changed. */
export function describeMaterial(m: MaterialChange, voice: Voice = 'you'): { gain: boolean; text: string } | null {
  if (!m.settled || m.net === 0) return null;
  const { lost, won } = netPieces(m);
  const value = (ps: PieceSymbol[]) => ps.reduce((s, p) => s + PIECE_VALUE[p], 0);
  const points = Math.abs(m.net);
  const gain = m.net > 0;
  const verb = (v: string) => (voice === 'you' ? v : `${v}s`);
  // Promotions change the balance without a capture, so state the total instead.
  if (value(won) - value(lost) !== m.net) {
    return {
      gain,
      // The change along the line, not who is ahead: the player may have started far behind.
      text: `${verb(gain ? 'gain' : 'lose')} material worth ${points} ${points === 1 ? 'pawn' : 'pawns'}`,
    };
  }
  if (gain)
    return { gain, text: `${verb('win')} ${list(won, article)}${lost.length ? ` for ${list(lost, article)}` : ''}` };
  return {
    gain,
    text: `${verb('lose')} ${list(lost, (p) => (p === 'q' ? (voice === 'you' ? 'your queen' : 'the queen') : article(p)))}${won.length ? ` for ${list(won, article)}` : ''}`,
  };
}

function evidence(fen: string, c: Candidate, plies: number): string {
  return numberedLine(
    fen,
    c.line.slice(0, Math.max(1, plies)).map((m) => m.san),
  );
}

/**
 * `context` changes the wording: in a puzzle the reference is the puzzle's
 * move, in a game the engine's recommendation.
 * `view` is the side whose scores are quoted. It must be the one used for the
 * board on the same screen, so one position never shows two signs.
 * `voice` is 'they' for a move the user did not play.
 */
export function explain(
  f: Comparison,
  { context = 'puzzle', voice = 'you', view }: { context?: 'puzzle' | 'game'; voice?: Voice; view: Color },
): Explanation[] {
  const game = context === 'game';
  const { fen, player, attempt: a, solution: s, best } = f;
  const out: Explanation[] = [];
  const add = (kind: ExplanationKind, tone: Explanation['tone'], text: string, ev: string | null) =>
    out.push({ kind, tone, text, evidence: ev });
  const them = colorName(opposite(player));
  const you = voice === 'you' ? 'you' : colorName(player);
  const You = voice === 'you' ? 'You' : you;
  const value = (x: WhiteScore) => formatScore(x, view);
  const forYou = game ? '' : view === player ? ' for you' : `, ${colorName(view)}'s view`;
  const solMate = matesFor(s.score, player);
  const solGain = describeMaterial(s.material, voice);

  if (a) {
    const A = a.move.san;
    const S = s.move.san;
    const against = allowsMate(a, player);
    const attMate = matesFor(a.score, player);
    const afterAttempt = new Chess(a.move.fen);

    if (f.verdict === 'comparable') {
      add(
        'comparable',
        'good',
        game
          ? `${A} is about as strong as ${S} in this analysis.`
          : `${A} is about as strong as the puzzle's move ${S} in this analysis. Lichess accepts one move here, so the puzzle result does not change.`,
        evidence(fen, a, 6),
      );
    } else if (f.verdict === 'slower' && solMate !== null) {
      add(
        attMate !== null ? 'slowerMate' : 'missedMate',
        'neutral',
        attMate !== null
          ? `${A} also forces mate, in ${attMate} moves. ${S} does it in ${solMate}.`
          : `${A} still leaves ${you} winning, but ${S} forces mate in ${solMate}.`,
        evidence(fen, s, 2 * solMate - 1),
      );
    } else {
      if (against !== null) {
        add(
          'allowsMate',
          'bad',
          against === 0 ? `${A} ends in checkmate against ${you}.` : `${A} allows ${them} to force mate in ${against}.`,
          evidence(fen, a, 2 * against + 1),
        );
      }
      if (afterAttempt.isStalemate()) {
        add('stalemate', 'bad', `${A} is stalemate: ${them} has no legal move, so the game is a draw.`, null);
      }
      if (solMate !== null) {
        add(
          'missedMate',
          'bad',
          solMate === 1
            ? `${You} missed checkmate: ${S}.`
            : `${You} missed a forced mate in ${solMate}, starting with ${S}.`,
          evidence(fen, s, 2 * solMate - 1),
        );
      }
      const loss = describeMaterial(a.material, voice);
      if (loss && !loss.gain && against === null && a.reply) {
        add(
          'materialLoss',
          'bad',
          // Only an immediate loss is the direct result of the reply; later ones belong to the line.
          a.material.plies <= 2
            ? `After ${A}, ${them}'s best reply is ${a.reply.san}, and ${you} ${loss.text}.`
            : `After ${A}, ${them}'s best reply is ${a.reply.san}. In the engine's line ${you} ${loss.text}.`,
          evidence(fen, a, a.material.plies),
        );
      }
      const before = cpFor(f.before, player);
      const after = cpFor(a.score, player);
      if (
        against === null &&
        after !== null &&
        after < 100 &&
        (solMate !== null || (before !== null && before >= 200))
      ) {
        add(
          'advantageLost',
          'bad',
          after <= -200
            ? `${A} turns a winning position into a losing one (${value(a.score)}${forYou}).`
            : `${A} gives up a winning advantage: from ${value(f.before)} to ${value(a.score)}${forYou}.`,
          out.some((e) => e.kind === 'materialLoss') ? null : evidence(fen, a, 6),
        );
      }
    }
    if (solMate === null && solGain?.gain && s.material.net > a.material.net && f.verdict !== 'comparable') {
      add('missedGain', 'neutral', `With ${S} ${you} ${solGain.text}.`, evidence(fen, s, s.material.plies));
    } else if (
      f.verdict !== 'comparable' &&
      solMate === null &&
      s.captured &&
      PIECE_VALUE[s.captured] > (a.captured ? PIECE_VALUE[a.captured] : 0)
    ) {
      add(
        'missedCapture',
        'neutral',
        a.captured
          ? `${S} takes ${article(s.captured)}, while ${A} takes only ${article(a.captured)}.`
          : `${S} takes ${article(s.captured)}, which ${A} leaves on the board.`,
        evidence(fen, s, 6),
      );
    }
    if (out.length === 0) {
      add(
        'line',
        'neutral',
        a.reply
          ? `The engine prefers ${S}. After ${A}, ${them}'s best reply is ${a.reply.san}.`
          : `The engine prefers ${S}.`,
        evidence(fen, a, 6),
      );
    }
  } else {
    const S = s.move.san;
    if (solMate !== null) {
      add(
        'line',
        'good',
        solMate === 1 ? `${S} is checkmate.` : `${S} forces mate in ${solMate}.`,
        evidence(fen, s, 2 * solMate - 1),
      );
    } else if (solGain?.gain) {
      add('line', 'good', `With ${S} ${you} ${solGain.text}.`, evidence(fen, s, s.material.plies));
    } else {
      add('line', 'neutral', `The engine's main line after ${S}:`, evidence(fen, s, 6));
    }
  }

  if (best && winChance(best.score, player) - winChance(s.score, player) > 5) {
    add(
      'enginePrefers',
      'neutral',
      `The engine rates ${best.move.san} higher than ${game ? s.move.san : "the puzzle's move"} (${value(best.score)}${forYou}).`,
      evidence(fen, best, 6),
    );
  }
  return out;
}

export const ruleExplainer: Explainer = { explain: (f) => explain(f, { view: f.player }) };
