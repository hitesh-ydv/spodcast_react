import { googleLogin as googleLoginService } from "../services/auth.service.js";

export const googleLogin = async (c) => {
  try {
    const { idToken } = await c.req.json();

    const data = await googleLoginService(
      c.env,
      idToken
    );

    return c.json({
      success: true,
      ...data,
    });

  } catch (err) {

    return c.json(
      {
        success: false,
        message: err.message,
      },
      401
    );

  }
};