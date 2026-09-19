import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth";

import {
  saveLastSong,
  getLastSong,
} from "../controllers/lastPlayedController";

const lastPlayed = new Hono();

lastPlayed.use("*", authMiddleware);

lastPlayed.post("/", saveLastSong);
lastPlayed.get("/", getLastSong);

export default lastPlayed;