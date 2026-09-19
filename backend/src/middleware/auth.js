import { jwtVerify } from "jose";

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

    const token = authHeader.substring(7);

    const secret = new TextEncoder().encode(c.env.JWT_SECRET);

    const { payload } = await jwtVerify(token, secret);

    c.set("user", payload);

    await next();
  } catch (err) {
    console.error("JWT ERROR:", err);

    return c.json(
      {
        success: false,
        error: err.name,
        message: err.message,
      },
      401
    );
  }
};