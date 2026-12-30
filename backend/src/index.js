import { Hono } from "hono";
import { cors } from "hono/cors";

import authRoutes from "./routes/auth.routes.js";
import userRoutes from "./routes/user.routes.js";
import recentRoutes from "./routes/recent.routes.js";
import likeRoutes from "./routes/like.routes.js";
import libraryRoutes from "./routes/library.routes.js";
import lastPlayed from "./routes/lastPlayed.js";
import roomRoutes from "./routes/room.routes.js";
import quickPicksRoutes from "./routes/quickPicks.routes.js";
import recommendationRoutes from "./routes/recommendation.routes.js";
import userDataRoutes from "./routes/userData.routes.js";
import userPlaylistsRoutes from "./routes/userPlaylists.routes.js";
import blendRoutes from "./routes/blend.routes.js";
import chatRoutes from "./routes/chat.routes.js";
import { allowedOrigins } from "./config/cors.js";

export { RoomDurableObject } from "./durable/RoomDurableObject.js";

const app = new Hono();

app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
});

app.use(
  "*",
  cors({
    origin: allowedOrigins,
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    maxAge: 86400,
  })
);

app.route("/api/auth", authRoutes);
app.route("/api/user", userRoutes);
app.route("/api/recent", recentRoutes);
app.route("/api/likes", likeRoutes);
app.route("/api/library", libraryRoutes);
app.route("/api/last-played", lastPlayed);
app.route("/api/room", roomRoutes);
app.route("/api/quick-picks", quickPicksRoutes);
app.route("/api/recommendations", recommendationRoutes);
app.route("/api/user-data", userDataRoutes);
app.route("/api/user-playlists", userPlaylistsRoutes);
app.route("/api/blend", blendRoutes);
app.route("/api/chat", chatRoutes);
app.all("/api/dm/*", (c) =>
  c.json({ success: false, message: "Chat service runs on VPS Node runtime" }, 503)
);

app.get("/health", (c) => {
  return c.json({
    success: true,
    status: "ok",
    runtime: "cloudflare-workers",
  });
});

app.get("/", (c) => {
  return c.json({
    success: true,
    message: "Worker Running 🚀",
  });
});

app.notFound((c) => {
  return c.json({ success: false, message: "Route not found" }, 404);
});

app.onError((err, c) => {
  console.error("Unhandled worker error:", err);
  return c.json({ success: false, message: "Internal server error" }, 500);
});

export default app;
