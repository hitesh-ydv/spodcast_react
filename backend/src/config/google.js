import { createRemoteJWKSet } from "jose";

export const GOOGLE_JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
  {
    timeoutDuration: 15000,
    cooldownDuration: 30000,
  }
);
