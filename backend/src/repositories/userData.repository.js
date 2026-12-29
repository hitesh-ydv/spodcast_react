const MAX_RECENT_SEARCHES = 12;
const MAX_ACTIVITY_ITEMS = 40;

export const DEFAULT_PREFERENCES = {
  streamQuality: "320",
  downloadQuality: 4,
  autoplay: true,
  showCanvas: true,
  ambientColors: true,
  showEqualizer: true,
  shuffle: false,
  repeatMode: "off",
  volume: 85,
  rightPanelOpen: true,
};

const VALID_STREAM_QUALITIES = new Set(["auto", "96", "160", "320"]);
const VALID_REPEAT_MODES = new Set(["off", "all", "one"]);

function rowToPreferences(row) {
  if (!row) return { ...DEFAULT_PREFERENCES };
  return {
    streamQuality: VALID_STREAM_QUALITIES.has(row.stream_quality)
      ? row.stream_quality
      : DEFAULT_PREFERENCES.streamQuality,
    downloadQuality: Math.min(4, Math.max(1, Number(row.download_quality) || 4)),
    autoplay: Boolean(row.autoplay),
    showCanvas: Boolean(row.show_canvas),
    ambientColors: Boolean(row.ambient_colors),
    showEqualizer: Boolean(row.show_equalizer),
    shuffle: Boolean(row.shuffle),
    repeatMode: VALID_REPEAT_MODES.has(row.repeat_mode)
      ? row.repeat_mode
      : DEFAULT_PREFERENCES.repeatMode,
    volume: Math.min(100, Math.max(0, Number(row.volume ?? 85))),
    rightPanelOpen: row.right_panel_open === undefined ? true : Boolean(row.right_panel_open),
  };
}

export async function getUserPreferences(db, userId) {
  const row = await db
    .prepare(`
      SELECT
        stream_quality,
        download_quality,
        autoplay,
        show_canvas,
        ambient_colors,
        show_equalizer,
        shuffle,
        repeat_mode,
        volume,
        right_panel_open
      FROM user_preferences
      WHERE user_id = ?
    `)
    .bind(userId)
    .first();

  return rowToPreferences(row);
}

export async function upsertUserPreferences(db, userId, patch = {}) {
  const current = await getUserPreferences(db, userId);

  const next = {
    streamQuality:
      patch.streamQuality !== undefined && VALID_STREAM_QUALITIES.has(String(patch.streamQuality))
        ? String(patch.streamQuality)
        : current.streamQuality,
    downloadQuality:
      patch.downloadQuality !== undefined && Number.isFinite(Number(patch.downloadQuality))
        ? Math.min(4, Math.max(1, Math.round(Number(patch.downloadQuality))))
        : current.downloadQuality,
    autoplay: typeof patch.autoplay === "boolean" ? patch.autoplay : current.autoplay,
    showCanvas: typeof patch.showCanvas === "boolean" ? patch.showCanvas : current.showCanvas,
    ambientColors:
      typeof patch.ambientColors === "boolean" ? patch.ambientColors : current.ambientColors,
    showEqualizer:
      typeof patch.showEqualizer === "boolean" ? patch.showEqualizer : current.showEqualizer,
    shuffle: typeof patch.shuffle === "boolean" ? patch.shuffle : current.shuffle,
    repeatMode:
      patch.repeatMode !== undefined && VALID_REPEAT_MODES.has(String(patch.repeatMode))
        ? String(patch.repeatMode)
        : current.repeatMode,
    volume:
      patch.volume !== undefined && Number.isFinite(Number(patch.volume))
        ? Math.min(100, Math.max(0, Math.round(Number(patch.volume))))
        : current.volume,
    rightPanelOpen:
      typeof patch.rightPanelOpen === "boolean" ? patch.rightPanelOpen : current.rightPanelOpen,
  };

  const now = Date.now();
  await db
    .prepare(`
      INSERT INTO user_preferences (
        user_id,
        stream_quality,
        download_quality,
        autoplay,
        show_canvas,
        ambient_colors,
        show_equalizer,
        shuffle,
        repeat_mode,
        volume,
        right_panel_open,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id)
      DO UPDATE SET
        stream_quality = excluded.stream_quality,
        download_quality = excluded.download_quality,
        autoplay = excluded.autoplay,
        show_canvas = excluded.show_canvas,
        ambient_colors = excluded.ambient_colors,
        show_equalizer = excluded.show_equalizer,
        shuffle = excluded.shuffle,
        repeat_mode = excluded.repeat_mode,
        volume = excluded.volume,
        right_panel_open = excluded.right_panel_open,
        updated_at = excluded.updated_at
    `)
    .bind(
      userId,
      next.streamQuality,
      next.downloadQuality,
      next.autoplay ? 1 : 0,
      next.showCanvas ? 1 : 0,
      next.ambientColors ? 1 : 0,
      next.showEqualizer ? 1 : 0,
      next.shuffle ? 1 : 0,
      next.repeatMode,
      next.volume,
      next.rightPanelOpen ? 1 : 0,
      now
    )
    .run();

  return next;
}

