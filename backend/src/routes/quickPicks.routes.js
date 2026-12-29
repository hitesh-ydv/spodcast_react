import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth.js";
import {
  getQuickPicks,
  saveQuickPick,
  togglePinQuickPick,
  deleteQuickPick,
  clearQuickPicks,
} from "../controllers/quickPicks.controller.js";

const quickPicks = new Hono();

// Protect all routes
quickPicks.use("*", authMiddleware);

// GET /api/quick-picks?limit=8
quickPicks.get("/", getQuickPicks);

// POST /api/quick-picks (record play or upsert+pin)
quickPicks.post("/", saveQuickPick);

// PATCH /api/quick-picks/:itemType/:itemId/pin
quickPicks.patch("/:itemType/:itemId/pin", togglePinQuickPick);

// DELETE /api/quick-picks (clear unpinned; ?includePinned=true clears all)
quickPicks.delete("/", clearQuickPicks);

// DELETE /api/quick-picks/:itemType/:itemId
quickPicks.delete("/:itemType/:itemId", deleteQuickPick);

export default quickPicks;
