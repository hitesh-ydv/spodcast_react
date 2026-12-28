import { Database } from "bun:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Hono } from "hono";
import { cors } from "hono/cors";

import authRoutes from "./src/routes/auth.routes";
import userRoutes from "./src/routes/user.routes";
import recentRoutes from "./src/routes/recent.routes";
import likeRoutes from "./src/routes/like.routes";
import libraryRoutes from "./src/routes/library.routes";
import lastPlayed from "./src/routes/lastPlayed";
import roomRoutes from "./src/routes/room.routes";

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 8787);
const DATABASE_PATH = path.resolve(
  import.meta.dir,
  process.env.DATABASE_PATH || "./data/music.db"
);

const DEFAULT_ORIGINS = [
  "http://localhost:5173",
  "https://spodcast.me",
  "https://www.spodcast.me",
  "https://spodcastv2.vercel.app",
];

const extraOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const allowedOrigins = Array.from(new Set([...DEFAULT_ORIGINS, ...extraOrigins]));

if (!process.env.GOOGLE_CLIENT_ID || !process.env.JWT_SECRET) {
  console.warn(
    "[backend] WARNING: GOOGLE_CLIENT_ID or JWT_SECRET is not set. Auth routes will fail until configured in .env."
  );
}

// ---------------------------------------------------------------------------
// SQLite initialization + minimal Cloudflare D1 compatibility adapter
// ---------------------------------------------------------------------------
mkdirSync(path.dirname(DATABASE_PATH), { recursive: true });
const sqlite = new Database(DATABASE_PATH, { create: true });
sqlite.exec("PRAGMA journal_mode = WAL;");
sqlite.exec("PRAGMA foreign_keys = ON;");

const schemaFiles = [
  "schema.sql",
  "library.sql",
  "liked_songs.sql",
  "recent_played.sql",
  "last_played.sql",
];

for (const file of schemaFiles) {
  const sql = readFileSync(path.join(import.meta.dir, "database", file), "utf8");
  sqlite.exec(sql);
}

function normalizeParams(params) {
  return params.map((p) => (p === undefined ? null : p));
}

function createBoundStatement(stmt, params) {
  const bound = normalizeParams(params);
  return {
    bind(...nextParams) {
      return createBoundStatement(stmt, nextParams);
    },
    async first(colName) {
      const row = stmt.get(...bound) ?? null;
      if (row && colName) return row[colName] ?? null;
      return row;
    },
    async all() {
      const results = stmt.all(...bound);
      return { success: true, results, meta: {} };
    },
    async run() {
      const info = stmt.run(...bound);
      return {
        success: true,
        results: [],
        meta: {
          changes: info.changes,
          last_row_id: Number(info.lastInsertRowid),
        },
      };
    },
  };
}

const d1Db = {
  prepare(sql) {
    return createBoundStatement(sqlite.query(sql), []);
  },
  async exec(sql) {
    sqlite.exec(sql);
    return { count: 1, duration: 0 };
  },
};

// ---------------------------------------------------------------------------
// In-memory Room Manager (mirrors src/durable/RoomDurableObject.js)
// ---------------------------------------------------------------------------
const rooms = new Map();

function getOrCreateRoom(roomId) {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      sessions: new Map(), // ServerWebSocket -> { userId, name, avatar, joinedAt }
      roomState: {
        songId: null,
        songData: null,
        playlist: [],
        isPlaying: false,
        currentTime: 0,
        updatedAt: Date.now(),
        lastActionBy: null,
      },
    };
    rooms.set(roomId, room);
  }
  return room;
}

function getComputedTime(room) {
  if (!room.roomState.isPlaying) {
    return room.roomState.currentTime;
  }
  const elapsedSeconds = (Date.now() - room.roomState.updatedAt) / 1000;
  return room.roomState.currentTime + Math.max(0, elapsedSeconds);
}

function getComputedState(room) {
  return {
    ...room.roomState,
    currentTime: getComputedTime(room),
    serverTime: Date.now(),
  };
}

function getParticipants(room) {
  return Array.from(room.sessions.values());
}

function broadcast(room, message, excludeWs = null) {
  const raw = typeof message === "string" ? message : JSON.stringify(message);
  for (const [ws] of room.sessions) {
    if (ws !== excludeWs) {
      try {
        ws.send(raw);
      } catch (err) {
        console.error("Failed to send to WebSocket client:", err);
      }
    }
  }
}

function broadcastParticipants(room) {
  const participants = getParticipants(room);
  broadcast(room, {
    type: "PARTICIPANTS_UPDATE",
    payload: {
      participants,
      count: participants.length,
    },
  });
}

