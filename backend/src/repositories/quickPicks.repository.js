const MAX_QUICK_PICKS_PER_USER = 30;

export async function getQuickPicks(db, userId, limit = 8) {
  const safeLimit = Math.max(1, Math.min(24, Number(limit) || 8));

  const { results } = await db
    .prepare(`
      SELECT
        id,
        item_type,
        item_id,
        title,
        subtitle,
        artists,
        image,
        play_count,
        is_pinned,
        last_played_at,
        created_at
      FROM quick_picks
      WHERE user_id = ?
      ORDER BY is_pinned DESC, play_count DESC, last_played_at DESC
      LIMIT ?
    `)
    .bind(userId, safeLimit)
    .all();

  return results || [];
}

export async function upsertQuickPick(
  db,
  userId,
  { itemType, itemId, title, subtitle = "", artists = "[]", image = "", pin = false }
) {
  const now = Date.now();
  const isPinnedValue = pin ? 1 : 0;
  const initialCount = pin ? 0 : 1;

  const row = await db
    .prepare(`
      INSERT INTO quick_picks (
        user_id,
        item_type,
        item_id,
        title,
        subtitle,
        artists,
        image,
        play_count,
        is_pinned,
        last_played_at,
        created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, item_type, item_id)
      DO UPDATE SET
        title = excluded.title,
        subtitle = CASE WHEN excluded.subtitle != '' THEN excluded.subtitle ELSE quick_picks.subtitle END,
        artists = CASE WHEN excluded.artists != '[]' AND excluded.artists != '' THEN excluded.artists ELSE quick_picks.artists END,
        image = CASE WHEN excluded.image != '' THEN excluded.image ELSE quick_picks.image END,
        play_count = CASE WHEN ? = 1 THEN quick_picks.play_count ELSE quick_picks.play_count + 1 END,
        is_pinned = CASE WHEN ? = 1 THEN 1 ELSE quick_picks.is_pinned END,
        last_played_at = excluded.last_played_at
      RETURNING
        id,
        item_type,
        item_id,
        title,
        subtitle,
        artists,
        image,
        play_count,
        is_pinned,
        last_played_at,
        created_at
    `)
    .bind(
      userId,
      itemType,
      itemId,
      title,
      subtitle,
      artists,
      image,
      initialCount,
      isPinnedValue,
      now,
      now,
      isPinnedValue,
      isPinnedValue
    )
    .first();

  // Only prune unpinned rows when recording a play (pinning cannot grow unpinned count)
  if (!pin) {
    await db
      .prepare(`
        DELETE FROM quick_picks
        WHERE id IN (
          SELECT id
          FROM quick_picks
          WHERE user_id = ? AND is_pinned = 0
          ORDER BY play_count DESC, last_played_at DESC
          LIMIT -1 OFFSET ?
        )
      `)
      .bind(userId, MAX_QUICK_PICKS_PER_USER)
      .run();
  }

  return row;
}

export async function setQuickPickPinned(db, userId, itemType, itemId, pinned) {
  const existing = await db
    .prepare(`
      SELECT id, is_pinned
      FROM quick_picks
      WHERE user_id = ? AND item_type = ? AND item_id = ?
    `)
    .bind(userId, itemType, itemId)
    .first();

  if (!existing) {
    return null;
  }

  const nextPinned =
    typeof pinned === "boolean" ? (pinned ? 1 : 0) : existing.is_pinned ? 0 : 1;

  await db
    .prepare(`
      UPDATE quick_picks
      SET is_pinned = ?
      WHERE user_id = ? AND item_type = ? AND item_id = ?
    `)
    .bind(nextPinned, userId, itemType, itemId)
    .run();

  return {
    item_type: itemType,
    item_id: itemId,
    is_pinned: nextPinned,
  };
}

export async function removeQuickPick(db, userId, itemType, itemId) {
  await db
    .prepare(`
      DELETE FROM quick_picks
      WHERE user_id = ? AND item_type = ? AND item_id = ?
    `)
    .bind(userId, itemType, itemId)
    .run();
}

export async function clearQuickPicks(db, userId, includePinned = false) {
  if (includePinned) {
    await db
      .prepare(`DELETE FROM quick_picks WHERE user_id = ?`)
      .bind(userId)
      .run();
  } else {
    await db
      .prepare(`DELETE FROM quick_picks WHERE user_id = ? AND is_pinned = 0`)
      .bind(userId)
      .run();
  }
}
