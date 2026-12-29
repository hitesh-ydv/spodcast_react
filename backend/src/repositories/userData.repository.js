const MAX_RECENT_SEARCHES = 12;
const MAX_ACTIVITY_ITEMS = 40;

export const DEFAULT_AUDIO_LAB = {
  eqEnabled: false,
  eqPreset: "flat",
  eqGains: [0, 0, 0, 0, 0],
  crossfadeSec: 0,
  introSkipSec: 6,
  bassSwapEnabled: true,
  silenceTrimEnabled: true,
  albumGaplessEnabled: true,
  soundCheckEnabled: true,
  visualizerEnabled: true,
  slowedReverbEnabled: false,
  slowedReverbPreset: "normal",
  playbackSpeed: 1.0,
  reverbWet: 0,
  reverbDecay: 3.2,
  reverbToneHz: 3600,
  preservePitch: false,
};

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
  audioLab: DEFAULT_AUDIO_LAB,
};

const VALID_STREAM_QUALITIES = new Set(["auto", "96", "160", "320"]);
const VALID_REPEAT_MODES = new Set(["off", "all", "one"]);
const VALID_EQ_PRESETS = new Set(["flat", "bass", "vocal", "lofi", "club", "custom"]);
const VALID_FX_PRESETS = new Set(["normal", "classic", "deep", "hall", "nightcore", "custom"]);

function sanitizeAudioLab(raw, fallback = DEFAULT_AUDIO_LAB) {
  if (!raw || typeof raw !== "object") return { ...fallback };
  const base = fallback || DEFAULT_AUDIO_LAB;
  const gains =
    Array.isArray(raw.eqGains) && raw.eqGains.length === 5
      ? raw.eqGains.map((g) => Math.max(-12, Math.min(12, Number(g) || 0)))
      : [...base.eqGains];

  const clampNum = (val, min, max, def, decimals = 0) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return def;
    const c = Math.max(min, Math.min(max, n));
    if (decimals <= 0) return Math.round(c);
    const mult = 10 ** decimals;
    return Math.round(c * mult) / mult;
  };

  return {
    eqEnabled: typeof raw.eqEnabled === "boolean" ? raw.eqEnabled : base.eqEnabled,
    eqPreset: VALID_EQ_PRESETS.has(raw.eqPreset) ? raw.eqPreset : base.eqPreset,
    eqGains: gains,
    crossfadeSec: clampNum(raw.crossfadeSec, 0, 12, base.crossfadeSec, 0),
    introSkipSec: clampNum(raw.introSkipSec, 0, 12, base.introSkipSec, 0),
    bassSwapEnabled: typeof raw.bassSwapEnabled === "boolean" ? raw.bassSwapEnabled : base.bassSwapEnabled,
    silenceTrimEnabled: typeof raw.silenceTrimEnabled === "boolean" ? raw.silenceTrimEnabled : base.silenceTrimEnabled,
    albumGaplessEnabled: typeof raw.albumGaplessEnabled === "boolean" ? raw.albumGaplessEnabled : base.albumGaplessEnabled,
    soundCheckEnabled: typeof raw.soundCheckEnabled === "boolean" ? raw.soundCheckEnabled : base.soundCheckEnabled,
    visualizerEnabled: typeof raw.visualizerEnabled === "boolean" ? raw.visualizerEnabled : base.visualizerEnabled,
    slowedReverbEnabled: typeof raw.slowedReverbEnabled === "boolean" ? raw.slowedReverbEnabled : base.slowedReverbEnabled,
    slowedReverbPreset: VALID_FX_PRESETS.has(raw.slowedReverbPreset) ? raw.slowedReverbPreset : base.slowedReverbPreset,
    playbackSpeed: clampNum(raw.playbackSpeed, 0.65, 1.35, base.playbackSpeed, 2),
    reverbWet: clampNum(raw.reverbWet, 0, 0.85, base.reverbWet, 2),
    reverbDecay: clampNum(raw.reverbDecay, 0.8, 6.0, base.reverbDecay, 1),
    reverbToneHz: clampNum(raw.reverbToneHz, 1200, 8000, base.reverbToneHz, 0),
    preservePitch: typeof raw.preservePitch === "boolean" ? raw.preservePitch : base.preservePitch,
  };
}

function parseAudioLabJson(raw) {
  if (!raw || typeof raw !== "string") return { ...DEFAULT_AUDIO_LAB };
  try {
    return sanitizeAudioLab(JSON.parse(raw), DEFAULT_AUDIO_LAB);
  } catch {
    return { ...DEFAULT_AUDIO_LAB };
  }
}

function rowToPreferences(row) {
  if (!row) return { ...DEFAULT_PREFERENCES, audioLab: { ...DEFAULT_AUDIO_LAB } };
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
    audioLab: parseAudioLabJson(row.audio_lab_json),
  };
}

export async function getUserPreferences(db, userId) {
  try {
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
          right_panel_open,
          audio_lab_json
        FROM user_preferences
        WHERE user_id = ?
      `)
      .bind(userId)
      .first();

    return rowToPreferences(row);
  } catch {
    // Graceful fallback if DB has not migrated audio_lab_json column yet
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
    audioLab:
      patch.audioLab && typeof patch.audioLab === "object"
        ? sanitizeAudioLab(patch.audioLab, current.audioLab || DEFAULT_AUDIO_LAB)
        : current.audioLab || { ...DEFAULT_AUDIO_LAB },
  };

  const now = Date.now();
  const audioLabJson = JSON.stringify(next.audioLab).slice(0, 4096);
  try {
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
          audio_lab_json,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
          audio_lab_json = excluded.audio_lab_json,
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
        audioLabJson,
        now
      )
      .run();
  } catch {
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
  }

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
