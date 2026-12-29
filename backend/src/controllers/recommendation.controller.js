import {
  buildTasteProfile,
  generateRecommendations,
  recordArtistSignal,
  saveRecommendationFeedback,
  removeRecommendationFeedback,
} from "../services/recommendation.service.js";

import {
  readJsonBody,
  cleanString,
  VALID_MEDIA_TYPES,
} from "../utils/response.js";

const VALID_EVENTS = new Set(["play", "like", "unlike", "skip"]);
const VALID_ACTIONS = new Set(["dismissed", "skipped", "liked"]);

export const getRecommendations = async (c) => {
  try {
    const user = c.get("user");
    const refresh = c.req.query("refresh") === "true";
    const hourParam = Number(c.req.query("hour"));
    const localHour =
      Number.isInteger(hourParam) && hourParam >= 0 && hourParam <= 23
        ? hourParam
        : null;
    const result = await generateRecommendations(c.env.music_db, user.id, {
      musicApiUrl: c.env.MUSIC_API_URL || "",
      refresh,
      localHour,
      dedupe: c.env.RUNTIME === "node",
    });

    return c.json({
      success: true,
      ...result,
    });
  } catch (err) {
    console.error("getRecommendations error:", err);
    return c.json(
      {
        success: false,
        message: err.message || "Failed to load recommendations",
      },
      500
    );
  }
};

export const getRecommendationSeeds = async (c) => {
  try {
    const user = c.get("user");
    const profile = await buildTasteProfile(c.env.music_db, user.id);

    return c.json({
      success: true,
      data: profile,
    });
  } catch (err) {
    console.error("getRecommendationSeeds error:", err);
    return c.json(
      {
        success: false,
        message: err.message || "Failed to load taste profile",
      },
      500
    );
  }
};

export const postRecommendationSignal = async (c) => {
  const { data: body, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  try {
    const user = c.get("user");
    const event = cleanString(body.event, 16).toLowerCase();
    const artists = body.artists;

    if (!VALID_EVENTS.has(event)) {
      return c.json(
        {
          success: false,
          message: "event must be play, like, unlike, or skip",
        },
        400
      );
    }

    await recordArtistSignal(c.env.music_db, user.id, {
      event,
      artists,
      invalidateCache: event !== "play",
    });

    return c.json({
      success: true,
      message: "Signal recorded",
    });
  } catch (err) {
    console.error("postRecommendationSignal error:", err);
    return c.json(
      {
        success: false,
        message: err.message || "Failed to record signal",
      },
      500
    );
  }
};

export const postRecommendationFeedback = async (c) => {
  const { data: body, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  try {
    const user = c.get("user");

    const itemType = cleanString(body.itemType || body.item_type, 32).toLowerCase();
    const itemId = cleanString(body.itemId || body.item_id, 128);
    const action = cleanString(body.action || "dismissed", 16).toLowerCase();

    if (!VALID_MEDIA_TYPES.has(itemType) || !itemId) {
      return c.json(
        {
          success: false,
          message: "Valid itemType and itemId are required",
        },
        400
      );
    }

    if (!VALID_ACTIONS.has(action)) {
      return c.json(
        {
          success: false,
          message: "action must be dismissed, skipped, or liked",
        },
        400
      );
    }

    await saveRecommendationFeedback(c.env.music_db, user.id, {
      itemType,
      itemId,
      action,
      artists: body?.artists,
    });

    return c.json({
      success: true,
      message:
        action === "dismissed"
          ? "Item dismissed from recommendations"
          : "Feedback saved",
    });
  } catch (err) {
    console.error("postRecommendationFeedback error:", err);
    return c.json(
      {
        success: false,
        message: err.message || "Failed to save feedback",
      },
      500
    );
  }
};

export const deleteRecommendationFeedback = async (c) => {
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

    await removeRecommendationFeedback(c.env.music_db, user.id, itemType, itemId);

    return c.json({
      success: true,
      message: "Feedback removed",
    });
  } catch (err) {
    console.error("deleteRecommendationFeedback error:", err);
    return c.json(
      {
        success: false,
        message: err.message || "Failed to remove feedback",
      },
      500
    );
  }
};
