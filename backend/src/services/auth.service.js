import { jwtVerify, SignJWT } from "jose";
import { GOOGLE_JWKS } from "../config/google.js";
import {
  findByGoogleId,
  createUser,
  updateUserLogin,
  incrementTokenVersion,
  toPublicUser,
} from "../repositories/user.repository.js";
import { getJwtKey } from "../utils/jwt.js";

export async function googleLogin(env, idToken) {
  if (!idToken || typeof idToken !== "string") {
    throw new Error("Google ID token is required");
  }

  const { payload } = await jwtVerify(idToken, GOOGLE_JWKS, {
    issuer: ["accounts.google.com", "https://accounts.google.com"],
    audience: env.GOOGLE_CLIENT_ID,
  });

  if (!payload?.sub || !payload?.email) {
    throw new Error("Invalid Google token payload");
  }

  let user = await findByGoogleId(env.music_db, payload.sub);

  if (!user) {
    user = await createUser(
      env.music_db,
      payload.sub,
      payload.email,
      payload.name || "",
      payload.picture || ""
    );
  } else {
    user = await updateUserLogin(env.music_db, user, {
      name: payload.name || user.name || "",
      avatar: payload.picture || user.avatar || "",
    });
  }

  if (!user) {
    throw new Error("Unable to create user account");
  }

  if (user.status && user.status !== "active") {
    throw new Error("Account is disabled");
  }

  const secret = getJwtKey(env.JWT_SECRET);
  const token = await new SignJWT({
    sub: user.public_id,
    ver: Number(user.token_version) || 1,
    role: user.role || "user",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secret);

  return {
    token,
    user: toPublicUser(user),
  };
}

export async function logoutAllDevices(db, userId) {
  return await incrementTokenVersion(db, userId);
}
