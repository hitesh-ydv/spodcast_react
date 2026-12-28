import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth.js";

import {
  saveLastSong,
  getLastSong,
} from "../controllers/lastPlayedController.js";

const lastPlayed = new Hono();

lastPlayed.use("*", authMiddleware);

lastPlayed.post("/", saveLastSong);
lastPlayed.get("/", getLastSong);

export default lastPlayed;