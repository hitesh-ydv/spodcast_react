import {
  googleLogin as googleLoginService,
  logoutAllDevices as logoutAllDevicesService,
} from "../services/auth.service.js";
import { evictAuthCache } from "../middleware/auth.js";
import { readJsonBody, cleanString } from "../utils/response.js";

export const googleLogin = async (c) => {
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const idToken = cleanString(data.idToken, 4096);
  if (!idToken) {
    return c.json({ success: false, message: "idToken is required" }, 400);
  }

  try {
    const result = await googleLoginService(c.env, idToken);
    c.header("Cache-Control", "no-store");
    return c.json({
      success: true,
      ...result,
    });
  } catch (err) {
    console.error("googleLogin error:", err?.message);
    return c.json(
      {
        success: false,
        message: err?.message === "Account is disabled"
          ? "Account is disabled"
          : "Authentication failed",
      },
      err?.message === "Account is disabled" ? 403 : 401
    );
  }
};

export const logoutAll = async (c) => {
  try {
    const user = c.get("user");
    await logoutAllDevicesService(c.env.music_db, user.id);
    evictAuthCache(user.publicId, user.id);
    c.header("Cache-Control", "no-store");
    return c.json({
      success: true,
      message: "Signed out of all devices",
    });
  } catch (err) {
    console.error("logoutAll error:", err);
    return c.json(
      { success: false, message: "Failed to revoke sessions" },
      500
    );
  }
};
