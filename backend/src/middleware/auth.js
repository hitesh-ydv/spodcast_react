import { jwtVerify } from "jose";
import { getJwtKey } from "../utils/jwt.js";

export const authMiddleware = async (c, next) => {
  try {
    const authHeader = c.req.header("Authorization");

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return c.json(
        {
          success: false,
          message: "Unauthorized",
        },
        401
      );
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return c.json({ success: false, message: "Unauthorized" }, 401);
    }

    const secret = getJwtKey(c.env.JWT_SECRET);
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ["HS256"],
    });

    if (!payload?.id) {
      return c.json({ success: false, message: "Invalid token" }, 401);
    }

    c.set("user", payload);
    await next();
  } catch {
    return c.json(
      {
        success: false,
        message: "Invalid or expired token",
      },
      401
    );
  }
};
