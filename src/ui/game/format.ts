import { timeLabel } from '../../domain/game/clock';
import { MODE_LABEL, moveCount } from '../../domain/game/game';
import type { Outcome } from '../../domain/game/gameRating';
import { outcomeOf, type GameListItem } from '../../domain/game/gameStats';
import type { GamePrefs } from '../../services/games';
import type { Palette } from '../theme';

export const OUTCOME_LABEL: Record<Outcome, string> = { win: 'Win', draw: 'Draw', loss: 'Loss' };

export const outcomeColors = (c: Palette, o: Outcome | null): { fg: string; bg: string } =>
  o === 'win'
    ? { fg: c.success, bg: c.successSoft }
    : o === 'loss'
      ? { fg: c.danger, bg: c.dangerSoft }
      : { fg: c.textMuted, bg: c.surfaceAlt };

export function gameTitle(g: GameListItem): string {
  if (g.source === 'import') return `${g.white ?? 'White'} vs ${g.black ?? 'Black'}`;
  return `Computer ${g.strength}`;
}

export function gameDate(ms: number): string {
  const d = new Date(ms);
  const thisYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(thisYear ? {} : { year: 'numeric' }),
  });
}

export function gameSubtitle(g: GameListItem): string {
  const moves = moveCount(g.plies);
  return [
    g.source === 'import' ? 'Imported' : g.rated ? 'Rated' : `${MODE_LABEL[g.mode]}, unrated`,
    g.playerColor ? (g.playerColor === 'w' ? 'White' : 'Black') : null,
    g.source === 'import' ? null : timeLabel(g.timeControl),
    `${moves} ${moves === 1 ? 'move' : 'moves'}`,
    gameDate(g.finishedAt ?? g.startedAt),
  ]
    .filter(Boolean)
    .join(' · ');
}

export const resultText = (g: GameListItem): string => {
  const o = outcomeOf(g);
  if (o) return OUTCOME_LABEL[o];
  return g.result === 'white' ? '1-0' : g.result === 'black' ? '0-1' : g.result === 'draw' ? '½-½' : '*';
};

export function prefsSummary(p: GamePrefs, recommended: number): string {
  const color = p.color === 'w' ? 'White' : p.color === 'b' ? 'Black' : 'Random color';
  return `${MODE_LABEL[p.mode]} · Computer ${p.strength ?? recommended} · ${timeLabel(p.timeControl)} · ${color}`;
}

export function formatDuration(ms: number | null): string {
  if (ms === null) return '–';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
}
