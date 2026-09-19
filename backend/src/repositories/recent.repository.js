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

  await db.prepare(`
INSERT INTO recent_played
(
  user_id,
  item_type,
  item_id,
  title,
  artists,
  image,
  played_at
)

VALUES (?,?,?,?,?,?,?)

    ON CONFLICT(user_id,item_type,item_id)

DO UPDATE SET
  title = excluded.title,
  artists = excluded.artists,
  image = excluded.image,
  played_at = excluded.played_at
  `)
    .bind(
      userId,
      itemType,
      itemId,
      title,
      artists,
      image,
      now
    )
    .run();

  // Keep only latest 10
  await db.prepare(`
    DELETE FROM recent_played
    WHERE id IN (
      SELECT id
      FROM recent_played
      WHERE user_id = ?
      ORDER BY played_at DESC
      LIMIT -1 OFFSET 10
    )
  `)
    .bind(userId)
    .run();
}

export async function getRecent(db, userId) {

  const { results } = await db.prepare(`
        SELECT *

        FROM recent_played

        WHERE user_id=?

        ORDER BY played_at DESC

        LIMIT 10
    `)
    .bind(userId)
    .all();

  return results;
}

export async function clearRecent(db, userId) {

  await db.prepare(`
        DELETE FROM recent_played

        WHERE user_id=?
    `)
    .bind(userId)
    .run();
}

export async function removeRecent(
  db,
  userId,
  itemType,
  itemId
) {

  await db.prepare(`
        DELETE FROM recent_played

        WHERE
        user_id=?
        AND item_type=?
        AND item_id=?
    `)
    .bind(
      userId,
      itemType,
      itemId
    )
    .run();
}