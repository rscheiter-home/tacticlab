/** Below this shortest side a window gets the phone layout, also a narrow iPad window next to another app. */
const TABLET_MIN = 600;
const WIDE_MIN = 900;

/** Text, lists and buttons get no wider than this, so lines stay readable on a tablet. */
export const CONTENT_MAX = 700;

export type LayoutKind = 'phone' | 'tall' | 'wide';

/** `tall`: a tablet with the panels under the board. `wide`: the panels are to the right of the board. */
export function layoutKind(width: number, height: number): LayoutKind {
  if (Math.min(width, height) < TABLET_MIN) return 'phone';
  return width > height && width >= WIDE_MIN ? 'wide' : 'tall';
}

/** Squares must be whole points, or thin gaps show between them. */
const wholeSquares = (size: number) => Math.max(0, Math.floor(size / 8) * 8);

export interface BoardSpace {
  width: number;
  height: number;
  /** The board on a phone, before rounding. */
  phone: number;
  /** Height used by everything above and below the board, when the panels are beside it. */
  chrome: number;
  /** Largest share of the height a board with panels under it may take. */
  share: number;
}

export function boardSizeFor({ width, height, phone, chrome, share }: BoardSpace): number {
  const kind = layoutKind(width, height);
  if (kind === 'phone') return wholeSquares(phone);
  if (kind === 'wide') return wholeSquares(Math.min(width * 0.6 - 64, height - chrome));
  return wholeSquares(Math.min(width - 64, height * share));
}

/** Side padding that keeps a full-width bar's buttons within CONTENT_MAX. */
export const gutter = (width: number, min: number) => Math.max(min, (width - CONTENT_MAX) / 2);
