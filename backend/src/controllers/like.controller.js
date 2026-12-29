import {
  saveLike,
  getAllLikes,
  deleteLike,
  clearAllLikes,
} from "../repositories/like.repository.js";
import { recordArtistSignal } from "../services/recommendation.service.js";
import { readJsonBody, cleanString } from "../utils/response.js";

export const addLike = async (c) => {
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const songId = cleanString(data.songId, 128);
  const name = cleanString(data.name, 240);
  const artists =
    typeof data.artists === "string"
      ? data.artists.trim().slice(0, 1000)
      : data.artists
      ? JSON.stringify(data.artists).slice(0, 1000)
      : "";
  const image = cleanString(data.image, 1024);

  if (!songId || !name || !artists || !image) {
    return c.json(
      {
        success: false,
        message: "songId, name, artists and image are required",
      },
      400
    );
  }

  try {
    const user = c.get("user");
    await saveLike(c.env.music_db, user.id, songId, name, artists, image);

    try {
      await recordArtistSignal(c.env.music_db, user.id, {
        event: "like",
        artists,
        invalidateCache: true,
      });
    } catch (signalErr) {
      console.warn("like signal update skipped:", signalErr?.message);
    }

    return c.json({
      success: true,
      message: "Song added to liked songs",
    });
  } catch (err) {
    console.error("addLike error:", err);
    return c.json({ success: false, message: "Failed to save liked song" }, 500);
  }
};

export const getLikes = async (c) => {
  try {
    const user = c.get("user");
    const data = await getAllLikes(c.env.music_db, user.id);
    return c.json({ success: true, data });
  } catch (err) {
    console.error("getLikes error:", err);
    return c.json({ success: false, message: "Failed to fetch likes" }, 500);
  }
};

export const removeLike = async (c) => {
  const songId = cleanString(c.req.param("songId"), 128);
  if (!songId) {
    return c.json({ success: false, message: "Invalid songId" }, 400);
  }

  try {
    const user = c.get("user");
    await deleteLike(c.env.music_db, user.id, songId);
    return c.json({ success: true, message: "Song removed" });
  } catch (err) {
    console.error("removeLike error:", err);
    return c.json({ success: false, message: "Failed to remove song" }, 500);
  }
};

export const clearLikes = async (c) => {
  try {
    const user = c.get("user");
    await clearAllLikes(c.env.music_db, user.id);
    return c.json({ success: true, message: "Liked songs cleared" });
  } catch (err) {
    console.error("clearLikes error:", err);
    return c.json({ success: false, message: "Failed to clear likes" }, 500);
  }
};
