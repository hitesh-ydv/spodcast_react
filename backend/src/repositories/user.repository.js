export async function findByGoogleId(db, googleId) {
  return await db
    .prepare(
      "SELECT * FROM users WHERE google_id=?"
    )
    .bind(googleId)
    .first();
}

export async function createUser(
  db,
  googleId,
  email,
  name,
  avatar
) {
  await db
    .prepare(`
      INSERT INTO users
      (google_id,email,name,avatar)
      VALUES(?,?,?,?)
    `)
    .bind(
      googleId,
      email,
      name,
      avatar
    )
    .run();
}

export async function findById(db, id) {
  return await db
    .prepare(
      "SELECT * FROM users WHERE id=?"
    )
    .bind(id)
    .first();
}