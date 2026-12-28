import {
  saveRecent,
  getRecent as getRecentRepo,
  clearRecent as clearRecentRepo,
  removeRecent
} from "../repositories/recent.repository.js";

export const addRecent = async (c) => {
  try {
    const user = c.get("user");

    const body = await c.req.json();

    const { itemType, itemId, title, artists, image } = body;

    if (!itemType || !itemId || !title) {
      return c.json(
        {
          success: false,
          message: "itemType, itemId and title are required",
        },
        400
      );
    }

    await saveRecent(
      c.env.music_db,
      user.id,
      itemType,
      itemId,
      title,
      artists || "",
      image || ""
    );

    return c.json({
      success: true,
      message: "Recent updated",
    });

  } catch (err) {
    console.error(err);

    return c.json(
      {
        success: false,
        message: err.message,
      },
      500
    );
  }
};

export const getRecent = async (c) => {

  try {

    const user = c.get("user");

    const recent = await getRecentRepo(
      c.env.music_db,
      user.id
    );

    return c.json({
      success: true,
      data: recent,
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

export const clearRecent = async (c) => {

  try {

    const user = c.get("user");

    await clearRecentRepo(
      c.env.music_db,
      user.id
    );

    return c.json({
      success: true,
      message: "Recent history cleared",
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

export const deleteRecent = async (c) => {

  try {

    const user = c.get("user");

    const itemType = c.req.param("itemType");

    const itemId = c.req.param("itemId");

    await removeRecent(
      c.env.music_db,
      user.id,
      itemType,
      itemId
    );

    return c.json({
      success: true,
      message: "Item removed",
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