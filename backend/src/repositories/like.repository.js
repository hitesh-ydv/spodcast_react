const LIKE_COLUMNS = "id, user_id, song_id, name, artists, image, liked_at";

export async function saveLike(db, userId, songId, name, artists, image) {
  const now = Date.now();

  await db
    .prepare(`
      INSERT INTO liked_songs (user_id, song_id, name, artists, image, liked_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, song_id) DO NOTHING
    `)
    .bind(userId, songId, name, artists, image, now)
    .run();
}

export async function getAllLikes(db, userId) {
  const { results } = await db
    .prepare(`
      SELECT ${LIKE_COLUMNS}
      FROM liked_songs
      WHERE user_id = ?
      ORDER BY liked_at DESC
    `)
    .bind(userId)
    .all();

  return results || [];
}

export async function deleteLike(db, userId, songId) {
  await db
    .prepare(`
      DELETE FROM liked_songs
      WHERE user_id = ? AND song_id = ?
    `)
    .bind(userId, songId)
    .run();
}

export async function clearAllLikes(db, userId) {
  await db
    .prepare(`DELETE FROM liked_songs WHERE user_id = ?`)
    .bind(userId)
    .run();
}
