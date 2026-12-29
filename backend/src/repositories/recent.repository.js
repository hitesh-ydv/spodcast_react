const RECENT_COLUMNS = "id, user_id, item_type, item_id, title, artists, image, played_at";
const MAX_RECENT_PER_USER = 10;

export async function saveRecent(
  db,
  userId,
  itemType,
  itemId,
  title,
  artists,
  image
) {
  const now = Date.now();

  const insertStmt = db
    .prepare(`
      INSERT INTO recent_played (
        user_id, item_type, item_id, title, artists, image, played_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, item_type, item_id)
      DO UPDATE SET
        title = excluded.title,
        artists = excluded.artists,
        image = excluded.image,
        played_at = excluded.played_at
    `)
    .bind(userId, itemType, itemId, title, artists, image, now);

  const pruneStmt = db
    .prepare(`
      DELETE FROM recent_played
      WHERE id IN (
        SELECT id
        FROM recent_played
        WHERE user_id = ?
        ORDER BY played_at DESC
        LIMIT -1 OFFSET ?
      )
    `)
    .bind(userId, MAX_RECENT_PER_USER);

  if (typeof db.batch === "function") {
    await db.batch([insertStmt, pruneStmt]);
  } else {
    await insertStmt.run();
    await pruneStmt.run();
  }
}

export async function getRecent(db, userId) {
  const { results } = await db
    .prepare(`
      SELECT ${RECENT_COLUMNS}
      FROM recent_played
      WHERE user_id = ?
      ORDER BY played_at DESC
      LIMIT ?
    `)
    .bind(userId, MAX_RECENT_PER_USER)
    .all();

  return results || [];
}

export async function clearRecent(db, userId) {
  await db
    .prepare(`DELETE FROM recent_played WHERE user_id = ?`)
    .bind(userId)
    .run();
}

export async function removeRecent(db, userId, itemType, itemId) {
  await db
    .prepare(`
      DELETE FROM recent_played
      WHERE user_id = ? AND item_type = ? AND item_id = ?
    `)
    .bind(userId, itemType, itemId)
    .run();
}
