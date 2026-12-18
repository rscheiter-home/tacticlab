import type { SessionConfig } from '../domain/training';

/** Route params for /session, all strings (URL-safe). */
export type SessionParams = {
  mode?: string;
  theme?: string;
  min?: string;
  max?: string;
  themes?: string;
  length?: string;
  puzzleId?: string;
  day?: string;
};

export function parseConfig(p: SessionParams): SessionConfig {
  switch (p.mode) {
    case 'theme':
      return { mode: 'theme', theme: p.theme ?? 'fork' };
    case 'custom':
      return {
        mode: 'custom',
        minRating: Number(p.min ?? 800),
        maxRating: Number(p.max ?? 2000),
        themes: p.themes ? p.themes.split(',').filter(Boolean) : [],
        length: Number(p.length ?? 10),
      };
    case 'review':
      return { mode: 'review' };
    case 'bookmarks':
      return { mode: 'bookmarks' };
    case 'workout':
      return { mode: 'workout', day: p.day ?? '' };
    case 'single':
      return { mode: 'single', puzzleId: p.puzzleId ?? '' };
    default:
      return { mode: 'adaptive' };
  }
}