function handleRoomMessage(room, senderWs, sender, data) {
  const { type, payload = {} } = data || {};

  switch (type) {
    case "PLAY": {
      const { songId, songData, playlist, currentTime = 0 } = payload;
      room.roomState = {
        songId,
        songData: songData || null,
        playlist: Array.isArray(playlist) ? playlist : room.roomState.playlist,
        isPlaying: true,
        currentTime,
        updatedAt: Date.now(),
        lastActionBy: sender.name,
      };
      broadcast(
        room,
        {
          type: "PLAY",
          payload: {
            songId,
            songData: room.roomState.songData,
            playlist: room.roomState.playlist,
            currentTime,
            timestamp: Date.now(),
          },
          sender,
        },
        senderWs
      );
      break;
    }

    case "PAUSE": {
      const currentTime =
        payload.currentTime !== undefined ? payload.currentTime : getComputedTime(room);
      room.roomState.isPlaying = false;
      room.roomState.currentTime = currentTime;
      room.roomState.updatedAt = Date.now();
      room.roomState.lastActionBy = sender.name;
      broadcast(
        room,
        {
          type: "PAUSE",
          payload: { currentTime, timestamp: Date.now() },
          sender,
        },
        senderWs
      );
      break;
    }

    case "RESUME": {
      const currentTime =
        payload.currentTime !== undefined ? payload.currentTime : room.roomState.currentTime;
      room.roomState.isPlaying = true;
      room.roomState.currentTime = currentTime;
      room.roomState.updatedAt = Date.now();
      room.roomState.lastActionBy = sender.name;
      broadcast(
        room,
        {
          type: "RESUME",
          payload: { currentTime, timestamp: Date.now() },
          sender,
        },
        senderWs
      );
      break;
    }

    case "SEEK": {
      const { currentTime = 0 } = payload;
      room.roomState.currentTime = currentTime;
      room.roomState.updatedAt = Date.now();
      room.roomState.lastActionBy = sender.name;
      broadcast(
        room,
        {
          type: "SEEK",
          payload: { currentTime, timestamp: Date.now() },
          sender,
        },
        senderWs
      );
      break;
    }

    case "REQUEST_SYNC": {
      senderWs.send(
        JSON.stringify({
          type: "SYNC_STATE",
          payload: getComputedState(room),
        })
      );
      break;
    }

    case "REACTION": {
      broadcast(room, {
        type: "REACTION",
        payload: {
          emoji: payload.emoji,
          sender,
        },
      });
      break;
    }

    default:
      console.warn("Unknown WebSocket message type:", type);
  }
}

// Stub matching c.env.ROOM_DO for HTTP endpoints (e.g. GET /api/room/:roomId)
const roomDoNamespace = {
  idFromName(name) {
    return name;
  },
  get(roomId) {
    return {
      async fetch() {
        const room = rooms.get(roomId);
        const state = room
          ? getComputedState(room)
          : {
              songId: null,
              songData: null,
              playlist: [],
              isPlaying: false,
              currentTime: 0,
              updatedAt: Date.now(),
              lastActionBy: null,
              serverTime: Date.now(),
            };
        const participants = room ? getParticipants(room) : [];
        return new Response(
          JSON.stringify({
            success: true,
            roomState: state,
            participantCount: participants.length,
            participants,
          }),
          { headers: { "Content-Type": "application/json" } }
        );
      },
    };
  },
};

// ---------------------------------------------------------------------------
// Hono application (mounts all existing routes unchanged)
// ---------------------------------------------------------------------------
const app = new Hono();

app.use("*", async (c, next) => {
  c.env = {
    ...c.env,
    music_db: d1Db,
    ROOM_DO: roomDoNamespace,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    JWT_SECRET: process.env.JWT_SECRET,
  };
  await next();
});

app.use(
  "*",
  cors({
    origin: allowedOrigins,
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
    message: "Spodcast Backend Running (Bun + SQLite)",
  });
});

// ---------------------------------------------------------------------------
// Bun HTTP + WebSocket server
// ---------------------------------------------------------------------------
const server = Bun.serve({
  hostname: HOST,
  port: PORT,
  fetch(req, srv) {
    const url = new URL(req.url);
    const wsMatch = url.pathname.match(/^\/api\/room\/([^/]+)\/ws$/);

    if (wsMatch) {
      if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") {
        return new Response("Expected Upgrade: websocket", { status: 426 });
      }

      const roomId = decodeURIComponent(wsMatch[1]).toUpperCase();
      const session = {
        userId:
          url.searchParams.get("userId") ||
          `user_${Math.random().toString(36).slice(2, 8)}`,
        name: url.searchParams.get("userName") || "Music Lover",
        avatar: url.searchParams.get("userAvatar") || "",
        joinedAt: Date.now(),
      };

      const upgraded = srv.upgrade(req, { data: { roomId, session } });
      if (upgraded) return undefined;
      return new Response("WebSocket upgrade failed", { status: 400 });
    }

    return app.fetch(req);
  },
  websocket: {
    open(ws) {
      const { roomId, session } = ws.data;
      const room = getOrCreateRoom(roomId);
      room.sessions.set(ws, session);

      ws.send(
        JSON.stringify({
          type: "INIT_ROOM",
          payload: {
            roomState: getComputedState(room),
            participants: getParticipants(room),
            yourSession: session,
          },
        })
      );

      broadcast(
        room,
        {
          type: "USER_JOINED",
          payload: {
            user: session,
            participants: getParticipants(room),
          },
        },
        ws
      );
    },
    message(ws, raw) {
      const { roomId, session } = ws.data;
      const room = rooms.get(roomId);
      if (!room) return;

      try {
        const text = typeof raw === "string" ? raw : Buffer.from(raw).toString("utf8");
        const data = JSON.parse(text);
        handleRoomMessage(room, ws, session, data);
      } catch (err) {
        console.error("Invalid WebSocket message payload:", err);
      }
    },
    close(ws) {
      const { roomId } = ws.data;
      const room = rooms.get(roomId);
      if (!room || !room.sessions.has(ws)) return;

      const departingUser = room.sessions.get(ws);
      room.sessions.delete(ws);

      if (room.sessions.size === 0) {
        rooms.delete(roomId);
        return;
      }

      broadcastParticipants(room);
      broadcast(room, {
        type: "USER_LEFT",
        payload: {
          user: departingUser,
        },
      });
    },
  },
});

console.log(`[backend] Listening on http://${server.hostname}:${server.port}`);
console.log(`[backend] SQLite DB: ${DATABASE_PATH}`);
console.log(`[backend] Allowed CORS origins: ${allowedOrigins.join(", ")}`);

function shutdown() {
  server.stop();
  sqlite.close();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
