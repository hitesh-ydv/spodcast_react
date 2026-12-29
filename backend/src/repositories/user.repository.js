const USER_COLUMNS =
  "id, public_id, google_id, email, name, avatar, role, status, token_version, created_at, updated_at, last_login_at";

export function generatePublicId() {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return `usr_${hex}`;
}

/**
 * Strip internal DB PK, google_id, and token_version before returning to clients.
 */
export function toPublicUser(row) {
  if (!row) return null;
  return {
    id: row.public_id || String(row.id),
    email: row.email,
    name: row.name || "",
    avatar: row.avatar || "",
    role: row.role || "user",
    createdAt: row.created_at || null,
    lastLoginAt: row.last_login_at || null,
  };
}

export async function findByGoogleId(db, googleId) {
  return await db
    .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE google_id = ?`)
    .bind(googleId)
    .first();
}

export async function findByPublicId(db, publicId) {
  return await db
    .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE public_id = ?`)
    .bind(publicId)
    .first();
}

export async function findById(db, id) {
  return await db
    .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`)
    .bind(id)
    .first();
}

export async function createUser(db, googleId, email, name, avatar) {
  const now = Date.now();
  const publicId = generatePublicId();
  const normalizedEmail = String(email || "").trim().toLowerCase();

  const inserted = await db
    .prepare(`
      INSERT INTO users (
        public_id,
        google_id,
        email,
        name,
        avatar,
        role,
        status,
        token_version,
        updated_at,
        last_login_at
      )
      VALUES (?, ?, ?, ?, ?, 'user', 'active', 1, ?, ?)
      ON CONFLICT(google_id) DO NOTHING
      RETURNING ${USER_COLUMNS}
    `)
    .bind(publicId, googleId, normalizedEmail, name, avatar, now, now)
    .first();

  return inserted || findByGoogleId(db, googleId);
}

export async function updateUserLogin(db, user, { name, avatar }) {
  const now = Date.now();
  const publicId = user.public_id || generatePublicId();
  const nextName = name || user.name || "";
  const nextAvatar = avatar || user.avatar || "";

  const updated = await db
    .prepare(`
      UPDATE users
      SET
        public_id = ?,
        name = ?,
        avatar = ?,
        updated_at = ?,
        last_login_at = ?
      WHERE id = ?
      RETURNING ${USER_COLUMNS}
    `)
    .bind(publicId, nextName, nextAvatar, now, now, user.id)
    .first();

  return updated || { ...user, public_id: publicId, name: nextName, avatar: nextAvatar, last_login_at: now };
}

export async function ensureUserPublicId(db, user) {
  if (user?.public_id) return user.public_id;
  const publicId = generatePublicId();
  await db
    .prepare(`UPDATE users SET public_id = ?, updated_at = ? WHERE id = ?`)
    .bind(publicId, Date.now(), user.id)
    .run();
  return publicId;
}

export async function incrementTokenVersion(db, userId) {
  const row = await db
    .prepare(`
      UPDATE users
      SET token_version = COALESCE(token_version, 1) + 1, updated_at = ?
      WHERE id = ?
      RETURNING token_version
    `)
    .bind(Date.now(), userId)
    .first();
  return Number(row?.token_version) || 1;
}
