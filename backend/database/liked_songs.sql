CREATE TABLE IF NOT EXISTS liked_songs (

    id INTEGER PRIMARY KEY AUTOINCREMENT,

    user_id INTEGER NOT NULL,

    song_id TEXT NOT NULL,

    name TEXT NOT NULL,

    artists TEXT NOT NULL,

    image TEXT NOT NULL,

    liked_at INTEGER NOT NULL,

    FOREIGN KEY(user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    UNIQUE(user_id, song_id)

);

CREATE INDEX IF NOT EXISTS idx_liked_songs_user
ON liked_songs(user_id, liked_at DESC);