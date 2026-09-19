import { Hono } from "hono";
import { cors } from "hono/cors";

import authRoutes from "./routes/auth.routes";
import userRoutes from "./routes/user.routes";
import recentRoutes from "./routes/recent.routes";
import likeRoutes from "./routes/like.routes";
import libraryRoutes from "./routes/library.routes";
import lastPlayed from "./routes/lastPlayed";
import roomRoutes from "./routes/room.routes";

export { RoomDurableObject } from "./durable/RoomDurableObject";

const app = new Hono();

app.use(
  "*",
  cors({
    origin: [
      "http://localhost:5173",
      "https://spodcast.me",
      "https://spodcastv2.vercel.app",
      "https://www.spodcast.me"
    ],
    allowMethods: ["GET", "POST", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
  })
);

app.route("/api/auth", authRoutes);

app.route("/api/user", userRoutes);

app.route("/api/recent", recentRoutes);

app.route("/api/likes", likeRoutes);

app.route("/api/library", libraryRoutes);

app.route("/api/last-played", lastPlayed);

app.route("/api/room", roomRoutes);

app.get("/", (c) => {
  return c.json({
    success: true,
    message: "Worker Running 🚀",
  });
});

export default app;