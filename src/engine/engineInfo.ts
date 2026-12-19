/** Identity of the vendored engine (vendor/stockfish/SOURCE.md). Part of every cache key. */
export const ENGINE_ID = 'sf19.0.2-lite-single-ee4f115b';
export const ENGINE_SOURCE_URL = 'https://github.com/nmrugg/stockfish.js/tree/v19.0.2';

/** Tunable search settings. Single-threaded: the build has no thread support. */
export const ANALYSIS = {
  hashMb: 32,
  multiPv: 3,
  /** First look at a position. */
  initialMs: 800,
  /** "Analyze deeper". */
  deepMs: 5_000,
  /** Both candidate moves together, so they reach the same depth. */
  compareMs: 1_200,
  compareDeepMs: 8_000,
  /** Wait this long after a move before searching, so fast navigation does not start searches. */
  debounceMs: 120,
  /** Below this depth an evaluation is labelled as preliminary. */
  trustedDepth: 14,
  cacheRows: 2_000,
  /** Full-game review: every position once, then the suspicious moves in detail. */
  gameScanMs: 300,
  gameCompareMs: 1_000,
} as const;
