import {
  jwtVerify,
  SignJWT
} from "jose";

import { GOOGLE_JWKS } from "../config/google.js";

import {
  findByGoogleId,
  createUser
} from "../repositories/user.repository.js";

export async function googleLogin(
  env,
  idToken
) {

  const { payload } =
    await jwtVerify(
      idToken,
      GOOGLE_JWKS,
      {
        issuer: [
          "accounts.google.com",
          "https://accounts.google.com"
        ],
        audience:
          env.GOOGLE_CLIENT_ID
      }
    );

  let user =
    await findByGoogleId(
      env.music_db,
      payload.sub
    );

  if (!user) {

    await createUser(
      env.music_db,
      payload.sub,
      payload.email,
      payload.name,
      payload.picture
    );

    user =
      await findByGoogleId(
        env.music_db,
        payload.sub
      );
  }

  const secret =
    new TextEncoder().encode(
      env.JWT_SECRET
    );

  const token =
    await new SignJWT({
      id: user.id,
      googleId: payload.sub,
      email: payload.email
    })
      .setProtectedHeader({
        alg: "HS256"
      })
      .setIssuedAt()
      .setExpirationTime("30d")
      .sign(secret);

  return {
    token,
    user
  };
}