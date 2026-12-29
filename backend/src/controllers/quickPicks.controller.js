import {
  getQuickPicks as getQuickPicksRepo,
  upsertQuickPick,
  setQuickPickPinned,
  removeQuickPick,
  clearQuickPicks as clearQuickPicksRepo,
} from "../repositories/quickPicks.repository.js";
import { recordArtistSignal } from "../services/recommendation.service.js";
import { readJsonBody, cleanString, VALID_MEDIA_TYPES } from "../utils/response.js";

function normalizeArtists(artists) {
  if (typeof artists === "string") return artists;
  if (Array.isArray(artists)) return JSON.stringify(artists);
  if (artists && typeof artists === "object") return JSON.stringify(artists);
  return "[]";
}

export const getQuickPicks = async (c) => {
  try {
    const user = c.get("user");
    const limitParam = c.req.query("limit");
    const items = await getQuickPicksRepo(c.env.music_db, user.id, limitParam);

    return c.json({
      success: true,
      data: items,
    });
  } catch (err) {
    console.error("getQuickPicks error:", err);
    return c.json(
      { success: false, message: err.message || "Failed to fetch quick picks" },
      500
    );
  }
};

export const saveQuickPick = async (c) => {
  const { data: body, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  try {
    const user = c.get("user");

    const itemType = cleanString(body.itemType || body.item_type, 32).toLowerCase();
    const itemId = cleanString(body.itemId || body.item_id, 128);
    const title = cleanString(body.title || body.name, 240);
    const subtitle = cleanString(body.subtitle, 240);
    const image = cleanString(body.image, 1024);
    const artists = normalizeArtists(body.artists);
    const pin = Boolean(body.pin);

    if (!itemType || !itemId || !title) {
      return c.json(
        {
          success: false,
          message: "itemType, itemId, and title are required",
        },
        400
      );
    }

    if (!VALID_MEDIA_TYPES.has(itemType)) {
      return c.json(
        {
          success: false,
          message: "itemType must be song, album, artist, or playlist",
        },
        400
      );
    }

    const row = await upsertQuickPick(c.env.music_db, user.id, {
      itemType,
      itemId,
      title,
      subtitle,
      artists,
      image,
      pin,
    });

    if (!pin && itemType !== "playlist") {
      try {
        const signalArtists =
          itemType === "artist" ? [{ id: itemId, name: title }] : artists;
        await recordArtistSignal(c.env.music_db, user.id, {
          event: "play",
          artists: signalArtists,
        });
      } catch (signalErr) {
        console.warn("quickPick signal update skipped:", signalErr?.message);
      }
    }

    return c.json({
      success: true,
      message: pin ? "Pinned to quick picks" : "Quick pick updated",
      data: row,
    });
  } catch (err) {
    console.error("saveQuickPick error:", err);
    return c.json(
      { success: false, message: err.message || "Failed to save quick pick" },
      500
    );
  }
};

export const togglePinQuickPick = async (c) => {
  try {
    const user = c.get("user");
    const itemType = String(c.req.param("itemType") || "").toLowerCase();
    const itemId = String(c.req.param("itemId") || "").trim();

    if (!VALID_MEDIA_TYPES.has(itemType) || !itemId) {
      return c.json(
        { success: false, message: "Invalid itemType or itemId" },
        400
      );
    }

    let pinned;
    try {
      const body = await c.req.json();
      if (typeof body?.pinned === "boolean") {
        pinned = body.pinned;
      }
    } catch {
      // Allow empty body to toggle
    }

    const updated = await setQuickPickPinned(
      c.env.music_db,
      user.id,
      itemType,
      itemId,
      pinned
    );

    if (!updated) {
      return c.json(
        { success: false, message: "Quick pick item not found" },
        404
      );
    }

    return c.json({
      success: true,
      message: updated.is_pinned ? "Pinned to quick picks" : "Unpinned from quick picks",
      data: updated,
    });
  } catch (err) {
    console.error("togglePinQuickPick error:", err);
    return c.json(
      { success: false, message: err.message || "Failed to update pin state" },
      500
    );
  }
};

export const deleteQuickPick = async (c) => {
  try {
    const user = c.get("user");
    const itemType = String(c.req.param("itemType") || "").toLowerCase();
    const itemId = String(c.req.param("itemId") || "").trim();

    if (!VALID_MEDIA_TYPES.has(itemType) || !itemId) {
      return c.json(
        { success: false, message: "Invalid itemType or itemId" },
        400
      );
    }

    await removeQuickPick(c.env.music_db, user.id, itemType, itemId);

    return c.json({
      success: true,
      message: "Removed from quick picks",
    });
  } catch (err) {
    console.error("deleteQuickPick error:", err);
    return c.json(
      { success: false, message: err.message || "Failed to remove quick pick" },
      500
    );
  }
};

export const clearQuickPicks = async (c) => {
  try {
    const user = c.get("user");
    const includePinned = c.req.query("includePinned") === "true";

    await clearQuickPicksRepo(c.env.music_db, user.id, includePinned);

    return c.json({
      success: true,
      message: includePinned
        ? "All quick picks cleared"
        : "Unpinned quick picks cleared",
    });
  } catch (err) {
    console.error("clearQuickPicks error:", err);
    return c.json(
      { success: false, message: err.message || "Failed to clear quick picks" },
      500
    );
  }
};
