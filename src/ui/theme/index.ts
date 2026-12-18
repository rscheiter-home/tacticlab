import { Platform, type TextStyle } from 'react-native';

import type { BoardThemeKey } from '../../domain/settings';

export interface Palette {
  bg: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  chart: string;
}

export const LIGHT: Palette = {
  bg: '#F7F6F3',
  surface: '#FFFFFF',
  surfaceAlt: '#EFEDE8',
  text: '#1C1B19',
  textMuted: '#67635C',
  border: '#E3E0D9',
  accent: '#2F6F4E',
  accentText: '#FFFFFF',
  accentSoft: '#E1EEE6',
  success: '#2E8A55',
  successSoft: '#E0F2E7',
  danger: '#B9443A',
  dangerSoft: '#F8E3E0',
  warning: '#B57A12',
  chart: '#2F6F4E',
};

export const DARK: Palette = {
  bg: '#141413',
  surface: '#1E1E1C',
  surfaceAlt: '#272724',
  text: '#F2F1EE',
  textMuted: '#A29E96',
  border: '#33322E',
  accent: '#5FB386',
  accentText: '#0E1A13',
  accentSoft: '#1F3328',
  success: '#5FB386',
  successSoft: '#1D3326',
  danger: '#E27368',
  dangerSoft: '#3A2220',
  warning: '#E0A743',
  chart: '#5FB386',
};

export interface BoardTheme {
  key: BoardThemeKey;
  label: string;
  light: string;
  dark: string;
  /** Overlay for selected square and last move (rgba). */
  highlight: string;
  lastMove: string;
  dot: string;
}

export const BOARD_THEMES: Record<BoardThemeKey, BoardTheme> = {
  walnut: {
    key: 'walnut',
    label: 'Walnut',
    light: '#EFD9B4',
    dark: '#B58863',
    highlight: 'rgba(20, 85, 30, 0.5)',
    lastMove: 'rgba(155, 199, 0, 0.41)',
    dot: 'rgba(20, 85, 30, 0.45)',
  },
  meadow: {
    key: 'meadow',
    label: 'Meadow',
    light: '#EEEED2',
    dark: '#769656',
    highlight: 'rgba(255, 255, 51, 0.5)',
    lastMove: 'rgba(255, 255, 51, 0.38)',
    dot: 'rgba(0, 0, 0, 0.18)',
  },
  ocean: {
    key: 'ocean',
    label: 'Ocean',
    light: '#DEE3E6',
    dark: '#8CA2AD',
    highlight: 'rgba(30, 100, 160, 0.45)',
    lastMove: 'rgba(80, 170, 230, 0.4)',
    dot: 'rgba(20, 60, 100, 0.35)',
  },
  slate: {
    key: 'slate',
    label: 'Slate',
    light: '#E4E2DD',
    dark: '#8F8A82',
    highlight: 'rgba(47, 111, 78, 0.5)',
    lastMove: 'rgba(214, 170, 60, 0.42)',
    dot: 'rgba(0, 0, 0, 0.22)',
  },
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;

const tabular: TextStyle = Platform.OS === 'ios' ? { fontVariant: ['tabular-nums'] } : {};

export const type = {
  display: { fontSize: 34, fontWeight: '700', letterSpacing: -0.6 } as TextStyle,
  title: { fontSize: 24, fontWeight: '700', letterSpacing: -0.3 } as TextStyle,
  heading: { fontSize: 18, fontWeight: '600', letterSpacing: -0.2 } as TextStyle,
  body: { fontSize: 16, fontWeight: '400' } as TextStyle,
  bodyStrong: { fontSize: 16, fontWeight: '600' } as TextStyle,
  caption: { fontSize: 13, fontWeight: '500' } as TextStyle,
  overline: { fontSize: 12, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase' } as TextStyle,
  number: { fontSize: 28, fontWeight: '700', letterSpacing: -0.5, ...tabular } as TextStyle,
  tabular,
};
