CREATE TABLE IF NOT EXISTS recent_played (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    user_id INTEGER NOT NULL,

    item_type TEXT NOT NULL CHECK(item_type IN ('song','album','artist','playlist')),

    item_id TEXT NOT NULL,

    title TEXT NOT NULL,

    artists TEXT DEFAULT '',

    image TEXT,

    played_at INTEGER NOT NULL,

    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,

    UNIQUE(user_id, item_type, item_id)
);

CREATE INDEX IF NOT EXISTS idx_recent_user
ON recent_played(user_id, played_at DESC);