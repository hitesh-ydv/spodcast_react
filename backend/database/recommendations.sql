CREATE TABLE IF NOT EXISTS user_artist_affinity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    artist_key TEXT NOT NULL,
    artist_id TEXT DEFAULT '',
    artist_name TEXT NOT NULL,
    play_count INTEGER NOT NULL DEFAULT 0,
    like_count INTEGER NOT NULL DEFAULT 0,
    skip_count INTEGER NOT NULL DEFAULT 0,
    score REAL NOT NULL DEFAULT 0,
    last_interacted_at INTEGER NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, artist_key)
);

CREATE INDEX IF NOT EXISTS idx_artist_affinity_user_score
ON user_artist_affinity(user_id, score DESC, last_interacted_at DESC);

CREATE TABLE IF NOT EXISTS recommendation_feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    item_type TEXT NOT NULL CHECK(item_type IN ('song','album','artist','playlist')),
    item_id TEXT NOT NULL,
    action TEXT NOT NULL CHECK(action IN ('dismissed','liked','skipped')),
    created_at INTEGER NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, item_type, item_id)
);

CREATE INDEX IF NOT EXISTS idx_rec_feedback_user
ON recommendation_feedback(user_id, action, created_at DESC);

CREATE TABLE IF NOT EXISTS recommendation_cache (
    user_id INTEGER PRIMARY KEY,
    payload_json TEXT NOT NULL,
    generated_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
