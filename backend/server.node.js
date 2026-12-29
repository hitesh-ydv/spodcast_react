import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { cors } from "hono/cors";
import { WebSocketServer } from "ws";

import authRoutes from "./src/routes/auth.routes.js";
import userRoutes from "./src/routes/user.routes.js";
import recentRoutes from "./src/routes/recent.routes.js";
import likeRoutes from "./src/routes/like.routes.js";
import libraryRoutes from "./src/routes/library.routes.js";
import lastPlayed from "./src/routes/lastPlayed.js";
import roomRoutes from "./src/routes/room.routes.js";
import quickPicksRoutes from "./src/routes/quickPicks.routes.js";
import recommendationRoutes from "./src/routes/recommendation.routes.js";
import userDataRoutes from "./src/routes/userData.routes.js";
import userPlaylistsRoutes from "./src/routes/userPlaylists.routes.js";
import { allowedOrigins as baseAllowedOrigins } from "./src/config/cors.js";
import { isValidRoomCode } from "./src/utils/response.js";
import { createD1HttpClient } from "./src/utils/d1Http.js";
import { generatePublicId } from "./src/repositories/user.repository.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 8787);
const DATABASE_PATH = path.resolve(
  __dirname,
  process.env.DATABASE_PATH || "./data/music.db"
);
const MAX_PLAYLIST_ITEMS = 200;
const MAX_CACHED_STATEMENTS = 128;
const WS_HEARTBEAT_MS = 30000;
const WS_MAX_PAYLOAD_BYTES = 64 * 1024;

const extraOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const allowedOrigins = Array.from(
  new Set([...baseAllowedOrigins, ...extraOrigins])
);

if (!process.env.GOOGLE_CLIENT_ID || !process.env.JWT_SECRET) {
  console.warn(
    "[backend] WARNING: GOOGLE_CLIENT_ID or JWT_SECRET is not set. Auth routes will fail until configured in .env."
  );
}

// ---------------------------------------------------------------------------
// Database initialization: Remote Cloudflare D1 (HTTP API) OR Local SQLite
// ---------------------------------------------------------------------------
const cfAccountId = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
const cfDatabaseId = (process.env.CLOUDFLARE_D1_DATABASE_ID || "").trim();
const cfApiToken = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
const wantD1 =
  process.env.USE_D1 === "true" ||
  Boolean(cfAccountId && cfDatabaseId && cfApiToken);

let sqlite = null;
const stmtCache = new Map();
let dbMode = "node-sqlite";
let d1Db;

function normalizeParams(params) {
  return params.map((p) => (p === undefined ? null : p));
}

