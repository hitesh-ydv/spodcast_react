const USER_COLUMNS = "id, google_id, email, name, avatar, created_at";

export async function findByGoogleId(db, googleId) {
  return await db
    .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE google_id = ?`)
    .bind(googleId)
    .first();
}

export async function createUser(db, googleId, email, name, avatar) {
  const inserted = await db
    .prepare(`
      INSERT INTO users (google_id, email, name, avatar)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(google_id) DO NOTHING
      RETURNING ${USER_COLUMNS}
    `)
    .bind(googleId, email, name, avatar)
    .first();

  // Only re-select if a concurrent login raced the insert
  return inserted || findByGoogleId(db, googleId);
}

export async function findById(db, id) {
  return await db
    .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`)
    .bind(id)
    .first();
}
