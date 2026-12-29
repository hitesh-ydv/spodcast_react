import {
  getUserPreferences,
  upsertUserPreferences,
  getRecentSearches,
  saveRecentSearch,
  removeRecentSearch,
  clearRecentSearches,
  getUserActivity,
  recordUserActivity,
} from "../repositories/userData.repository.js";
import { readJsonBody, cleanString } from "../utils/response.js";

const VALID_ACTIVITY_TYPES = new Set(["song", "album", "artist", "playlist", "liked"]);

export const getBootstrap = async (c) => {
  try {
    const user = c.get("user");
    const [preferences, recentSearches, activity] = await Promise.all([
      getUserPreferences(c.env.music_db, user.id),
      getRecentSearches(c.env.music_db, user.id),
      getUserActivity(c.env.music_db, user.id),
    ]);

    c.header("Cache-Control", "no-store");
    return c.json({
      success: true,
      data: { preferences, recentSearches, activity },
    });
  } catch (err) {
    console.error("getBootstrap error:", err);
    return c.json({ success: false, message: "Failed to load user data" }, 500);
  }
};

export const getPreferences = async (c) => {
  try {
    const user = c.get("user");
    const preferences = await getUserPreferences(c.env.music_db, user.id);
    c.header("Cache-Control", "no-store");
    return c.json({ success: true, data: preferences });
  } catch (err) {
    console.error("getPreferences error:", err);
    return c.json({ success: false, message: "Failed to load preferences" }, 500);
  }
};

export const patchPreferences = async (c) => {
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  try {
    const user = c.get("user");
    const preferences = await upsertUserPreferences(c.env.music_db, user.id, data);
    return c.json({ success: true, data: preferences });
  } catch (err) {
    console.error("patchPreferences error:", err);
    return c.json({ success: false, message: "Failed to save preferences" }, 500);
  }
};

export const listRecentSearches = async (c) => {
  try {
    const user = c.get("user");
    const searches = await getRecentSearches(c.env.music_db, user.id);
    c.header("Cache-Control", "no-store");
    return c.json({ success: true, data: searches });
  } catch (err) {
    console.error("listRecentSearches error:", err);
    return c.json({ success: false, message: "Failed to load search history" }, 500);
  }
};

export const addRecentSearch = async (c) => {
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const query = cleanString(data.query, 120);
  if (query.length < 2) {
    return c.json({ success: false, message: "query must be at least 2 characters" }, 400);
  }

  try {
    const user = c.get("user");
    await saveRecentSearch(c.env.music_db, user.id, query);
    return c.json({ success: true });
  } catch (err) {
    console.error("addRecentSearch error:", err);
    return c.json({ success: false, message: "Failed to save search query" }, 500);
  }
};

export const deleteRecentSearch = async (c) => {
  const rawQuery = c.req.param("query");
  let decoded = "";
  try {
    decoded = decodeURIComponent(rawQuery || "");
  } catch {
    decoded = String(rawQuery || "");
  }
  const query = cleanString(decoded, 120);
  if (!query) {
    return c.json({ success: false, message: "Invalid query" }, 400);
  }

  try {
    const user = c.get("user");
    await removeRecentSearch(c.env.music_db, user.id, query);
    return c.json({ success: true });
  } catch (err) {
    console.error("deleteRecentSearch error:", err);
    return c.json({ success: false, message: "Failed to remove search query" }, 500);
  }
};

export const clearAllRecentSearches = async (c) => {
  try {
    const user = c.get("user");
    await clearRecentSearches(c.env.music_db, user.id);
    return c.json({ success: true, message: "Search history cleared" });
  } catch (err) {
    console.error("clearAllRecentSearches error:", err);
    return c.json({ success: false, message: "Failed to clear search history" }, 500);
  }
};

export const listActivity = async (c) => {
  try {
    const user = c.get("user");
    const items = await getUserActivity(c.env.music_db, user.id);
    c.header("Cache-Control", "no-store");
    return c.json({ success: true, data: items });
  } catch (err) {
    console.error("listActivity error:", err);
    return c.json({ success: false, message: "Failed to load activity" }, 500);
  }
};

export const postActivity = async (c) => {
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const itemId = cleanString(data.id || data.itemId, 128);
  const itemType = cleanString(data.type || data.itemType, 32).toLowerCase();
  const title = cleanString(data.title || data.name, 240);
  const image = cleanString(data.image, 1024);

  if (!itemId || !VALID_ACTIVITY_TYPES.has(itemType)) {
    return c.json({ success: false, message: "Valid id and type are required" }, 400);
  }

  try {
    const user = c.get("user");
    await recordUserActivity(c.env.music_db, user.id, {
      itemId,
      itemType,
      title,
      image,
    });
    return c.json({ success: true });
  } catch (err) {
    console.error("postActivity error:", err);
    return c.json({ success: false, message: "Failed to save activity" }, 500);
  }
};
