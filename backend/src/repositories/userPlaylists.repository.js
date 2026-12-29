export const MAX_PLAYLISTS_PER_USER = 100;
export const MAX_SONGS_PER_PLAYLIST = 500;

function generatePlaylistPublicId() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `pl_${hex}`;
}

function serializeArtists(artists) {
  if (typeof artists === "string") return artists.slice(0, 2000);
  if (Array.isArray(artists)) {
    const compact = artists
      .slice(0, 12)
      .map((a) => ({
        ...(a?.id ? { id: String(a.id) } : {}),
        name: String(a?.name || a || "").trim(),
      }))
      .filter((a) => a.name);
    return JSON.stringify(compact).slice(0, 2000);
  }
  return "[]";
}

function mapPlaylistSummary(row) {
  if (!row) return null;
  const coverImages = [row.cover_0, row.cover_1, row.cover_2, row.cover_3].filter(
    (img) => typeof img === "string" && img.length > 0
  );
  return {
    id: row.id,
    name: row.name,
    description: row.description || "",
    songCount: Number(row.song_count) || 0,
    coverImages,
    image: coverImages[0] || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    isCustom: true,
  };
}

function mapPlaylistSong(row) {
  let artists = [];
  if (typeof row.artists === "string" && row.artists.trim()) {
    try {
      const parsed = JSON.parse(row.artists);
      artists = Array.isArray(parsed) ? parsed : [];
    } catch {
      artists = row.artists
        .split(",")
        .map((n) => n.trim())
        .filter(Boolean)
        .map((name) => ({ name }));
    }
  }

  return {
    id: row.song_id,
    song_id: row.song_id,
    name: row.name,
    artists,
    album: row.album_name
      ? { id: row.album_id || "", name: row.album_name }
      : undefined,
    image: row.image || "",
    duration: Number(row.duration) || 0,
    position: Number(row.position) || 0,
    addedAt: row.added_at,
  };
}

export async function listUserPlaylists(db, userId) {
  const result = await db
    .prepare(
      `
      SELECT
        p.public_id AS id,
        p.name,
        p.description,
        p.created_at,
        p.updated_at,
        COUNT(i.id) AS song_count,
        (SELECT image FROM user_playlist_items WHERE playlist_id = p.id AND image != '' ORDER BY position ASC, added_at ASC LIMIT 1 OFFSET 0) AS cover_0,
        (SELECT image FROM user_playlist_items WHERE playlist_id = p.id AND image != '' ORDER BY position ASC, added_at ASC LIMIT 1 OFFSET 1) AS cover_1,
        (SELECT image FROM user_playlist_items WHERE playlist_id = p.id AND image != '' ORDER BY position ASC, added_at ASC LIMIT 1 OFFSET 2) AS cover_2,
        (SELECT image FROM user_playlist_items WHERE playlist_id = p.id AND image != '' ORDER BY position ASC, added_at ASC LIMIT 1 OFFSET 3) AS cover_3
      FROM user_playlists p
      LEFT JOIN user_playlist_items i ON i.playlist_id = p.id
      WHERE p.user_id = ?
      GROUP BY p.id
      ORDER BY p.updated_at DESC
    `
    )
    .bind(userId)
    .all();

  return (result?.results || []).map(mapPlaylistSummary);
}

export async function countUserPlaylists(db, userId) {
  const row = await db
    .prepare("SELECT COUNT(*) AS total FROM user_playlists WHERE user_id = ?")
    .bind(userId)
    .first();
  return Number(row?.total) || 0;
}

export async function findOwnedPlaylist(db, userId, publicId) {
  return await db
    .prepare(
      `
      SELECT id, public_id, user_id, name, description, created_at, updated_at
      FROM user_playlists
      WHERE public_id = ? AND user_id = ?
      LIMIT 1
    `
    )
    .bind(publicId, userId)
    .first();
}

export async function getPlaylistWithSongs(db, userId, publicId) {
  const playlist = await findOwnedPlaylist(db, userId, publicId);
  if (!playlist) return null;

  const itemsRes = await db
    .prepare(
      `
      SELECT song_id, name, artists, album_name, album_id, image, duration, position, added_at
      FROM user_playlist_items
      WHERE playlist_id = ?
      ORDER BY position ASC, added_at ASC
    `
    )
    .bind(playlist.id)
    .all();

  const songs = (itemsRes?.results || []).map(mapPlaylistSong);
  const coverImages = songs
    .map((s) => s.image)
    .filter((img) => typeof img === "string" && img.length > 0)
    .slice(0, 4);

  return {
    id: playlist.public_id,
    name: playlist.name,
    description: playlist.description || "",
    songCount: songs.length,
    coverImages,
    image: coverImages[0] || "",
    createdAt: playlist.created_at,
    updatedAt: playlist.updated_at,
    isCustom: true,
    songs,
  };
}

