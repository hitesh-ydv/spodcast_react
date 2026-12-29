import {
  saveRecent,
  getRecent as getRecentRepo,
  clearRecent as clearRecentRepo,
  removeRecent,
} from "../repositories/recent.repository.js";
import {
  readJsonBody,
  cleanString,
  VALID_MEDIA_TYPES,
} from "../utils/response.js";

export const addRecent = async (c) => {
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const itemType = cleanString(data.itemType, 32).toLowerCase();
  const itemId = cleanString(data.itemId, 128);
  const title = cleanString(data.title, 240);
  const artists =
    typeof data.artists === "string"
      ? data.artists.slice(0, 2000)
      : data.artists
      ? JSON.stringify(data.artists).slice(0, 2000)
      : "";
  const image = cleanString(data.image, 1024);

  if (!itemType || !itemId || !title) {
    return c.json(
      { success: false, message: "itemType, itemId and title are required" },
      400
    );
  }
  if (!VALID_MEDIA_TYPES.has(itemType)) {
    return c.json(
      { success: false, message: "itemType must be song, album, artist, or playlist" },
      400
    );
  }

  try {
    const user = c.get("user");
    await saveRecent(
      c.env.music_db,
      user.id,
      itemType,
      itemId,
      title,
      artists,
      image
    );
    return c.json({ success: true, message: "Recent updated" });
  } catch (err) {
    console.error("addRecent error:", err);
    return c.json({ success: false, message: "Failed to update recents" }, 500);
  }
};

export const getRecent = async (c) => {
  try {
    const user = c.get("user");
    const recent = await getRecentRepo(c.env.music_db, user.id);
    return c.json({ success: true, data: recent });
  } catch (err) {
    console.error("getRecent error:", err);
    return c.json({ success: false, message: "Failed to fetch recents" }, 500);
  }
};

export const clearRecent = async (c) => {
  try {
    const user = c.get("user");
    await clearRecentRepo(c.env.music_db, user.id);
    return c.json({ success: true, message: "Recent history cleared" });
  } catch (err) {
    console.error("clearRecent error:", err);
    return c.json({ success: false, message: "Failed to clear recents" }, 500);
  }
};

export const deleteRecent = async (c) => {
  const itemType = cleanString(c.req.param("itemType"), 32).toLowerCase();
  const itemId = cleanString(c.req.param("itemId"), 128);

  if (!VALID_MEDIA_TYPES.has(itemType) || !itemId) {
    return c.json(
      { success: false, message: "Invalid itemType or itemId" },
      400
    );
  }

  try {
    const user = c.get("user");
    await removeRecent(c.env.music_db, user.id, itemType, itemId);
    return c.json({ success: true, message: "Item removed" });
  } catch (err) {
    console.error("deleteRecent error:", err);
    return c.json({ success: false, message: "Failed to remove item" }, 500);
  }
};
