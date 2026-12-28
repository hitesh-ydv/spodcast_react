import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { WebSocketServer } from "ws";

import authRoutes from "./src/routes/auth.routes.js";
import userRoutes from "./src/routes/user.routes.js";
import recentRoutes from "./src/routes/recent.routes.js";
import likeRoutes from "./src/routes/like.routes.js";
import libraryRoutes from "./src/routes/library.routes.js";
import lastPlayed from "./src/routes/lastPlayed.js";
import roomRoutes from "./src/routes/room.routes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 8787);
const DATABASE_PATH = path.resolve(
  __dirname,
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
const sqlite = new DatabaseSync(DATABASE_PATH);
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
  const sql = readFileSync(path.join(__dirname, "database", file), "utf8");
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
    return createBoundStatement(sqlite.prepare(sql), []);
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
      sessions: new Map(), // WebSocket -> { userId, name, avatar, joinedAt }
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
    if (ws !== excludeWs && ws.readyState === ws.OPEN) {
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
    message: "Spodcast Backend Running (Node + SQLite)",
  });
});

// ---------------------------------------------------------------------------
// Node HTTP + WebSocket server
// ---------------------------------------------------------------------------
const wss = new WebSocketServer({ noServer: true });

wss.on("connection", (ws, _req, { roomId, session }) => {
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

  ws.on("message", (raw) => {
    try {
      const data = JSON.parse(raw.toString("utf8"));
      handleRoomMessage(room, ws, session, data);
    } catch (err) {
      console.error("Invalid WebSocket message payload:", err);
    }
  });

  const cleanup = () => {
    if (!room.sessions.has(ws)) return;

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
  };

  ws.on("close", cleanup);
  ws.on("error", cleanup);
});

const server = serve(
  {
    fetch: app.fetch,
    hostname: HOST,
    port: PORT,
  },
  (info) => {
    console.log(`[backend] Listening on http://${info.address}:${info.port}`);
    console.log(`[backend] SQLite DB: ${DATABASE_PATH}`);
    console.log(`[backend] Allowed CORS origins: ${allowedOrigins.join(", ")}`);
  }
);

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const wsMatch = url.pathname.match(/^\/api\/room\/([^/]+)\/ws$/);

  if (!wsMatch) {
    socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
    socket.destroy();
    return;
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

  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req, { roomId, session });
  });
});

function shutdown() {
  wss.close();
  server.close(() => {
    sqlite.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