export async function getRecentSearches(db, userId, limit = MAX_RECENT_SEARCHES) {
  const safeLimit = Math.max(1, Math.min(MAX_RECENT_SEARCHES, Number(limit) || MAX_RECENT_SEARCHES));
  const { results } = await db
    .prepare(`
      SELECT query, searched_at
      FROM recent_searches
      WHERE user_id = ?
      ORDER BY searched_at DESC
      LIMIT ?
    `)
    .bind(userId, safeLimit)
    .all();

  return (results || []).map((r) => r.query);
}

export async function saveRecentSearch(db, userId, query) {
  const clean = String(query || "").trim().slice(0, 120);
  const norm = clean.toLowerCase();
  if (clean.length < 2) return null;

  const now = Date.now();
  const upsertStmt = db
    .prepare(`
      INSERT INTO recent_searches (user_id, query, query_norm, searched_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, query_norm)
      DO UPDATE SET
        query = excluded.query,
        searched_at = excluded.searched_at
    `)
    .bind(userId, clean, norm, now);

  const pruneStmt = db
    .prepare(`
      DELETE FROM recent_searches
      WHERE id IN (
        SELECT id
        FROM recent_searches
        WHERE user_id = ?
        ORDER BY searched_at DESC
        LIMIT -1 OFFSET ?
      )
    `)
    .bind(userId, MAX_RECENT_SEARCHES);

  if (typeof db.batch === "function") {
    await db.batch([upsertStmt, pruneStmt]);
  } else {
    await upsertStmt.run();
    await pruneStmt.run();
  }

  return clean;
}

export async function removeRecentSearch(db, userId, query) {
  const norm = String(query || "").trim().toLowerCase();
  if (!norm) return;
  await db
    .prepare(`DELETE FROM recent_searches WHERE user_id = ? AND query_norm = ?`)
    .bind(userId, norm)
    .run();
}

export async function clearRecentSearches(db, userId) {
  await db
    .prepare(`DELETE FROM recent_searches WHERE user_id = ?`)
    .bind(userId)
    .run();
}

export async function getUserActivity(db, userId, limit = MAX_ACTIVITY_ITEMS) {
  const safeLimit = Math.max(1, Math.min(MAX_ACTIVITY_ITEMS, Number(limit) || MAX_ACTIVITY_ITEMS));
  const { results } = await db
    .prepare(`
      SELECT item_id, item_type, title, image, play_count, last_played_at
      FROM user_activity
      WHERE user_id = ?
      ORDER BY last_played_at DESC
      LIMIT ?
    `)
    .bind(userId, safeLimit)
    .all();

  return (results || []).map((r) => ({
    id: r.item_id,
    type: r.item_type,
    title: r.title || "",
    image: r.image || "",
    playCount: Number(r.play_count) || 1,
    lastPlayed: Number(r.last_played_at) || 0,
  }));
}

export async function recordUserActivity(
  db,
  userId,
  { itemId, itemType, title = "", image = "" }
) {
  const now = Date.now();
  const upsertStmt = db
    .prepare(`
      INSERT INTO user_activity (
        user_id, item_id, item_type, title, image, play_count, last_played_at
      )
      VALUES (?, ?, ?, ?, ?, 1, ?)
      ON CONFLICT(user_id, item_type, item_id)
      DO UPDATE SET
        title = CASE WHEN excluded.title != '' THEN excluded.title ELSE user_activity.title END,
        image = CASE WHEN excluded.image != '' THEN excluded.image ELSE user_activity.image END,
        play_count = user_activity.play_count + 1,
        last_played_at = excluded.last_played_at
    `)
    .bind(userId, itemId, itemType, title, image, now);

  const pruneStmt = db
    .prepare(`
      DELETE FROM user_activity
      WHERE id IN (
        SELECT id
        FROM user_activity
        WHERE user_id = ?
        ORDER BY last_played_at DESC
        LIMIT -1 OFFSET ?
      )
    `)
    .bind(userId, MAX_ACTIVITY_ITEMS);

  if (typeof db.batch === "function") {
    await db.batch([upsertStmt, pruneStmt]);
  } else {
    await upsertStmt.run();
    await pruneStmt.run();
  }
}
