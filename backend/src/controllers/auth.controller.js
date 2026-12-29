import { googleLogin as googleLoginService } from "../services/auth.service.js";
import { readJsonBody, cleanString } from "../utils/response.js";

export const googleLogin = async (c) => {
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const idToken = cleanString(data.idToken, 4096);
  if (!idToken) {
    return c.json(
      { success: false, message: "idToken is required" },
      400
    );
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
        message: "Authentication failed",
      },
      401
    );
  }
};
