/**
 * Training categories. Each category maps to one or more Lichess theme tags.
 * The list shown in the app is filtered to categories that actually have
 * puzzles in the bundled database (see PuzzleRepo.themeCounts).
 */

export type ThemeGroup = 'motif' | 'mate' | 'phase' | 'goal' | 'length';

export interface ThemeCategory {
  key: string;
  label: string;
  description: string;
  group: ThemeGroup;
  tags: string[];
}

export const THEME_CATEGORIES: ThemeCategory[] = [
  // Tactical motifs
  {
    key: 'fork',
    label: 'Forks',
    group: 'motif',
    tags: ['fork'],
    description: 'One piece attacks two or more targets at once.',
  },
  {
    key: 'pin',
    label: 'Pins',
    group: 'motif',
    tags: ['pin'],
    description: 'A piece cannot move without exposing something more valuable.',
  },
  {
    key: 'skewer',
    label: 'Skewers',
    group: 'motif',
    tags: ['skewer'],
    description: 'Attack a valuable piece. When it moves away, win the piece behind it.',
  },
  {
    key: 'discoveredAttack',
    label: 'Discovered attacks',
    group: 'motif',
    tags: ['discoveredAttack'],
    description: 'Move one piece to open an attack by the piece behind it.',
  },
  {
    key: 'doubleCheck',
    label: 'Double checks',
    group: 'motif',
    tags: ['doubleCheck'],
    description: 'Check with two pieces at once; only the king can move.',
  },
  {
    key: 'sacrifice',
    label: 'Sacrifices',
    group: 'motif',
    tags: ['sacrifice'],
    description: 'Give up material for a decisive gain.',
  },
  {
    key: 'defensiveMove',
    label: 'Defensive moves',
    group: 'motif',
    tags: ['defensiveMove'],
    description: 'Find the precise move that avoids losing material or your advantage.',
  },
  {
    key: 'deflection',
    label: 'Deflection',
    group: 'motif',
    tags: ['deflection'],
    description: 'Lure a defender away from a key square.',
  },
  {
    key: 'attraction',
    label: 'Attraction',
    group: 'motif',
    tags: ['attraction'],
    description: 'Force a piece onto a square where it can be exploited.',
  },
  {
    key: 'hangingPiece',
    label: 'Hanging pieces',
    group: 'motif',
    tags: ['hangingPiece'],
    description: 'Spot and win an undefended piece.',
  },
  {
    key: 'trappedPiece',
    label: 'Trapped pieces',
    group: 'motif',
    tags: ['trappedPiece'],
    description: 'Win a piece that has no escape.',
  },
  {
    key: 'intermezzo',
    label: 'Intermezzo',
    group: 'motif',
    tags: ['intermezzo'],
    description: 'Play a surprising threat before the expected move.',
  },
  {
    key: 'quietMove',
    label: 'Quiet moves',
    group: 'motif',
    tags: ['quietMove'],
    description: 'A strong move that is not a check or capture.',
  },
  {
    key: 'clearance',
    label: 'Clearance',
    group: 'motif',
    tags: ['clearance'],
    description: 'Clear a square or line for another piece.',
  },
  {
    key: 'interference',
    label: 'Interference',
    group: 'motif',
    tags: ['interference'],
    description: 'Block the line between two enemy pieces.',
  },
  {
    key: 'xRayAttack',
    label: 'X-ray attacks',
    group: 'motif',
    tags: ['xRayAttack'],
    description: 'Attack or defend through an enemy piece.',
  },
  {
    key: 'capturingDefender',
    label: 'Remove the defender',
    group: 'motif',
    tags: ['capturingDefender'],
    description: 'Capture the piece that guards a key target.',
  },
  {
    key: 'zugzwang',
    label: 'Zugzwang',
    group: 'motif',
    tags: ['zugzwang'],
    description: 'Every move the opponent has makes things worse.',
  },
  {
    key: 'promotion',
    label: 'Promotion',
    group: 'motif',
    tags: ['promotion', 'underPromotion'],
    description: 'Push a pawn through to promote.',
  },
  {
    key: 'advancedPawn',
    label: 'Advanced pawns',
    group: 'motif',
    tags: ['advancedPawn'],
    description: 'A pawn deep in enemy territory decides the game.',
  },
  {
    key: 'kingsideAttack',
    label: 'Kingside attack',
    group: 'motif',
    tags: ['kingsideAttack'],
    description: 'Attack a king that castled on the kingside.',
  },
  {
    key: 'exposedKing',
    label: 'Exposed king',
    group: 'motif',
    tags: ['exposedKing'],
    description: 'Punish a king with few defenders.',
  },

  // Checkmates
  {
    key: 'mateIn1',
    label: 'Mate in one',
    group: 'mate',
    tags: ['mateIn1'],
    description: 'Deliver checkmate in a single move.',
  },
  {
    key: 'mateIn2',
    label: 'Mate in two',
    group: 'mate',
    tags: ['mateIn2'],
    description: 'Force checkmate in two moves.',
  },
  {
    key: 'mateIn3plus',
    label: 'Mate in three or more',
    group: 'mate',
    tags: ['mateIn3', 'mateIn4', 'mateIn5'],
    description: 'Longer forced mating sequences.',
  },
  {
    key: 'backRankMate',
    label: 'Back-rank mates',
    group: 'mate',
    tags: ['backRankMate'],
    description: 'Mate a king trapped behind its own pawns.',
  },
  {
    key: 'smotheredMate',
    label: 'Smothered mates',
    group: 'mate',
    tags: ['smotheredMate'],
    description: 'A knight mates a king hemmed in by its own pieces.',
  },
  {
    key: 'mate',
    label: 'All checkmates',
    group: 'mate',
    tags: ['mate'],
    description: 'Any puzzle that ends in checkmate.',
  },

  // Game phase
  {
    key: 'opening',
    label: 'Opening tactics',
    group: 'phase',
    tags: ['opening'],
    description: 'Tactics from the opening phase of the game.',
  },
  {
    key: 'middlegame',
    label: 'Middlegame tactics',
    group: 'phase',
    tags: ['middlegame'],
    description: 'Tactics in complex middlegame positions.',
  },
  {
    key: 'endgame',
    label: 'Endgame tactics',
    group: 'phase',
    tags: ['endgame'],
    description: 'Precise play with fewer pieces.',
  },
  {
    key: 'rookEndgame',
    label: 'Rook endgames',
    group: 'phase',
    tags: ['rookEndgame'],
    description: 'Tactics in rook endings.',
  },
  {
    key: 'pawnEndgame',
    label: 'Pawn endgames',
    group: 'phase',
    tags: ['pawnEndgame'],
    description: 'King and pawn races and breakthroughs.',
  },

  // Goal
  {
    key: 'crushing',
    label: 'Win decisively',
    group: 'goal',
    tags: ['crushing'],
    description: 'Find the move that gives you a winning position.',
  },
  {
    key: 'equality',
    label: 'Save the game',
    group: 'goal',
    tags: ['equality'],
    description: 'Get from a losing position to a draw or an equal one.',
  },

  // Length
  {
    key: 'oneMove',
    label: 'One move',
    group: 'length',
    tags: ['oneMove'],
    description: 'Find a single move.',
  },
  {
    key: 'long',
    label: 'Long puzzles',
    group: 'length',
    tags: ['long', 'veryLong'],
    description: 'Three or more moves to find.',
  },
];

