-- Campaign Forge D1 schema (Cloudflare D1 / SQLite).
-- Apply with: wrangler d1 execute campaign-forge-db --file=schema.sql
-- (add --remote for the production database)

CREATE TABLE IF NOT EXISTS characters (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dice_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dice_history_created ON dice_history (created_at DESC);
