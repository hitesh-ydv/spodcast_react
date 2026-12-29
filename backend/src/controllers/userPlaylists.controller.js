import {
  MAX_PLAYLISTS_PER_USER,
  MAX_SONGS_PER_PLAYLIST,
  listUserPlaylists,
  countUserPlaylists,
  getPlaylistWithSongs,
  createUserPlaylist,
  updateUserPlaylist,
  deleteUserPlaylist,
  addSongToUserPlaylist,
  removeSongFromUserPlaylist,
  reorderUserPlaylistSongs,
} from "../repositories/userPlaylists.repository.js";
import { readJsonBody, cleanString } from "../utils/response.js";

function parseSongPayload(raw) {
  if (!raw || typeof raw !== "object") return null;
  const songId = cleanString(raw.songId || raw.song_id || raw.id, 128);
  const name = cleanString(raw.name || raw.title, 240);
  if (!songId || !name) return null;

  const durationNum = Number(raw.duration);
  return {
    songId,
    name,
    artists: raw.artists ?? [],
    albumName: cleanString(raw.albumName || raw.album?.name, 240),
    albumId: cleanString(raw.albumId || raw.album?.id, 128),
    image: cleanString(raw.image, 1024),
    duration: Number.isFinite(durationNum) && durationNum > 0 ? Math.round(durationNum) : 0,
  };
}

export const getUserPlaylists = async (c) => {
  try {
    const user = c.get("user");
    const playlists = await listUserPlaylists(c.env.music_db, user.id);
    c.header("Cache-Control", "no-store");
    return c.json({ success: true, data: playlists });
  } catch (err) {
    console.error("getUserPlaylists error:", err);
    return c.json({ success: false, message: "Failed to fetch playlists" }, 500);
  }
};

export const getUserPlaylistById = async (c) => {
  const id = cleanString(c.req.param("id"), 64);
  if (!id) {
    return c.json({ success: false, message: "Invalid playlist ID" }, 400);
  }

  try {
    const user = c.get("user");
    const playlist = await getPlaylistWithSongs(c.env.music_db, user.id, id);
    if (!playlist) {
      return c.json({ success: false, message: "Playlist not found" }, 404);
    }
    c.header("Cache-Control", "no-store");
    return c.json({ success: true, data: playlist });
  } catch (err) {
    console.error("getUserPlaylistById error:", err);
    return c.json({ success: false, message: "Failed to fetch playlist" }, 500);
  }
};

export const createPlaylist = async (c) => {
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const name = cleanString(data.name, 100);
  const description = cleanString(data.description, 300);

  if (!name) {
    return c.json({ success: false, message: "Playlist name is required" }, 400);
  }

  try {
    const user = c.get("user");
    const total = await countUserPlaylists(c.env.music_db, user.id);
    if (total >= MAX_PLAYLISTS_PER_USER) {
      return c.json(
        {
          success: false,
          message: `You can create up to ${MAX_PLAYLISTS_PER_USER} playlists`,
        },
        400
      );
    }

    const initialSong = parseSongPayload(data.initialSong);
    const playlist = await createUserPlaylist(c.env.music_db, user.id, {
      name,
      description,
      initialSong,
    });

    return c.json({ success: true, data: playlist }, 201);
  } catch (err) {
    console.error("createPlaylist error:", err);
    return c.json({ success: false, message: "Failed to create playlist" }, 500);
  }
};

export const updatePlaylist = async (c) => {
  const id = cleanString(c.req.param("id"), 64);
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const updates = {};
  if (data.name !== undefined) {
    const name = cleanString(data.name, 100);
    if (!name) {
      return c.json({ success: false, message: "Playlist name cannot be empty" }, 400);
    }
    updates.name = name;
  }
  if (data.description !== undefined) {
    updates.description = cleanString(data.description, 300);
  }

  if (Object.keys(updates).length === 0) {
    return c.json({ success: false, message: "No fields to update" }, 400);
  }

  try {
    const user = c.get("user");
    const updated = await updateUserPlaylist(c.env.music_db, user.id, id, updates);
    if (!updated) {
      return c.json({ success: false, message: "Playlist not found" }, 404);
    }
    return c.json({ success: true, data: updated });
  } catch (err) {
    console.error("updatePlaylist error:", err);
    return c.json({ success: false, message: "Failed to update playlist" }, 500);
  }
};

export const deletePlaylist = async (c) => {
  const id = cleanString(c.req.param("id"), 64);
  if (!id) {
    return c.json({ success: false, message: "Invalid playlist ID" }, 400);
  }

  try {
    const user = c.get("user");
    const deleted = await deleteUserPlaylist(c.env.music_db, user.id, id);
    if (!deleted) {
      return c.json({ success: false, message: "Playlist not found" }, 404);
    }
    return c.json({ success: true, message: "Playlist deleted" });
  } catch (err) {
    console.error("deletePlaylist error:", err);
    return c.json({ success: false, message: "Failed to delete playlist" }, 500);
  }
};

export const addSongToPlaylist = async (c) => {
  const id = cleanString(c.req.param("id"), 64);
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const song = parseSongPayload(data);
  if (!song) {
    return c.json({ success: false, message: "songId and name are required" }, 400);
  }

  try {
    const user = c.get("user");
    const result = await addSongToUserPlaylist(c.env.music_db, user.id, id, song);

    if (result.status === "not_found") {
      return c.json({ success: false, message: "Playlist not found" }, 404);
    }
    if (result.status === "limit_reached") {
      return c.json(
        {
          success: false,
          message: `Playlist limit reached (${MAX_SONGS_PER_PLAYLIST} songs)`,
        },
        400
      );
    }

    return c.json({
      success: true,
      alreadyExists: result.status === "duplicate",
      data: result,
    });
  } catch (err) {
    console.error("addSongToPlaylist error:", err);
    return c.json({ success: false, message: "Failed to add song" }, 500);
  }
};

export const removeSongFromPlaylist = async (c) => {
  const id = cleanString(c.req.param("id"), 64);
  const songId = cleanString(c.req.param("songId"), 128);
  if (!id || !songId) {
    return c.json({ success: false, message: "Invalid playlist or song ID" }, 400);
  }

  try {
    const user = c.get("user");
    const result = await removeSongFromUserPlaylist(
      c.env.music_db,
      user.id,
      id,
      songId
    );
    if (result.status === "not_found") {
      return c.json({ success: false, message: "Playlist not found" }, 404);
    }
    return c.json({ success: true, removed: result.status === "removed" });
  } catch (err) {
    console.error("removeSongFromPlaylist error:", err);
    return c.json({ success: false, message: "Failed to remove song" }, 500);
  }
};

export const reorderPlaylistSongs = async (c) => {
  const id = cleanString(c.req.param("id"), 64);
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  if (!Array.isArray(data.songIds) || data.songIds.length === 0) {
    return c.json({ success: false, message: "songIds array is required" }, 400);
  }
  if (data.songIds.length > MAX_SONGS_PER_PLAYLIST) {
    return c.json({ success: false, message: "Too many songs" }, 400);
  }

  const songIds = data.songIds
    .map((sid) => cleanString(sid, 128))
    .filter(Boolean);

  try {
    const user = c.get("user");
    const result = await reorderUserPlaylistSongs(
      c.env.music_db,
      user.id,
      id,
      songIds
    );
    if (result.status === "not_found") {
      return c.json({ success: false, message: "Playlist not found" }, 404);
    }
    return c.json({ success: true });
  } catch (err) {
    console.error("reorderPlaylistSongs error:", err);
    return c.json({ success: false, message: "Failed to reorder songs" }, 500);
  }
};
