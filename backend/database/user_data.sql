CREATE TABLE IF NOT EXISTS user_preferences (
  user_id INTEGER PRIMARY KEY,
  stream_quality TEXT NOT NULL DEFAULT '320' CHECK(stream_quality IN ('auto', '96', '160', '320')),
  download_quality INTEGER NOT NULL DEFAULT 4 CHECK(download_quality BETWEEN 1 AND 4),
  autoplay INTEGER NOT NULL DEFAULT 1 CHECK(autoplay IN (0, 1)),
  show_canvas INTEGER NOT NULL DEFAULT 1 CHECK(show_canvas IN (0, 1)),
  ambient_colors INTEGER NOT NULL DEFAULT 1 CHECK(ambient_colors IN (0, 1)),
  show_equalizer INTEGER NOT NULL DEFAULT 1 CHECK(show_equalizer IN (0, 1)),
  shuffle INTEGER NOT NULL DEFAULT 0 CHECK(shuffle IN (0, 1)),
  repeat_mode TEXT NOT NULL DEFAULT 'off' CHECK(repeat_mode IN ('off', 'all', 'one')),
  volume INTEGER NOT NULL DEFAULT 85 CHECK(volume BETWEEN 0 AND 100),
  right_panel_open INTEGER NOT NULL DEFAULT 1 CHECK(right_panel_open IN (0, 1)),
  audio_lab_json TEXT DEFAULT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS recent_searches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  query TEXT NOT NULL,
  query_norm TEXT NOT NULL,
  searched_at INTEGER NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(user_id, query_norm)
);

CREATE INDEX IF NOT EXISTS idx_recent_searches_user
ON recent_searches(user_id, searched_at DESC);

CREATE TABLE IF NOT EXISTS user_activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  item_type TEXT NOT NULL CHECK(item_type IN ('song', 'album', 'artist', 'playlist', 'liked')),
  title TEXT DEFAULT '',
  image TEXT DEFAULT '',
  play_count INTEGER NOT NULL DEFAULT 1,
  last_played_at INTEGER NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(user_id, item_type, item_id)
);

CREATE INDEX IF NOT EXISTS idx_user_activity_user
ON user_activity(user_id, last_played_at DESC);
