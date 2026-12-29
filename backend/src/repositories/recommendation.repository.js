const MAX_AFFINITY_PER_USER = 80;

export async function getUserTasteRawData(db, userId) {
  const userIdStr = String(userId);

  const [likesRes, libraryRes, quickPicksRes, recentRes, affinityRes, feedbackRes] =
    await Promise.all([
      db
        .prepare(`
          SELECT song_id, name, artists, image, liked_at
          FROM liked_songs
          WHERE user_id = ?
          ORDER BY liked_at DESC
          LIMIT 100
        `)
        .bind(userId)
        .all(),
      db
        .prepare(`
          SELECT itemId, itemType, title, image, createdAt
          FROM library
          WHERE userId = ?
          ORDER BY createdAt DESC
          LIMIT 100
        `)
        .bind(userIdStr)
        .all(),
      db
        .prepare(`
          SELECT item_type, item_id, title, subtitle, artists, image, play_count, is_pinned, last_played_at
          FROM quick_picks
          WHERE user_id = ?
          ORDER BY is_pinned DESC, play_count DESC, last_played_at DESC
          LIMIT 40
        `)
        .bind(userId)
        .all(),
      db
        .prepare(`
          SELECT item_type, item_id, title, artists, image, played_at
          FROM recent_played
          WHERE user_id = ?
          ORDER BY played_at DESC
          LIMIT 10
        `)
        .bind(userId)
        .all(),
      db
        .prepare(`
          SELECT artist_key, artist_id, artist_name, play_count, like_count, skip_count, score, last_interacted_at
          FROM user_artist_affinity
          WHERE user_id = ?
          ORDER BY score DESC, last_interacted_at DESC
          LIMIT 40
        `)
        .bind(userId)
        .all(),
      db
        .prepare(`
          SELECT item_type, item_id, action, created_at
          FROM recommendation_feedback
          WHERE user_id = ?
          ORDER BY created_at DESC
          LIMIT 200
        `)
        .bind(userId)
        .all(),
    ]);

  return {
    likes: likesRes?.results || [],
    library: libraryRes?.results || [],
    quickPicks: quickPicksRes?.results || [],
    recent: recentRes?.results || [],
    affinity: affinityRes?.results || [],
    feedback: feedbackRes?.results || [],
  };
}

export async function upsertArtistAffinity(
  db,
  userId,
  {
    artistKey,
    artistId = "",
    artistName,
    playDelta = 0,
    likeDelta = 0,
    skipDelta = 0,
  }
) {
  const now = Date.now();
  const safePlay = Number(playDelta) || 0;
  const safeLike = Number(likeDelta) || 0;
  const safeSkip = Number(skipDelta) || 0;

  const initPlay = Math.max(0, safePlay);
  const initLike = Math.max(0, safeLike);
  const initSkip = Math.max(0, safeSkip);
  const initScore = initPlay * 1.6 + initLike * 3.0 - initSkip * 2.0;

  await db
    .prepare(`
      INSERT INTO user_artist_affinity (
        user_id,
        artist_key,
        artist_id,
        artist_name,
        play_count,
        like_count,
        skip_count,
        score,
        last_interacted_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, artist_key)
      DO UPDATE SET
        artist_id = CASE WHEN excluded.artist_id != '' THEN excluded.artist_id ELSE user_artist_affinity.artist_id END,
        artist_name = CASE WHEN excluded.artist_name != '' THEN excluded.artist_name ELSE user_artist_affinity.artist_name END,
        play_count = MAX(0, user_artist_affinity.play_count + ?),
        like_count = MAX(0, user_artist_affinity.like_count + ?),
        skip_count = MAX(0, user_artist_affinity.skip_count + ?),
        score = (
          MAX(0, user_artist_affinity.play_count + ?) * 1.6 +
          MAX(0, user_artist_affinity.like_count + ?) * 3.0 -
          MAX(0, user_artist_affinity.skip_count + ?) * 2.0
        ),
        last_interacted_at = excluded.last_interacted_at
    `)
    .bind(
      userId,
      artistKey,
      artistId,
      artistName,
      initPlay,
      initLike,
      initSkip,
      initScore,
      now,
      safePlay,
      safeLike,
      safeSkip,
      safePlay,
      safeLike,
      safeSkip
    )
    .run();

  if (safePlay > 0 || safeLike > 0 || safeSkip > 0) {
    await db
      .prepare(`
        DELETE FROM user_artist_affinity
        WHERE id IN (
          SELECT id
          FROM user_artist_affinity
          WHERE user_id = ?
          ORDER BY score DESC, last_interacted_at DESC
          LIMIT -1 OFFSET ?
        )
      `)
      .bind(userId, MAX_AFFINITY_PER_USER)
      .run();
  }
}

export async function upsertRecommendationFeedback(
  db,
  userId,
  { itemType, itemId, action }
) {
  const now = Date.now();
  await db
    .prepare(`
      INSERT INTO recommendation_feedback (user_id, item_type, item_id, action, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id, item_type, item_id)
      DO UPDATE SET
        action = excluded.action,
        created_at = excluded.created_at
    `)
    .bind(userId, itemType, itemId, action, now)
    .run();
}

export async function deleteRecommendationFeedback(db, userId, itemType, itemId) {
  await db
    .prepare(`
      DELETE FROM recommendation_feedback
      WHERE user_id = ? AND item_type = ? AND item_id = ?
    `)
    .bind(userId, itemType, itemId)
    .run();
}

export async function getCachedRecommendations(db, userId) {
  const row = await db
    .prepare(`
      SELECT payload_json, generated_at, expires_at
      FROM recommendation_cache
      WHERE user_id = ?
    `)
    .bind(userId)
    .first();

  if (!row) return null;
  if (Number(row.expires_at) <= Date.now()) return null;

  try {
    return {
      payload: JSON.parse(row.payload_json),
      generatedAt: Number(row.generated_at),
      expiresAt: Number(row.expires_at),
    };
  } catch {
    return null;
  }
}

export async function saveCachedRecommendations(db, userId, payload, ttlMs) {
  const now = Date.now();
  const expiresAt = now + ttlMs;
  await db
    .prepare(`
      INSERT INTO recommendation_cache (user_id, payload_json, generated_at, expires_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id)
      DO UPDATE SET
        payload_json = excluded.payload_json,
        generated_at = excluded.generated_at,
        expires_at = excluded.expires_at
    `)
    .bind(userId, JSON.stringify(payload), now, expiresAt)
    .run();

  return { generatedAt: now, expiresAt };
}

export async function invalidateRecommendationCache(db, userId) {
  await db
    .prepare(`DELETE FROM recommendation_cache WHERE user_id = ?`)
    .bind(userId)
    .run();
}
