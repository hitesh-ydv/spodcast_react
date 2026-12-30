import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { cors } from "hono/cors";
import { WebSocketServer } from "ws";
import { jwtVerify } from "jose";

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
import blendRoutes from "./src/routes/blend.routes.js";
import dmRoutes from "./src/routes/dm.routes.js";
import chatRoutes from "./src/routes/chat.routes.js";
import { allowedOrigins as baseAllowedOrigins } from "./src/config/cors.js";
import { isValidRoomCode } from "./src/utils/response.js";
import { createD1HttpClient } from "./src/utils/d1Http.js";
import { getJwtKey } from "./src/utils/jwt.js";
import { closeChatDb, initChatDb } from "./src/utils/chatDb.js";
import {
  broadcastToAllDmUsers,
  getAllNowPlaying,
  getOnlineUserIds,
  registerDmSocket,
  sendToUser,
  setUserNowPlaying,
  unregisterDmSocket,
} from "./src/utils/dmHub.js";
import { findByPublicId, generatePublicId } from "./src/repositories/user.repository.js";
import { getChatProfile } from "./src/repositories/dm.repository.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
initChatDb(__dirname);

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 8787);
const DATABASE_PATH = path.resolve(
  __dirname,
  process.env.DATABASE_PATH || "./data/music.db"
);
const MAX_PLAYLIST_ITEMS = 200;
const MAX_QUEUE_ITEMS = 50;
const MAX_CHAT_ITEMS = 60;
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
    "blends.sql",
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

  // Keep existing SQLite user_preferences compatible with synced Audio Lab prefs
  const prefCols = new Set(
    sqlite.prepare("PRAGMA table_info(user_preferences)").all().map((c) => c.name)
  );
  if (!prefCols.has("audio_lab_json")) {
    sqlite.exec("ALTER TABLE user_preferences ADD COLUMN audio_lab_json TEXT DEFAULT NULL");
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

function sanitizeRoomSong(raw, sender) {
  const id = String(raw?.id || raw?.song_id || "").trim().slice(0, 128);
  if (!id) return null;
  return {
    id,
    name: String(raw?.name || raw?.title || "Untitled").trim().slice(0, 180),
    artists: String(raw?.artists || "").trim().slice(0, 200),
    image: String(raw?.image || "").trim().slice(0, 600),
    duration: Number.isFinite(Number(raw?.duration)) ? Number(raw.duration) : 0,
    addedBy: sender.name,
    addedById: sender.userId,
    addedAt: Date.now(),
    votes: [sender.userId],
  };
}

function sortRoomQueue(queue) {
  return [...queue].sort((a, b) => {
    const vDiff = (b.votes?.length || 0) - (a.votes?.length || 0);
    if (vDiff !== 0) return vDiff;
    return (a.addedAt || 0) - (b.addedAt || 0);
  });
}

function getOrCreateRoom(roomId) {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      sessions: new Map(), // WebSocket -> { userId, name, avatar, joinedAt }
      hostUserId: null,
      controlMode: "everyone", // "everyone" | "host"
      queue: [],
      chat: [],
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

function ensureRoomHost(room) {
  const participants = getParticipants(room);
  if (!participants.length) {
    room.hostUserId = null;
    return null;
  }
  if (!participants.some((p) => p.userId === room.hostUserId)) {
    participants.sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
    room.hostUserId = participants[0].userId;
    return participants[0];
  }
  return null;
}

function canControlRoom(room, sender) {
  if (room.controlMode !== "host") return true;
  return sender.userId === room.hostUserId;
}

function appendRoomChat(room, roomId, entry) {
  room.chat = [...room.chat.slice(-(MAX_CHAT_ITEMS - 1)), entry];
  broadcast(room, roomId, { type: "CHAT_MESSAGE", payload: entry });
}

function emitRoomSystemChat(room, roomId, text) {
  appendRoomChat(room, roomId, {
    id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type: "system",
    text: String(text || "").slice(0, 200),
    ts: Date.now(),
  });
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
    hostUserId: room.hostUserId,
    controlMode: room.controlMode,
    queue: room.queue,
    chat: room.chat,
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
    const nextHost = ensureRoomHost(room);
    const participants = getParticipants(room);
    const updateMsg = JSON.stringify({
      type: "PARTICIPANTS_UPDATE",
      payload: { participants, count: participants.length, hostUserId: room.hostUserId },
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
    if (nextHost) {
      broadcast(room, roomId, {
        type: "HOST_UPDATED",
        payload: { hostUserId: room.hostUserId, hostName: nextHost.name },
      });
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
      hostUserId: room.hostUserId,
    },
  });
}

function handleRoomMessage(room, roomId, senderWs, sender, data) {
  const { type, payload = {} } = data || {};
  const now = Date.now();

  switch (type) {
    case "PING": {
      if (senderWs.readyState === senderWs.OPEN) {
        senderWs.send(
          JSON.stringify({
            type: "PONG",
            payload: { clientTs: payload.clientTs || now, serverTime: now },
          })
        );
      }
      break;
    }

    case "PLAY": {
      if (!canControlRoom(room, sender)) {
        senderWs.send(
          JSON.stringify({
            type: "ERROR",
            payload: { code: "HOST_ONLY", message: "Only the host can control playback" },
          })
        );
        break;
      }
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
      if (songData?.name) {
        emitRoomSystemChat(room, roomId, `${sender.name} played "${songData.name}"`);
      }
      break;
    }

    case "PAUSE": {
      if (!canControlRoom(room, sender)) break;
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
      if (!canControlRoom(room, sender)) break;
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
      if (!canControlRoom(room, sender)) break;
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

    case "QUEUE_ADD": {
      const song = sanitizeRoomSong(payload.song, sender);
      if (!song) break;
      if (room.queue.some((q) => q.id === song.id)) break;
      if (room.queue.length >= MAX_QUEUE_ITEMS) break;
      room.queue = sortRoomQueue([...room.queue, song]);
      broadcast(room, roomId, { type: "QUEUE_UPDATE", payload: { queue: room.queue } });
      emitRoomSystemChat(room, roomId, `${sender.name} queued "${song.name}"`);
      break;
    }

    case "QUEUE_VOTE": {
      const songId = String(payload.songId || "").trim();
      if (!songId) break;
      room.queue = sortRoomQueue(
        room.queue.map((item) => {
          if (item.id !== songId) return item;
          const votes = new Set(item.votes || []);
          if (votes.has(sender.userId)) votes.delete(sender.userId);
          else votes.add(sender.userId);
          return { ...item, votes: Array.from(votes) };
        })
      );
      broadcast(room, roomId, { type: "QUEUE_UPDATE", payload: { queue: room.queue } });
      break;
    }

    case "QUEUE_REMOVE": {
      const songId = String(payload.songId || "").trim();
      if (!songId) break;
      const target = room.queue.find((q) => q.id === songId);
      if (!target) break;
      if (sender.userId !== room.hostUserId && target.addedById !== sender.userId) break;
      room.queue = room.queue.filter((q) => q.id !== songId);
      broadcast(room, roomId, { type: "QUEUE_UPDATE", payload: { queue: room.queue } });
      break;
    }

    case "QUEUE_PLAY_NOW": {
      if (!canControlRoom(room, sender)) break;
      const songId = String(payload.songId || "").trim();
      const song = room.queue.find((q) => q.id === songId);
      if (!song) break;
      room.queue = room.queue.filter((q) => q.id !== songId);
      room.roomState = {
        songId: song.id,
        songData: song,
        playlist: room.roomState.playlist,
        isPlaying: true,
        currentTime: 0,
        updatedAt: now,
        lastActionBy: sender.name,
      };
      broadcast(room, roomId, { type: "QUEUE_UPDATE", payload: { queue: room.queue } });
      broadcast(room, roomId, {
        type: "PLAY",
        payload: {
          songId: song.id,
          songData: song,
          playlist: room.roomState.playlist,
          currentTime: 0,
          timestamp: now,
        },
        sender,
      });
      emitRoomSystemChat(room, roomId, `${sender.name} started "${song.name}"`);
      break;
    }

    case "CHAT_MESSAGE": {
      const text = String(payload.text || "").trim().slice(0, 300);
      if (!text) break;
      appendRoomChat(room, roomId, {
        id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
        type: "user",
        text,
        sender: { userId: sender.userId, name: sender.name, avatar: sender.avatar },
        ts: now,
      });
      break;
    }

    case "SET_CONTROL_MODE": {
      if (sender.userId !== room.hostUserId) break;
      const mode = payload.mode === "host" ? "host" : "everyone";
      room.controlMode = mode;
      broadcast(room, roomId, { type: "CONTROL_MODE_UPDATED", payload: { controlMode: mode } });
      emitRoomSystemChat(
        room,
        roomId,
        mode === "host"
          ? `${sender.name} switched to Host-Only DJ mode`
          : `${sender.name} opened playback to everyone`
      );
      break;
    }

    case "TRANSFER_HOST": {
      if (sender.userId !== room.hostUserId) break;
      const targetId = String(payload.targetUserId || "");
      const target = getParticipants(room).find((p) => p.userId === targetId);
      if (!target) break;
      room.hostUserId = target.userId;
      broadcast(room, roomId, {
        type: "HOST_UPDATED",
        payload: { hostUserId: room.hostUserId, hostName: target.name },
      });
      emitRoomSystemChat(room, roomId, `${sender.name} made ${target.name} the host`);
      break;
    }

    case "KICK_USER": {
      if (sender.userId !== room.hostUserId) break;
      const targetId = String(payload.targetUserId || "");
      if (!targetId || targetId === sender.userId) break;
      for (const [ws, sess] of room.sessions) {
        if (sess.userId === targetId) {
          try {
            ws.send(JSON.stringify({ type: "KICKED", payload: { by: sender.name } }));
            ws.close(4001, "Removed by host");
          } catch {
            // ignore
          }
          room.sessions.delete(ws);
        }
      }
      broadcastParticipants(room, roomId);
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
        payload: {
          id: `${now}_${Math.random().toString(36).slice(2, 6)}`,
          emoji,
          sender,
        },
        sender,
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
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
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
app.route("/api/blend", blendRoutes);
app.route("/api/dm", dmRoutes);
app.route("/api/chat", chatRoutes);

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

const dmWss = new WebSocketServer({
  noServer: true,
  maxPayload: 32 * 1024,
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
  for (const ws of dmWss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, WS_HEARTBEAT_MS);
heartbeat.unref();

dmWss.on("connection", (ws, _req, { publicId }) => {
  ws.isAlive = true;
  ws.on("pong", () => {
    ws.isAlive = true;
  });

  const cameOnline = registerDmSocket(publicId, ws);

  // Send initial online list & live now-playing snapshot
  try {
    ws.send(
      JSON.stringify({
        type: "DM_INIT",
        payload: {
          onlineUsers: getOnlineUserIds(),
          nowPlaying: getAllNowPlaying(),
        },
      })
    );
  } catch {
    // ignore
  }

  if (cameOnline) {
    broadcastToAllDmUsers(
      { type: "PRESENCE", payload: { userId: publicId, online: true } },
      publicId
    );
  }

  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString("utf8"));
      if (!msg || typeof msg !== "object") return;
      const { type, payload = {} } = msg;

      if (type === "PING") {
        ws.send(JSON.stringify({ type: "PONG" }));
      } else if (type === "TYPING") {
        const toUserId = String(payload.toUserId || "").slice(0, 64);
        const convId = String(payload.convId || "").slice(0, 64);
        if (toUserId) {
          sendToUser(toUserId, {
            type: "TYPING",
            payload: {
              convId,
              fromUserId: publicId,
              isTyping: Boolean(payload.isTyping),
            },
          });
        }
      } else if (type === "NOW_PLAYING") {
        const profile = getChatProfile(publicId);
        if (profile && !profile.showNowPlaying) {
          setUserNowPlaying(publicId, null);
          broadcastToAllDmUsers(
            { type: "NOW_PLAYING", payload: { userId: publicId, song: null } },
            publicId
          );
          return;
        }
        const song = payload.song?.id ? payload.song : null;
        setUserNowPlaying(publicId, song);
        broadcastToAllDmUsers(
          { type: "NOW_PLAYING", payload: { userId: publicId, song } },
          publicId
        );
      }
    } catch {
      // ignore invalid frames
    }
  });

  const cleanup = () => {
    const wentOffline = unregisterDmSocket(publicId, ws);
    if (wentOffline) {
      broadcastToAllDmUsers(
        { type: "PRESENCE", payload: { userId: publicId, online: false } },
        publicId
      );
    }
  };

  ws.on("close", cleanup);
  ws.on("error", cleanup);
});

wss.on("connection", (ws, _req, { roomId, session }) => {
  ws.isAlive = true;
  ws.on("pong", () => {
    ws.isAlive = true;
  });

  const room = getOrCreateRoom(roomId);
  room.sessions.set(ws, session);
  if (!room.hostUserId) {
    room.hostUserId = session.userId;
  }

  ws.send(
    JSON.stringify({
      type: "INIT_ROOM",
      payload: {
        roomState: getComputedState(room),
        participants: getParticipants(room),
        yourSession: session,
        hostUserId: room.hostUserId,
        controlMode: room.controlMode,
        queue: room.queue,
        chat: room.chat,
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
        hostUserId: room.hostUserId,
      },
    },
    ws
  );
  emitRoomSystemChat(room, roomId, `${session.name} joined the room`);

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

    const nextHost = ensureRoomHost(room);
    broadcastParticipants(room, roomId);
    broadcast(room, roomId, {
      type: "USER_LEFT",
      payload: {
        user: departingUser,
        hostUserId: room.hostUserId,
      },
    });
    if (departingUser?.name) {
      emitRoomSystemChat(room, roomId, `${departingUser.name} left the session`);
    }
    if (nextHost) {
      broadcast(room, roomId, {
        type: "HOST_UPDATED",
        payload: { hostUserId: room.hostUserId, hostName: nextHost.name },
      });
      emitRoomSystemChat(room, roomId, `${nextHost.name} is now the host`);
    }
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

server.on("upgrade", async (req, socket, head) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  // Authenticated DM WebSocket (/api/dm/ws?token=<JWT>)
  if (url.pathname === "/api/dm/ws") {
    try {
      const token = (url.searchParams.get("token") || "").trim();
      if (!token || !process.env.JWT_SECRET) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
      const { payload } = await jwtVerify(token, getJwtKey(process.env.JWT_SECRET), {
        algorithms: ["HS256"],
      });
      const sub = typeof payload?.sub === "string" ? payload.sub : "";
      if (!sub) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
      const user = await findByPublicId(d1Db, sub);
      if (!user || (user.status && user.status !== "active")) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
      dmWss.handleUpgrade(req, socket, head, (ws) => {
        dmWss.emit("connection", ws, req, { publicId: user.public_id });
      });
    } catch {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
    }
    return;
  }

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
  for (const ws of dmWss.clients) {
    ws.terminate();
  }
  wss.close();
  dmWss.close();
  server.close(() => {
    stmtCache.clear();
    closeChatDb();
    if (sqlite) sqlite.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
