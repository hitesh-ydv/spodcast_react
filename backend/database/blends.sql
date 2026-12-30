CREATE TABLE IF NOT EXISTS blends (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  creator_id INTEGER NOT NULL,
  partner_id INTEGER,
  created_at INTEGER NOT NULL,
  joined_at INTEGER,
  FOREIGN KEY(creator_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(partner_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_blends_creator
ON blends(creator_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_blends_partner
ON blends(partner_id, joined_at DESC);
