import type { WrongMove } from './puzzleSession';

/** Reads a stored or route-param list of wrong moves, ignoring anything malformed. */
export function parseWrongMoves(raw: string | null | undefined): WrongMove[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter(
      (m): m is WrongMove =>
        !!m && Number.isInteger(m.ply) && m.ply >= 0 && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(String(m.uci)),
    );
  } catch {
    return [];
  }
}

export function dedupeWrongMoves(moves: WrongMove[]): WrongMove[] {
  const seen = new Set<string>();
  return moves.filter((m) => {
    const k = `${m.ply}:${m.uci}`;
    return !seen.has(k) && seen.add(k);
  });
}