if (wantD1) {
  if (!cfAccountId || !cfDatabaseId || !cfApiToken) {
    throw new Error(
      "[backend] USE_D1=true requires CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID, and CLOUDFLARE_API_TOKEN in .env"
    );
  }
  d1Db = createD1HttpClient({
    accountId: cfAccountId,
    databaseId: cfDatabaseId,
    apiToken: cfApiToken,
  });
  dbMode = "node-d1";
} else {
  mkdirSync(path.dirname(DATABASE_PATH), { recursive: true });
  sqlite = new DatabaseSync(DATABASE_PATH);
  sqlite.exec("PRAGMA journal_mode = WAL;");
  sqlite.exec("PRAGMA synchronous = NORMAL;");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec("PRAGMA busy_timeout = 5000;");
  sqlite.exec("PRAGMA cache_size = -16000;");
  sqlite.exec("PRAGMA temp_store = MEMORY;");

  const schemaFiles = [
    "schema.sql",
    "library.sql",
    "liked_songs.sql",
    "recent_played.sql",
    "last_played.sql",
    "quick_picks.sql",
    "recommendations.sql",
    "user_data.sql",
    "user_playlists.sql",
  ];

  for (const file of schemaFiles) {
    const sql = readFileSync(path.join(__dirname, "database", file), "utf8");
    sqlite.exec(sql);
  }

  // Keep existing SQLite databases compatible with recent.repository.js
  const recentCols = sqlite.prepare("PRAGMA table_info(recent_played)").all();
  if (!recentCols.some((col) => col.name === "artists")) {
    sqlite.exec("ALTER TABLE recent_played ADD COLUMN artists TEXT DEFAULT ''");
  }

  // Keep existing SQLite users table compatible with Dual-ID schema
  const userCols = new Set(
    sqlite.prepare("PRAGMA table_info(users)").all().map((col) => col.name)
  );
  if (!userCols.has("public_id")) {
    sqlite.exec("ALTER TABLE users ADD COLUMN public_id TEXT");
  }
  if (!userCols.has("role")) {
    sqlite.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
  }
  if (!userCols.has("status")) {
    sqlite.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'");
  }
  if (!userCols.has("token_version")) {
    sqlite.exec("ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1");
  }
  if (!userCols.has("updated_at")) {
    sqlite.exec("ALTER TABLE users ADD COLUMN updated_at INTEGER");
  }
  if (!userCols.has("last_login_at")) {
    sqlite.exec("ALTER TABLE users ADD COLUMN last_login_at INTEGER");
  }
  sqlite.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_public_id ON users(public_id)");

  const missingPublicIds = sqlite
    .prepare("SELECT id FROM users WHERE public_id IS NULL OR public_id = ''")
    .all();
  if (missingPublicIds.length > 0) {
    const assignPublicId = sqlite.prepare("UPDATE users SET public_id = ? WHERE id = ?");
    for (const row of missingPublicIds) {
      assignPublicId.run(generatePublicId(), row.id);
    }
  }

  const getPreparedStatement = (sql) => {
    let stmt = stmtCache.get(sql);
    if (stmt) {
      stmtCache.delete(sql);
      stmtCache.set(sql, stmt);
      return stmt;
    }
    stmt = sqlite.prepare(sql);
    if (stmtCache.size >= MAX_CACHED_STATEMENTS) {
      const oldestKey = stmtCache.keys().next().value;
      stmtCache.delete(oldestKey);
    }
    stmtCache.set(sql, stmt);
    return stmt;
  };

  const createBoundStatement = (stmt, params) => {
    const bound = normalizeParams(params);
    return {
      _stmt: stmt,
      _bound: bound,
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
  };

  d1Db = {
    prepare(sql) {
      return createBoundStatement(getPreparedStatement(sql), []);
    },
    async batch(statements) {
      const results = [];
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        for (const s of statements) {
          const info = s._stmt.run(...s._bound);
          results.push({
            success: true,
            results: [],
            meta: {
              changes: info.changes,
              last_row_id: Number(info.lastInsertRowid),
            },
          });
        }
        sqlite.exec("COMMIT");
        return results;
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
    },
    async exec(sql) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
  };
}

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

function broadcast(room, roomId, message, excludeWs = null) {
  const raw = typeof message === "string" ? message : JSON.stringify(message);
  let pruned = false;

  for (const [ws] of room.sessions) {
    if (ws === excludeWs) continue;
    if (ws.readyState !== ws.OPEN) {
      room.sessions.delete(ws);
      pruned = true;
      continue;
    }
    try {
      ws.send(raw);
    } catch {
      room.sessions.delete(ws);
      pruned = true;
    }
  }

  if (room.sessions.size === 0) {
    rooms.delete(roomId);
    return;
  }

  if (pruned) {
    const participants = getParticipants(room);
    const updateMsg = JSON.stringify({
      type: "PARTICIPANTS_UPDATE",
      payload: { participants, count: participants.length },
    });
    for (const [ws] of room.sessions) {
      if (ws.readyState === ws.OPEN) {
        try {
          ws.send(updateMsg);
        } catch {
          room.sessions.delete(ws);
        }
      }
    }
  }
}

function broadcastParticipants(room, roomId) {
  const participants = getParticipants(room);
  broadcast(room, roomId, {
    type: "PARTICIPANTS_UPDATE",
    payload: {
      participants,
      count: participants.length,
    },
  });
}

function handleRoomMessage(room, roomId, senderWs, sender, data) {
  const { type, payload = {} } = data || {};
  const now = Date.now();

  switch (type) {
    case "PLAY": {
      const { songId, songData, playlist, currentTime = 0 } = payload;
      room.roomState = {
        songId: songId ?? null,
        songData: songData || null,
        playlist: Array.isArray(playlist)
          ? playlist.slice(0, MAX_PLAYLIST_ITEMS)
          : room.roomState.playlist,
        isPlaying: true,
        currentTime: Number.isFinite(Number(currentTime)) ? Number(currentTime) : 0,
        updatedAt: now,
        lastActionBy: sender.name,
      };
      broadcast(
        room,
        roomId,
        {
          type: "PLAY",
          payload: {
            songId: room.roomState.songId,
            songData: room.roomState.songData,
            playlist: room.roomState.playlist,
            currentTime: room.roomState.currentTime,
            timestamp: now,
          },
          sender,
        },
        senderWs
      );
      break;
    }

    case "PAUSE": {
      const currentTime =
        payload.currentTime !== undefined && Number.isFinite(Number(payload.currentTime))
          ? Number(payload.currentTime)
          : getComputedTime(room);
      room.roomState.isPlaying = false;
      room.roomState.currentTime = currentTime;
      room.roomState.updatedAt = now;
      room.roomState.lastActionBy = sender.name;
      broadcast(
        room,
        roomId,
        {
          type: "PAUSE",
          payload: { currentTime, timestamp: now },
          sender,
        },
        senderWs
      );
      break;
    }

    case "RESUME": {
      const currentTime =
        payload.currentTime !== undefined && Number.isFinite(Number(payload.currentTime))
          ? Number(payload.currentTime)
          : room.roomState.currentTime;
      room.roomState.isPlaying = true;
      room.roomState.currentTime = currentTime;
      room.roomState.updatedAt = now;
      room.roomState.lastActionBy = sender.name;
      broadcast(
        room,
        roomId,
        {
          type: "RESUME",
          payload: { currentTime, timestamp: now },
          sender,
        },
        senderWs
      );
      break;
    }

    case "SEEK": {
      const currentTime = Number.isFinite(Number(payload.currentTime))
        ? Math.max(0, Number(payload.currentTime))
        : 0;
      room.roomState.currentTime = currentTime;
      room.roomState.updatedAt = now;
      room.roomState.lastActionBy = sender.name;
      broadcast(
        room,
        roomId,
        {
          type: "SEEK",
          payload: { currentTime, timestamp: now },
          sender,
        },
        senderWs
      );
      break;
    }

    case "REQUEST_SYNC": {
      if (senderWs.readyState === senderWs.OPEN) {
        senderWs.send(
          JSON.stringify({
            type: "SYNC_STATE",
            payload: getComputedState(room),
          })
        );
      }
      break;
    }

    case "REACTION": {
      const emoji = String(payload.emoji || "").slice(0, 16);
      if (!emoji) break;
      broadcast(room, roomId, {
        type: "REACTION",
        payload: { emoji, sender },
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
// Hono application
// ---------------------------------------------------------------------------
const app = new Hono();

app.use("*", compress());

app.use("*", async (c, next) => {
  c.env = {
    ...c.env,
    RUNTIME: "node",
    music_db: d1Db,
    ROOM_DO: roomDoNamespace,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    JWT_SECRET: process.env.JWT_SECRET,
    MUSIC_API_URL: process.env.MUSIC_API_URL,
  };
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

app.get("/health", async (c) => {
  try {
    await d1Db.prepare("SELECT 1 AS ok").first();
    return c.json({
      success: true,
      status: "ok",
      runtime: dbMode,
      uptimeSec: Math.round(process.uptime()),
      activeRooms: rooms.size,
      cachedStatements: stmtCache.size,
    });
  } catch (err) {
    return c.json(
      { success: false, status: "error", message: err?.message },
      503
    );
  }
});

app.get("/", (c) => {
  return c.json({
    success: true,
    message:
      dbMode === "node-d1"
        ? "Spodcast Backend Running (Node + Cloudflare D1)"
        : "Spodcast Backend Running (Node + SQLite)",
  });
});

app.notFound((c) => {
  return c.json({ success: false, message: "Route not found" }, 404);
});

app.onError((err, c) => {
  console.error("Unhandled backend error:", err);
  return c.json({ success: false, message: "Internal server error" }, 500);
});

// ---------------------------------------------------------------------------
// Node HTTP + WebSocket server (with heartbeat + payload cap)
// ---------------------------------------------------------------------------
const wss = new WebSocketServer({
  noServer: true,
  maxPayload: WS_MAX_PAYLOAD_BYTES,
});

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, WS_HEARTBEAT_MS);
heartbeat.unref();

wss.on("connection", (ws, _req, { roomId, session }) => {
  ws.isAlive = true;
  ws.on("pong", () => {
    ws.isAlive = true;
  });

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
    roomId,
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
      if (!data || typeof data !== "object") return;
      handleRoomMessage(room, roomId, ws, session, data);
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

    broadcastParticipants(room, roomId);
    broadcast(room, roomId, {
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
    if (dbMode === "node-d1") {
      console.log(`[backend] Database: Cloudflare D1 (${cfDatabaseId})`);
    } else {
      console.log(`[backend] SQLite DB: ${DATABASE_PATH}`);
    }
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
  if (!isValidRoomCode(roomId)) {
    socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
    socket.destroy();
    return;
  }

  const session = {
    userId:
      (url.searchParams.get("userId") || "").slice(0, 64) ||
      `user_${Math.random().toString(36).slice(2, 8)}`,
    name: (url.searchParams.get("userName") || "Music Lover").slice(0, 64),
    avatar: (url.searchParams.get("userAvatar") || "").slice(0, 512),
    joinedAt: Date.now(),
  };

  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req, { roomId, session });
  });
});

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(heartbeat);
  for (const ws of wss.clients) {
    ws.terminate();
  }
  wss.close();
  server.close(() => {
    stmtCache.clear();
    if (sqlite) sqlite.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
