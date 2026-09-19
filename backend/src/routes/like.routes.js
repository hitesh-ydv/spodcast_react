import { Hono } from "hono";

import { authMiddleware } from "../middleware/auth";

import {
  addLike,
  getLikes,
  removeLike,
  clearLikes,
} from "../controllers/like.controller";

const like = new Hono();

like.use("*", authMiddleware);

like.post("/", addLike);

like.get("/", getLikes);

like.delete("/", clearLikes);

// DELETE /api/likes/:songId
like.delete("/:songId", removeLike);

export default like;