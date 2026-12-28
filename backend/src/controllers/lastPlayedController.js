import {
  saveLastPlayed,
  getLastPlayed,
} from "../repositories/lastPlayedRepository.js";

export const saveLastSong = async (c) => {
  try {
    const user = c.get("user");
    const { songId } = await c.req.json();

    await saveLastPlayed(c.env.music_db, user.id, songId);

    return c.json({
      success: true,
    });

  } catch (err) {
    console.error(err);

    return c.json({
      success: false,
      message: err.message,
    }, 500);
  }
};

export const getLastSong = async (c) => {
  try {
    const user = c.get("user");

    const song = await getLastPlayed(c.env.music_db, user.id);

    return c.json({
      success: true,
      data: song,
    });

  } catch (err) {
    console.error(err);

    return c.json({
      success: false,
      message: err.message,
    }, 500);
  }
};