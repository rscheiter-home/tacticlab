import type { InfoLine, Score } from '../../engine/uci';

/**
 * How strong the computer plays.
 *
 * - 1320 and above uses Stockfish's own strength limit (UCI_LimitStrength and
 *   UCI_Elo). 1320 is the lowest value the engine supports.
 * - Below 1320 the app approximates a weaker player: a very shallow full-strength
 *   search scores the candidate moves, and the bot picks one at random with a
 *   strong preference for better scores. It overlooks tactics the shallow search
 *   does not see and sometimes prefers a worse move, but obvious blunders stay
 *   unlikely. It never picks blindly from the legal moves.
 *
 * These numbers are labels for this app. They are not Lichess, Chess.com, USCF
 * or FIDE ratings.
 */

export const MIN_STRENGTH = 600;
export const MAX_STRENGTH = 3000;
export const STRENGTH_STEP = 25;
export const ENGINE_MIN_ELO = 1320;

export type BotConfig =
  | { kind: 'engine'; elo: number; movetimeMs: number }
  | {
      kind: 'approximate';
      depth: number;
      /** Candidate moves considered. */
      lines: number;
      /** Higher: less attention to the difference between moves. In centipawns. */
      temperature: number;
    };

export const clampStrength = (n: number): number =>
  Math.min(MAX_STRENGTH, Math.max(MIN_STRENGTH, Math.round(n / STRENGTH_STEP) * STRENGTH_STEP));

/** Closest supported strength to the player's rating. */
export const recommendedStrength = (rating: number): number => clampStrength(rating);

/**
 * Anchor points for the approximated range, interpolated in between. Set from
 * engine matches run with scripts/calibrate_bot.mjs, see docs/TESTING.md.
 */
export const WEAK_ANCHORS: readonly { strength: number; depth: number; temperature: number }[] = [
  { strength: 600, depth: 1, temperature: 150 },
  { strength: 800, depth: 1, temperature: 115 },
  { strength: 1000, depth: 1, temperature: 87 },
  { strength: 1200, depth: 1, temperature: 65 },
  { strength: 1320, depth: 1, temperature: 53 },
];

export function botConfig(strength: number): BotConfig {
  const s = clampStrength(strength);
  if (s >= ENGINE_MIN_ELO) return { kind: 'engine', elo: s, movetimeMs: s >= 2200 ? 1_000 : 500 };
  const i = Math.max(0, WEAK_ANCHORS.findIndex((a) => a.strength > s) - 1);
  const [a, b] = [WEAK_ANCHORS[i]!, WEAK_ANCHORS[i + 1]!];
  const t = (s - a.strength) / (b.strength - a.strength);
  return {
    kind: 'approximate',
    depth: a.depth,
    lines: 24,
    temperature: Math.round(a.temperature + (b.temperature - a.temperature) * t),
  };
}

const CAP = 1_000;
/** One number per move for choosing. Beyond ten pawns more is not more attractive, except mate. */
function appeal(s: Score): number {
  if (s.kind === 'mate') return s.value > 0 ? CAP + 200 : -CAP - 200;
  return Math.max(-CAP, Math.min(CAP, s.value));
}

/** Softmax choice among the searched moves. `random` is in [0, 1). */
export function pickWeakMove(lines: InfoLine[], temperature: number, random: number): string | null {
  const usable = lines.filter((l) => l.pv.length > 0);
  if (usable.length === 0) return null;
  const top = Math.max(...usable.map((l) => appeal(l.score)));
  const weights = usable.map((l) => Math.exp((appeal(l.score) - top) / Math.max(1, temperature)));
  let at = random * weights.reduce((a, b) => a + b, 0);
  for (const [i, w] of weights.entries()) {
    at -= w;
    if (at < 0) return usable[i]!.pv[0]!;
  }
  return usable[0]!.pv[0]!;
}

export const STRENGTH_PRESETS = [
  { label: 'Beginner', strength: 700 },
  { label: 'Casual', strength: 1000 },
  { label: 'Intermediate', strength: 1300 },
  { label: 'Club', strength: 1600 },
  { label: 'Advanced', strength: 1900 },
  { label: 'Expert', strength: 2200 },
  { label: 'Master', strength: 2500 },
  { label: 'Maximum', strength: 3000 },
] as const;

export type Matchup = 'muchEasier' | 'easier' | 'even' | 'harder' | 'muchHarder';

export function matchup(strength: number, rating: number): Matchup {
  const d = strength - rating;
  if (d < -300) return 'muchEasier';
  if (d < -100) return 'easier';
  if (d <= 100) return 'even';
  return d <= 300 ? 'harder' : 'muchHarder';
}

export const MATCHUP_LABEL: Record<Matchup, string> = {
  muchEasier: 'Much easier than you',
  easier: 'Easier than you',
  even: 'Evenly matched',
  harder: 'More challenging',
  muchHarder: 'Much stronger than you',
};
