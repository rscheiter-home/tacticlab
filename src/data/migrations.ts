import type { Sql } from './sql';

/**
 * Progress database migrations. The progress DB is the connection's main
 * database; the read-only puzzle DB is attached as "pz". Each migration runs
 * once, in a transaction, and bumps PRAGMA user_version.
 *
 * Never edit a shipped migration: append a new one.
 */
export const MIGRATIONS: string[] = [
  // 1: initial schema
  `
  CREATE TABLE kv (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    puzzle_id TEXT NOT NULL,
    mode TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL,
    outcome TEXT NOT NULL CHECK (outcome IN ('solved','solvedWithHelp','failed')),
    hints INTEGER NOT NULL DEFAULT 0,
    revealed INTEGER NOT NULL DEFAULT 0,
    rated INTEGER NOT NULL DEFAULT 0,
    puzzle_rating INTEGER NOT NULL,
    rating_before REAL,
    rating_after REAL,
    local_day TEXT NOT NULL
  );
  CREATE INDEX attempts_puzzle ON attempts(puzzle_id);
  CREATE INDEX attempts_day ON attempts(local_day);
  CREATE INDEX attempts_started ON attempts(started_at);

  CREATE TABLE attempt_themes (
    attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
    theme TEXT NOT NULL,
    PRIMARY KEY (attempt_id, theme)
  ) WITHOUT ROWID;
  CREATE INDEX attempt_themes_theme ON attempt_themes(theme);

  CREATE TABLE review_items (
    puzzle_id TEXT PRIMARY KEY,
    due_at INTEGER NOT NULL,
    interval_days REAL NOT NULL,
    ease REAL NOT NULL,
    reps INTEGER NOT NULL,
    lapses INTEGER NOT NULL,
    graduated INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX review_due ON review_items(graduated, due_at);

  CREATE TABLE bookmarks (
    puzzle_id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE personal_bests (
    mode TEXT PRIMARY KEY,
    score INTEGER NOT NULL,
    achieved_at INTEGER NOT NULL
  );

  CREATE TABLE rush_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at INTEGER NOT NULL,
    score INTEGER NOT NULL,
    strikes INTEGER NOT NULL
  );

  CREATE TABLE workouts (
    day TEXT PRIMARY KEY,
    minutes INTEGER NOT NULL,
    puzzle_ids TEXT NOT NULL,
    completed_ids TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL
  );
  `,
  // 2: analysis mode. wrong_moves is a JSON list of {ply, uci}; null for attempts made before this version.
  `
  ALTER TABLE attempts ADD COLUMN wrong_moves TEXT;

  CREATE TABLE analysis_cache (
    key TEXT PRIMARY KEY,
    entry TEXT NOT NULL,
    used_at INTEGER NOT NULL
  );
  CREATE INDEX idx_analysis_cache_used ON analysis_cache(used_at);
  `,
  // 3: games against the computer. Separate from puzzle training in every table.
  `
  CREATE TABLE games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL CHECK (source IN ('app','import')),
    status TEXT NOT NULL CHECK (status IN ('active','finished')),
    mode TEXT NOT NULL,
    original_mode TEXT NOT NULL,
    rated INTEGER NOT NULL,
    player_color TEXT,
    strength INTEGER,
    bot TEXT,
    initial_fen TEXT NOT NULL,
    current_fen TEXT NOT NULL,
    moves TEXT NOT NULL,
    plies INTEGER NOT NULL,
    time_initial_ms INTEGER,
    time_increment_ms INTEGER,
    clock_w INTEGER,
    clock_b INTEGER,
    takebacks INTEGER NOT NULL DEFAULT 0,
    draw_offer_ply INTEGER,
    started_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    finished_at INTEGER,
    active_ms INTEGER NOT NULL DEFAULT 0,
    result TEXT,
    reason TEXT,
    eco TEXT,
    opening TEXT,
    headers TEXT,
    analysis_state TEXT NOT NULL DEFAULT 'none',
    summary TEXT
  );
  CREATE INDEX games_finished ON games(status, finished_at);
  CREATE UNIQUE INDEX games_one_active_rated ON games(rated) WHERE status = 'active' AND rated = 1;

  -- One row per rated game. No foreign key: deleting a game must not change the rating history.
  CREATE TABLE game_ratings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id INTEGER NOT NULL UNIQUE,
    completed_at INTEGER NOT NULL,
    opponent_rating INTEGER NOT NULL,
    expected REAL NOT NULL,
    score REAL NOT NULL,
    k INTEGER NOT NULL,
    rating_before INTEGER NOT NULL,
    rating_after INTEGER NOT NULL,
    rating_change INTEGER NOT NULL,
    provisional INTEGER NOT NULL,
    player_color TEXT NOT NULL,
    time_initial_ms INTEGER,
    time_increment_ms INTEGER
  );

  -- Engine results for game review. Derived data: can be deleted and computed again.
  CREATE TABLE game_analysis (
    game_id INTEGER PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
    engine_id TEXT NOT NULL,
    data TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export async function migrate(db: Sql): Promise<number> {
  const row = await db.first<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current > SCHEMA_VERSION) {
    throw new Error(
      `Progress database is from a newer app version (schema ${current} > ${SCHEMA_VERSION}).`,
    );
  }
  for (let v = current; v < SCHEMA_VERSION; v++) {
    await db.transaction(async () => {
      await db.exec(MIGRATIONS[v]!);
      await db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
  return SCHEMA_VERSION;
}
