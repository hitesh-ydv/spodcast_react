import { findById, toPublicUser } from "../repositories/user.repository.js";

export const getProfile = async (c) => {
  try {
    const authUser = c.get("user");
    const user = await findById(c.env.music_db, authUser.id);

    if (!user) {
      return c.json({ success: false, message: "User not found" }, 404);
    }

    c.header("Cache-Control", "no-store");
    return c.json({
      success: true,
      user: toPublicUser(user),
    });
  } catch (err) {
    console.error("getProfile error:", err);
    return c.json({ success: false, message: "Failed to load profile" }, 500);
  }
};
