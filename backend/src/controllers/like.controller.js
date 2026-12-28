import {
  saveLike,
  getAllLikes,
  deleteLike,
  clearAllLikes,
} from "../repositories/like.repository.js";

export const addLike = async (c) => {
  try {
    const user = c.get("user");

    const body = await c.req.json();

    const {
      songId,
      name,
      artists,
      image,
    } = body;

    if (!songId || !name || !artists || !image) {
      return c.json(
        {
          success: false,
          message: "songId, name, artists and image are required",
        },
        400
      );
    }

    await saveLike(
      c.env.music_db,
      user.id,
      songId,
      name,
      artists,
      image
    );

    return c.json({
      success: true,
      message: "Song added to liked songs",
    });

  } catch (err) {

    return c.json(
      {
        success: false,
        message: err.message,
      },
      500
    );

  }
};

export const getLikes = async (c) => {

  const user = c.get("user");

  const data = await getAllLikes(
    c.env.music_db,
    user.id
  );

  return c.json({
    success: true,
    data,
  });

};

export const removeLike = async (c) => {

  const user = c.get("user");

  await deleteLike(
    c.env.music_db,
    user.id,
    c.req.param("songId")
  );

  return c.json({
    success: true,
    message: "Song removed",
  });

};

export const clearLikes = async (c) => {

  const user = c.get("user");

  await clearAllLikes(
    c.env.music_db,
    user.id
  );

  return c.json({
    success: true,
    message: "Liked songs cleared",
  });

};