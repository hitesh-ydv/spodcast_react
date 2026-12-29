const encoder = new TextEncoder();
let cachedSecret = null;
let cachedKey = null;

/**
 * Reuse encoded HMAC secret bytes across requests instead of re-encoding every time.
 */
export function getJwtKey(secret) {
  if (!secret || typeof secret !== "string") {
    throw new Error("JWT_SECRET is not configured");
  }
  if (cachedSecret !== secret || !cachedKey) {
    cachedSecret = secret;
    cachedKey = encoder.encode(secret);
  }
  return cachedKey;
}
