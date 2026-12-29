export const VALID_MEDIA_TYPES = new Set(["song", "album", "artist", "playlist"]);
export const VALID_LIBRARY_TYPES = new Set(["artist", "album", "playlist"]);
export const ROOM_CODE_REGEX = /^[A-Z0-9]{4,12}$/;

/**
 * Safely parse a JSON request body, returning { data } or { errorResponse } (HTTP 400).
 */
export async function readJsonBody(c) {
  try {
    const data = await c.req.json();
    if (!data || typeof data !== "object") {
      return {
        data: null,
        errorResponse: c.json(
          { success: false, message: "Request body must be a JSON object" },
          400
        ),
      };
    }
    return { data, errorResponse: null };
  } catch {
    return {
      data: null,
      errorResponse: c.json(
        { success: false, message: "Invalid JSON payload" },
        400
      ),
    };
  }
}

export function cleanString(value, maxLength = 300) {
  if (value === undefined || value === null) return "";
  return String(value).trim().slice(0, maxLength);
}

export function isValidRoomCode(value) {
  return ROOM_CODE_REGEX.test(String(value || "").toUpperCase());
}
