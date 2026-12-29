CREATE TABLE IF NOT EXISTS user_playlists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id TEXT UNIQUE NOT NULL,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY(user_id)
    REFERENCES users(id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_playlists_user
ON user_playlists(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS user_playlist_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  playlist_id INTEGER NOT NULL,
  song_id TEXT NOT NULL,
  name TEXT NOT NULL,
  artists TEXT NOT NULL DEFAULT '[]',
  album_name TEXT DEFAULT '',
  album_id TEXT DEFAULT '',
  image TEXT DEFAULT '',
  duration INTEGER DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  added_at INTEGER NOT NULL,
  FOREIGN KEY(playlist_id)
    REFERENCES user_playlists(id)
    ON DELETE CASCADE,
  UNIQUE(playlist_id, song_id)
);

CREATE INDEX IF NOT EXISTS idx_user_playlist_items_order
ON user_playlist_items(playlist_id, position ASC, added_at ASC);
