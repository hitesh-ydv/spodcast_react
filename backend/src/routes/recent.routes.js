import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth.js";

import {
  addRecent,
  getRecent,
  clearRecent,
  deleteRecent
} from "../controllers/recent.controller.js";

const recent = new Hono();

// Protect all routes
recent.use("*", authMiddleware);

// POST /api/recent
recent.post("/", addRecent);

// GET /api/recent
recent.get("/", getRecent);

// DELETE /api/recent (clear all)
recent.delete("/", clearRecent);

// DELETE /api/recent/song/123
recent.delete("/:itemType/:itemId", deleteRecent);

export default recent;