export async function saveLastPlayed(db, userId, songId) {
  return db
    .prepare(`
      INSERT INTO last_played (user_id, song_id)
      VALUES (?, ?)
      ON CONFLICT(user_id)
      DO UPDATE SET
        song_id = excluded.song_id,
        updated_at = CURRENT_TIMESTAMP
    `)
    .bind(userId, songId)
    .run();
}

export async function getLastPlayed(db, userId) {
  return db
    .prepare(`
      SELECT song_id
      FROM last_played
      WHERE user_id = ?
    `)
    .bind(userId)
    .first();
}