export async function createUserPlaylist(
  db,
  userId,
  { name, description = "", initialSong = null }
) {
  const now = Date.now();
  const publicId = generatePlaylistPublicId();

  const insertInfo = await db
    .prepare(
      `
      INSERT INTO user_playlists (public_id, user_id, name, description, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `
    )
    .bind(publicId, userId, name, description, now, now)
    .run();

  const internalId = insertInfo?.meta?.last_row_id;
  let coverImages = [];
  let songCount = 0;

  if (initialSong && internalId) {
    await db
      .prepare(
        `
        INSERT OR IGNORE INTO user_playlist_items
          (playlist_id, song_id, name, artists, album_name, album_id, image, duration, position, added_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `
      )
      .bind(
        internalId,
        initialSong.songId,
        initialSong.name,
        serializeArtists(initialSong.artists),
        initialSong.albumName || "",
        initialSong.albumId || "",
        initialSong.image || "",
        initialSong.duration || 0,
        now
      )
      .run();

    songCount = 1;
    if (initialSong.image) coverImages = [initialSong.image];
  }

  return {
    id: publicId,
    name,
    description,
    songCount,
    coverImages,
    image: coverImages[0] || "",
    createdAt: now,
    updatedAt: now,
    isCustom: true,
  };
}

export async function updateUserPlaylist(db, userId, publicId, updates) {
  const existing = await findOwnedPlaylist(db, userId, publicId);
  if (!existing) return null;

  const now = Date.now();
  const nextName = updates.name !== undefined ? updates.name : existing.name;
  const nextDescription =
    updates.description !== undefined
      ? updates.description
      : existing.description || "";

  await db
    .prepare(
      `
      UPDATE user_playlists
      SET name = ?, description = ?, updated_at = ?
      WHERE id = ? AND user_id = ?
    `
    )
    .bind(nextName, nextDescription, now, existing.id, userId)
    .run();

  return {
    id: existing.public_id,
    name: nextName,
    description: nextDescription,
    updatedAt: now,
  };
}

export async function deleteUserPlaylist(db, userId, publicId) {
  const info = await db
    .prepare(
      "DELETE FROM user_playlists WHERE public_id = ? AND user_id = ?"
    )
    .bind(publicId, userId)
    .run();

  return (Number(info?.meta?.changes) || 0) > 0;
}

export async function addSongToUserPlaylist(db, userId, publicId, song) {
  const playlist = await findOwnedPlaylist(db, userId, publicId);
  if (!playlist) return { status: "not_found" };

  const stats = await db
    .prepare(
      `
      SELECT
        COUNT(*) AS total,
        COALESCE(MAX(position), -1) AS max_pos,
        SUM(CASE WHEN song_id = ? THEN 1 ELSE 0 END) AS dup_count
      FROM user_playlist_items
      WHERE playlist_id = ?
    `
    )
    .bind(song.songId, playlist.id)
    .first();

  if (Number(stats?.dup_count) > 0) {
    return { status: "duplicate", playlistName: playlist.name };
  }
  if ((Number(stats?.total) || 0) >= MAX_SONGS_PER_PLAYLIST) {
    return { status: "limit_reached", playlistName: playlist.name };
  }

  const now = Date.now();
  const nextPos = (Number(stats?.max_pos) ?? -1) + 1;

  await db
    .prepare(
      `
      INSERT OR IGNORE INTO user_playlist_items
        (playlist_id, song_id, name, artists, album_name, album_id, image, duration, position, added_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    )
    .bind(
      playlist.id,
      song.songId,
      song.name,
      serializeArtists(song.artists),
      song.albumName || "",
      song.albumId || "",
      song.image || "",
      song.duration || 0,
      nextPos,
      now
    )
    .run();

  await db
    .prepare("UPDATE user_playlists SET updated_at = ? WHERE id = ?")
    .bind(now, playlist.id)
    .run();

  return {
    status: "added",
    playlistName: playlist.name,
    updatedAt: now,
    position: nextPos,
    songCount: (Number(stats?.total) || 0) + 1,
  };
}

export async function removeSongFromUserPlaylist(db, userId, publicId, songId) {
  const playlist = await findOwnedPlaylist(db, userId, publicId);
  if (!playlist) return { status: "not_found" };

  const info = await db
    .prepare(
      "DELETE FROM user_playlist_items WHERE playlist_id = ? AND song_id = ?"
    )
    .bind(playlist.id, songId)
    .run();

  const removed = (Number(info?.meta?.changes) || 0) > 0;
  if (removed) {
    await db
      .prepare("UPDATE user_playlists SET updated_at = ? WHERE id = ?")
      .bind(Date.now(), playlist.id)
      .run();
  }

  return { status: removed ? "removed" : "song_not_found" };
}

export async function reorderUserPlaylistSongs(db, userId, publicId, songIds) {
  const playlist = await findOwnedPlaylist(db, userId, publicId);
  if (!playlist) return { status: "not_found" };

  const stmt = db.prepare(
    "UPDATE user_playlist_items SET position = ? WHERE playlist_id = ? AND song_id = ?"
  );
  const statements = songIds.map((songId, idx) =>
    stmt.bind(idx, playlist.id, String(songId))
  );
  statements.push(
    db
      .prepare("UPDATE user_playlists SET updated_at = ? WHERE id = ?")
      .bind(Date.now(), playlist.id)
  );

  await db.batch(statements);
  return { status: "reordered" };
}