export const GROUP_LABELS: Record<ThemeGroup, string> = {
  motif: 'Tactical motifs',
  mate: 'Checkmates',
  phase: 'Game phase',
  goal: 'Goal',
  length: 'Length',
};

const byKey = new Map(THEME_CATEGORIES.map((c) => [c.key, c]));
const tagToCategory = new Map<string, ThemeCategory>();
for (const c of THEME_CATEGORIES) for (const t of c.tags) if (!tagToCategory.has(t)) tagToCategory.set(t, c);

export function categoryByKey(key: string): ThemeCategory | undefined {
  return byKey.get(key);
}

/** Human label for a raw Lichess tag (camelCase fallback). */
export function tagLabel(tag: string): string {
  const exact = THEME_CATEGORIES.find((c) => c.tags.length === 1 && c.tags[0] === tag);
  if (exact) return exact.label;
  return tag.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
}

/** Tags that describe the tactic itself (used for weakness statistics). */
export const STAT_TAGS = THEME_CATEGORIES.filter((c) => c.group === 'motif' || c.group === 'mate')
  .filter((c) => c.key !== 'mate')
  .map((c) => c.key);

/** Map a puzzle's raw tags to the category keys it belongs to. */
export function categoriesForTags(tags: string[]): string[] {
  const out = new Set<string>();
  for (const c of THEME_CATEGORIES) if (c.tags.some((t) => tags.includes(t))) out.add(c.key);
  return [...out];
}

export { tagToCategory };
