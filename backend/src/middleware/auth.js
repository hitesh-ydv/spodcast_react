import { jwtVerify } from "jose";
import { getJwtKey } from "../utils/jwt.js";
import {
  findByPublicId,
  findById,
  ensureUserPublicId,
} from "../repositories/user.repository.js";

const AUTH_CACHE_TTL_MS = 60 * 1000;
const AUTH_CACHE_MAX = 256;
const authCache = new Map();

function getCachedUser(key) {
  const entry = authCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    authCache.delete(key);
    return null;
  }
  return entry.user;
}

function setCachedUser(key, user) {
  if (authCache.size >= AUTH_CACHE_MAX) {
    const oldest = authCache.keys().next().value;
    authCache.delete(oldest);
  }
  authCache.set(key, { user, expiresAt: Date.now() + AUTH_CACHE_TTL_MS });
}

export function evictAuthCache(publicId, internalId) {
  if (publicId) authCache.delete(`pub:${publicId}`);
  if (internalId !== undefined && internalId !== null) {
    authCache.delete(`id:${internalId}`);
  }
}

export const authMiddleware = async (c, next) => {
  try {
    const authHeader = c.req.header("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return c.json({ success: false, message: "Unauthorized" }, 401);
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return c.json({ success: false, message: "Unauthorized" }, 401);
    }

    const secret = getJwtKey(c.env.JWT_SECRET);
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ["HS256"],
    });

    const isNodeRuntime = c.env.RUNTIME === "node";
    const sub = typeof payload?.sub === "string" ? payload.sub : "";
    const legacyId = !sub && payload?.id ? payload.id : null;

    if (!sub && !legacyId) {
      return c.json({ success: false, message: "Invalid token" }, 401);
    }

    const cacheKey = sub ? `pub:${sub}` : `id:${legacyId}`;
    let user = isNodeRuntime ? getCachedUser(cacheKey) : null;

    if (!user) {
      user = sub
        ? await findByPublicId(c.env.music_db, sub)
        : await findById(c.env.music_db, legacyId);

      if (!user) {
        return c.json({ success: false, message: "User not found" }, 401);
      }

      if (!user.public_id) {
        user.public_id = await ensureUserPublicId(c.env.music_db, user);
      }

      if (isNodeRuntime) {
        setCachedUser(cacheKey, user);
      }
    }

    if (user.status && user.status !== "active") {
      return c.json({ success: false, message: "Account is disabled" }, 403);
    }

    // Revoke tokens issued before logout-all-devices
    if (sub && payload.ver !== undefined) {
      const currentVer = Number(user.token_version) || 1;
      if (Number(payload.ver) !== currentVer) {
        evictAuthCache(user.public_id, user.id);
        return c.json({ success: false, message: "Session expired" }, 401);
      }
    }

    c.set("user", {
      id: user.id,
      publicId: user.public_id,
      email: user.email,
      name: user.name || "",
      role: user.role || "user",
    });

    await next();
  } catch {
    return c.json(
      { success: false, message: "Invalid or expired token" },
      401
    );
  }
};
