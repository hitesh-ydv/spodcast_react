import {
  saveLastPlayed,
  getLastPlayed,
} from "../repositories/lastPlayedRepository.js";
import { readJsonBody, cleanString } from "../utils/response.js";

export const saveLastSong = async (c) => {
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const songId = cleanString(data.songId, 128);
  if (!songId) {
    return c.json({ success: false, message: "songId is required" }, 400);
  }

  try {
    const user = c.get("user");
    await saveLastPlayed(c.env.music_db, user.id, songId);
    return c.json({ success: true });
  } catch (err) {
    console.error("saveLastSong error:", err);
    return c.json({ success: false, message: "Failed to save last played" }, 500);
  }
};

export const getLastSong = async (c) => {
  try {
    const user = c.get("user");
    const song = await getLastPlayed(c.env.music_db, user.id);
    return c.json({ success: true, data: song });
  } catch (err) {
    console.error("getLastSong error:", err);
    return c.json({ success: false, message: "Failed to fetch last played" }, 500);
  }
};
