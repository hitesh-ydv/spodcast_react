const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

let schemaEnsured = false;

export async function ensureBlendsTable(db) {
  if (schemaEnsured) return;
  try {
    await db
      .prepare(`
        CREATE TABLE IF NOT EXISTS blends (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          code TEXT UNIQUE NOT NULL,
          creator_id INTEGER NOT NULL,
          partner_id INTEGER,
          created_at INTEGER NOT NULL,
          joined_at INTEGER,
          FOREIGN KEY(creator_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY(partner_id) REFERENCES users(id) ON DELETE SET NULL
        )
      `)
      .run();
    await db
      .prepare(
        `CREATE INDEX IF NOT EXISTS idx_blends_creator ON blends(creator_id, created_at DESC)`
      )
      .run();
    await db
      .prepare(
        `CREATE INDEX IF NOT EXISTS idx_blends_partner ON blends(partner_id, joined_at DESC)`
      )
      .run();
    schemaEnsured = true;
  } catch (err) {
    console.warn("ensureBlendsTable warning:", err?.message || err);
  }
}

export function generateBlendCode(length = 8) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

const BLEND_SELECT = `
  SELECT
    b.id,
    b.code,
    b.creator_id,
    b.partner_id,
    b.created_at,
    b.joined_at,
    c.public_id AS creator_public_id,
    c.name AS creator_name,
    c.avatar AS creator_avatar,
    p.public_id AS partner_public_id,
    p.name AS partner_name,
    p.avatar AS partner_avatar
  FROM blends b
  JOIN users c ON c.id = b.creator_id
  LEFT JOIN users p ON p.id = b.partner_id
`;

export function mapBlendRow(row) {
  if (!row) return null;
  return {
    code: row.code,
    status: row.partner_id ? "ready" : "pending",
    createdAt: row.created_at,
    joinedAt: row.joined_at || null,
    creatorId: row.creator_id,
    partnerId: row.partner_id || null,
    creator: {
      id: row.creator_public_id || String(row.creator_id),
      name: row.creator_name || "Friend",
      avatar: row.creator_avatar || "",
    },
    partner: row.partner_id
      ? {
          id: row.partner_public_id || String(row.partner_id),
          name: row.partner_name || "Friend",
          avatar: row.partner_avatar || "",
        }
      : null,
  };
}

export async function createBlend(db, creatorId) {
  await ensureBlendsTable(db);
  const now = Date.now();

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateBlendCode(8);
    try {
      await db
        .prepare(`
          INSERT INTO blends (code, creator_id, created_at)
          VALUES (?, ?, ?)
        `)
        .bind(code, creatorId, now)
        .run();
      return getBlendByCode(db, code);
    } catch {
      // Retry on rare code collision
    }
  }

  throw new Error("Could not generate unique blend code");
}

export async function getBlendByCode(db, code) {
  await ensureBlendsTable(db);
  const normalized = String(code || "").trim().toUpperCase();
  if (!normalized) return null;

  const row = await db
    .prepare(`${BLEND_SELECT} WHERE b.code = ? LIMIT 1`)
    .bind(normalized)
    .first();

  return mapBlendRow(row);
}

export async function listUserBlends(db, userId) {
  await ensureBlendsTable(db);
  const { results } = await db
    .prepare(`
      ${BLEND_SELECT}
      WHERE b.creator_id = ? OR b.partner_id = ?
      ORDER BY COALESCE(b.joined_at, b.created_at) DESC
      LIMIT 30
    `)
    .bind(userId, userId)
    .all();

  return (results || []).map(mapBlendRow);
}

export async function joinBlend(db, code, userId) {
  await ensureBlendsTable(db);
  const normalized = String(code || "").trim().toUpperCase();
  const now = Date.now();

  await db
    .prepare(`
      UPDATE blends
      SET partner_id = ?, joined_at = ?
      WHERE code = ? AND partner_id IS NULL AND creator_id != ?
    `)
    .bind(userId, now, normalized, userId)
    .run();

  return getBlendByCode(db, normalized);
}

export async function deleteBlend(db, code, userId) {
  await ensureBlendsTable(db);
  const normalized = String(code || "").trim().toUpperCase();
  await db
    .prepare(`
      DELETE FROM blends
      WHERE code = ? AND (creator_id = ? OR partner_id = ?)
    `)
    .bind(normalized, userId, userId)
    .run();
}

export async function getUserTasteSongs(db, userId, limit = 60) {
  const safeLimit = Math.max(10, Math.min(80, Number(limit) || 60));

  const [likesRes, recentRes] = await Promise.all([
    db
      .prepare(`
        SELECT song_id, name, artists, image, liked_at AS ts
        FROM liked_songs
        WHERE user_id = ?
        ORDER BY liked_at DESC
        LIMIT ?
      `)
      .bind(userId, safeLimit)
      .all()
      .catch(() => ({ results: [] })),
    db
      .prepare(`
        SELECT item_id AS song_id, title AS name, artists, image, played_at AS ts
        FROM recent_played
        WHERE user_id = ? AND item_type = 'song'
        ORDER BY played_at DESC
        LIMIT 25
      `)
      .bind(userId)
      .all()
      .catch(() => ({ results: [] })),
  ]);

  const seen = new Set();
  const merged = [];

  for (const row of [...(likesRes.results || []), ...(recentRes.results || [])]) {
    const sid = String(row?.song_id || "").trim();
    if (!sid || seen.has(sid)) continue;
    seen.add(sid);
    merged.push({
      id: sid,
      song_id: sid,
      name: row.name || "Untitled",
      title: row.name || "Untitled",
      artists: row.artists || "",
      image: row.image || "",
      ts: Number(row.ts) || 0,
    });
    if (merged.length >= safeLimit) break;
  }

  return merged;
}
