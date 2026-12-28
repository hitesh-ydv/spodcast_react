import { findById } from "../repositories/user.repository.js";

export const getProfile = async (c) => {
  try {
    const payload = c.get("user");

    const user = await findById(
      c.env.music_db,
      payload.id
    );

    if (!user) {
      return c.json(
        {
          success: false,
          message: "User not found",
        },
        404
      );
    }

    return c.json({
      success: true,
      user,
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