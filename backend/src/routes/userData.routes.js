import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth.js";
import {
  getBootstrap,
  getPreferences,
  patchPreferences,
  listRecentSearches,
  addRecentSearch,
  deleteRecentSearch,
  clearAllRecentSearches,
  listActivity,
  postActivity,
} from "../controllers/userData.controller.js";

const userData = new Hono();

userData.use("*", authMiddleware);

// Single-round-trip startup hydration
userData.get("/bootstrap", getBootstrap);

// Synced settings & player preferences
userData.get("/preferences", getPreferences);
userData.patch("/preferences", patchPreferences);

// Synced recent search history
userData.get("/searches", listRecentSearches);
userData.post("/searches", addRecentSearch);
userData.delete("/searches", clearAllRecentSearches);
userData.delete("/searches/:query", deleteRecentSearch);

// Synced activity tracking
userData.get("/activity", listActivity);
userData.post("/activity", postActivity);

export default userData;
