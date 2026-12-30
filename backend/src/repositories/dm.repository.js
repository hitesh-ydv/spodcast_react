import crypto from "node:crypto";
import { getChatDb } from "../utils/chatDb.js";

export function makeDmId(prefix = "dm") {
  return `${prefix}_${crypto.randomBytes(8).toString("hex")}`;
}

export function normalizeUsername(raw = "") {
  return String(raw || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
}

export function isValidUsername(username = "") {
  return /^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$/.test(username);
}

function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function syncChatProfile(userId, displayName, avatar) {
  const db = getChatDb();
  if (!db || !userId) return null;
  const now = Date.now();
  const name = String(displayName || "Music Lover").trim().slice(0, 80);
  const pic = String(avatar || "").trim().slice(0, 600);

  // Leave username NULL until user chooses their @username + display name,
  // and keep their custom display_name once set.
  db.prepare(`
    INSERT INTO chat_profiles (user_id, display_name, avatar, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      display_name = CASE
        WHEN chat_profiles.username IS NULL AND excluded.display_name != '' THEN excluded.display_name
        WHEN chat_profiles.display_name = '' THEN excluded.display_name
        ELSE chat_profiles.display_name
      END,
      avatar = CASE WHEN excluded.avatar != '' THEN excluded.avatar ELSE chat_profiles.avatar END,
      updated_at = excluded.updated_at
  `).run(userId, name, pic, now);

  return getChatProfile(userId);
}

export function getChatProfile(userId) {
  const db = getChatDb();
  if (!db || !userId) return null;
  const row = db
    .prepare(`SELECT * FROM chat_profiles WHERE user_id = ? LIMIT 1`)
    .get(userId);
  if (!row) return null;
  return {
    id: row.user_id,
    username: row.username || null,
    name: row.display_name || "Music Lover",
    avatar: row.avatar || "",
    bio: row.bio || "",
    showNowPlaying: Boolean(row.show_now_playing),
    updatedAt: Number(row.updated_at) || 0,
  };
}

export function findProfileByUsername(username) {
  const db = getChatDb();
  if (!db || !username) return null;
  const row = db
    .prepare(`SELECT * FROM chat_profiles WHERE username = ? LIMIT 1`)
    .get(normalizeUsername(username));
  if (!row) return null;
  return {
    id: row.user_id,
    username: row.username || null,
    name: row.display_name || "Music Lover",
    avatar: row.avatar || "",
    bio: row.bio || "",
    showNowPlaying: Boolean(row.show_now_playing),
  };
}

export function setChatUsername(userId, rawUsername, displayName, avatar, bio) {
  const db = getChatDb();
  const clean = normalizeUsername(rawUsername);
  if (!isValidUsername(clean)) {
    return { error: "Username must be 3–20 chars (letters, numbers, . or _)", status: 400 };
  }

  const cleanName = String(displayName || "").trim().slice(0, 40);
  if (cleanName && cleanName.length < 2) {
    return { error: "Display name must be at least 2 characters", status: 400 };
  }

  const taken = db
    .prepare(`SELECT user_id FROM chat_profiles WHERE username = ? AND user_id != ? LIMIT 1`)
    .get(clean, userId);

  if (taken) {
    return { error: `@${clean} is already taken`, status: 409 };
  }

  const existing = getChatProfile(userId);
  const nextBio =
    bio !== undefined ? String(bio || "").trim().slice(0, 160) : existing?.bio || "";
  const finalName = cleanName || existing?.name || "Music Lover";
  const now = Date.now();

  db.prepare(`
    INSERT INTO chat_profiles (user_id, username, display_name, avatar, bio, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      username = excluded.username,
      display_name = excluded.display_name,
      bio = excluded.bio,
      avatar = CASE WHEN excluded.avatar != '' THEN excluded.avatar ELSE chat_profiles.avatar END,
      updated_at = excluded.updated_at
  `).run(userId, clean, finalName, String(avatar || "").slice(0, 600), nextBio, now);

  return { profile: getChatProfile(userId) };
}

export function updateChatProfilePrefs(userId, { name, bio, showNowPlaying }) {
  const db = getChatDb();
  const current = getChatProfile(userId);
  if (!current) return null;

  const nextName =
    name !== undefined
      ? String(name || "").trim().slice(0, 40) || current.name
      : current.name;
  const nextBio =
    bio !== undefined ? String(bio || "").trim().slice(0, 160) : current.bio;
  const nextShow =
    typeof showNowPlaying === "boolean"
      ? showNowPlaying
      : current.showNowPlaying;

  db.prepare(`
    UPDATE chat_profiles
    SET display_name = ?, bio = ?, show_now_playing = ?, updated_at = ?
    WHERE user_id = ?
  `).run(nextName, nextBio, nextShow ? 1 : 0, Date.now(), userId);

  return getChatProfile(userId);
}

export function getRelationBetween(userId, otherId) {
  const db = getChatDb();
  const outgoing = db
    .prepare(`SELECT status FROM chat_relations WHERE requester_id = ? AND target_id = ? LIMIT 1`)
    .get(userId, otherId);
  const incoming = db
    .prepare(`SELECT status FROM chat_relations WHERE requester_id = ? AND target_id = ? LIMIT 1`)
    .get(otherId, userId);

  if (outgoing?.status === "blocked") return "blocked_by_me";
  if (incoming?.status === "blocked") return "blocked_me";
  if (outgoing?.status === "accepted" || incoming?.status === "accepted") return "friends";
  if (outgoing?.status === "pending") return "pending_sent";
  if (incoming?.status === "pending") return "pending_received";
  return "none";
}

export function searchChatProfiles(currentUserId, query, limit = 20) {
  const db = getChatDb();
  const q = normalizeUsername(query);
  const safeLimit = Math.max(1, Math.min(30, Number(limit) || 20));

  let rows;
  if (!q) {
    rows = db
      .prepare(`
        SELECT * FROM chat_profiles
        WHERE user_id != ? AND username IS NOT NULL
        ORDER BY updated_at DESC
        LIMIT ?
      `)
      .all(currentUserId, safeLimit);
  } else {
    const pattern = `%${q}%`;
    rows = db
      .prepare(`
        SELECT * FROM chat_profiles
        WHERE user_id != ?
          AND username IS NOT NULL
          AND (username LIKE ? OR LOWER(display_name) LIKE ?)
        ORDER BY
          CASE WHEN username = ? THEN 0 WHEN username LIKE ? THEN 1 ELSE 2 END,
          updated_at DESC
        LIMIT ?
      `)
      .all(currentUserId, pattern, pattern, q, `${q}%`, safeLimit);
  }

  return rows.map((row) => ({
    id: row.user_id,
    username: row.username,
    name: row.display_name || "Music Lover",
    avatar: row.avatar || "",
    bio: row.bio || "",
    showNowPlaying: Boolean(row.show_now_playing),
    relation: getRelationBetween(currentUserId, row.user_id),
  }));
}

export function createMessageRequest(requesterId, targetId) {
  const db = getChatDb();
  const now = Date.now();
  const existing = getRelationBetween(requesterId, targetId);

  if (existing === "blocked_by_me" || existing === "blocked_me") {
    return { error: "Unable to message this user", status: 403 };
  }
  if (existing === "friends") {
    return { status: "friends", alreadyAccepted: true };
  }
  if (existing === "pending_sent") {
    return { status: "pending_sent" };
  }
  if (existing === "pending_received") {
    // Mutual request auto-accepts just like Instagram!
    db.prepare(`
      UPDATE chat_relations SET status = 'accepted', updated_at = ?
      WHERE requester_id = ? AND target_id = ?
    `).run(now, targetId, requesterId);
    const conv = getOrCreateConversation(requesterId, targetId);
    return { status: "friends", autoAccepted: true, conversation: conv };
  }

  db.prepare(`
    INSERT INTO chat_relations (requester_id, target_id, status, created_at, updated_at)
    VALUES (?, ?, 'pending', ?, ?)
  `).run(requesterId, targetId, now, now);

  return { status: "pending_sent" };
}

export function acceptMessageRequest(currentUserId, requesterId) {
  const db = getChatDb();
  const now = Date.now();
  const row = db
    .prepare(`SELECT status FROM chat_relations WHERE requester_id = ? AND target_id = ? LIMIT 1`)
    .get(requesterId, currentUserId);

  if (!row || row.status !== "pending") {
    return { error: "No pending request found", status: 404 };
  }

  db.prepare(`
    UPDATE chat_relations SET status = 'accepted', updated_at = ?
    WHERE requester_id = ? AND target_id = ?
  `).run(now, requesterId, currentUserId);

  const conv = getOrCreateConversation(currentUserId, requesterId);
  return { conversation: conv };
}

export function declineOrCancelRequest(currentUserId, otherId) {
  const db = getChatDb();
  db.prepare(`
    DELETE FROM chat_relations
    WHERE status = 'pending'
      AND ((requester_id = ? AND target_id = ?) OR (requester_id = ? AND target_id = ?))
  `).run(otherId, currentUserId, currentUserId, otherId);
  return true;
}

export function blockChatUser(currentUserId, otherId) {
  const db = getChatDb();
  const now = Date.now();
  db.prepare(`
    DELETE FROM chat_relations
    WHERE (requester_id = ? AND target_id = ?) OR (requester_id = ? AND target_id = ?)
  `).run(currentUserId, otherId, otherId, currentUserId);
  db.prepare(`
    INSERT INTO chat_relations (requester_id, target_id, status, created_at, updated_at)
    VALUES (?, ?, 'blocked', ?, ?)
  `).run(currentUserId, otherId, now, now);
  return true;
}

export function listRequests(currentUserId) {
  const db = getChatDb();
  const incomingRows = db
    .prepare(`
      SELECT r.requester_id AS uid, r.created_at, p.username, p.display_name, p.avatar, p.bio
      FROM chat_relations r
      LEFT JOIN chat_profiles p ON p.user_id = r.requester_id
      WHERE r.target_id = ? AND r.status = 'pending'
      ORDER BY r.created_at DESC
    `)
    .all(currentUserId);

  const outgoingRows = db
    .prepare(`
      SELECT r.target_id AS uid, r.created_at, p.username, p.display_name, p.avatar, p.bio
      FROM chat_relations r
      LEFT JOIN chat_profiles p ON p.user_id = r.target_id
      WHERE r.requester_id = ? AND r.status = 'pending'
      ORDER BY r.created_at DESC
    `)
    .all(currentUserId);

  const mapRow = (row) => ({
    id: row.uid,
    username: row.username || null,
    name: row.display_name || "Music Lover",
    avatar: row.avatar || "",
    bio: row.bio || "",
    createdAt: Number(row.created_at) || 0,
  });

  return {
    incoming: incomingRows.map(mapRow),
    outgoing: outgoingRows.map(mapRow),
  };
}

export function getOrCreateConversation(id1, id2) {
  const db = getChatDb();
  const [userA, userB] = [id1, id2].sort();

  const existing = db
    .prepare(`SELECT * FROM chat_conversations WHERE user_a = ? AND user_b = ? LIMIT 1`)
    .get(userA, userB);

  if (existing) return existing;

  const now = Date.now();
  const publicId = makeDmId("conv");
  db.prepare(`
    INSERT INTO chat_conversations (public_id, user_a, user_b, last_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(publicId, userA, userB, now, now);

  return db
    .prepare(`SELECT * FROM chat_conversations WHERE public_id = ? LIMIT 1`)
    .get(publicId);
}

export function getConversation(convId) {
  const db = getChatDb();
  return db
    .prepare(`SELECT * FROM chat_conversations WHERE public_id = ? LIMIT 1`)
    .get(convId);
}

export function listConversations(currentUserId) {
  const db = getChatDb();
  const rows = db
    .prepare(`
      SELECT
        c.*,
        (
          SELECT COUNT(*)
          FROM chat_messages m
          WHERE m.conv_id = c.public_id
            AND m.sender_id != ?
            AND m.read_at IS NULL
            AND m.is_deleted = 0
        ) AS unread_count
      FROM chat_conversations c
      WHERE c.user_a = ? OR c.user_b = ?
      ORDER BY c.last_at DESC
      LIMIT 50
    `)
    .all(currentUserId, currentUserId, currentUserId);

  return rows.map((row) => {
    const peerId = row.user_a === currentUserId ? row.user_b : row.user_a;
    const peerProfile = getChatProfile(peerId) || {
      id: peerId,
      username: null,
      name: "Friend",
      avatar: "",
      showNowPlaying: true,
    };
    return {
      id: row.public_id,
      peer: peerProfile,
      lastText: row.last_text || "",
      lastType: row.last_type || "text",
      lastSenderId: row.last_sender_id || "",
      lastAt: Number(row.last_at) || 0,
      unreadCount: Number(row.unread_count) || 0,
    };
  });
}

export function getUnreadCounts(currentUserId) {
  const db = getChatDb();
  const msgRow = db
    .prepare(`
      SELECT COUNT(*) AS cnt
      FROM chat_messages m
      JOIN chat_conversations c ON c.public_id = m.conv_id
      WHERE (c.user_a = ? OR c.user_b = ?)
        AND m.sender_id != ?
        AND m.read_at IS NULL
        AND m.is_deleted = 0
    `)
    .get(currentUserId, currentUserId, currentUserId);

  const reqRow = db
    .prepare(`
      SELECT COUNT(*) AS cnt
      FROM chat_relations
      WHERE target_id = ? AND status = 'pending'
    `)
    .get(currentUserId);

  const unreadMessages = Number(msgRow?.cnt) || 0;
  const pendingRequests = Number(reqRow?.cnt) || 0;

  return {
    unreadMessages,
    pendingRequests,
    totalBadge: unreadMessages + pendingRequests,
  };
}

export function mapMessageRow(row, currentUserId) {
  if (!row) return null;
  const deleted = Boolean(row.is_deleted);
  return {
    id: row.public_id,
    convId: row.conv_id,
    senderId: row.sender_id,
    isMine: row.sender_id === currentUserId,
    type: deleted ? "text" : row.type || "text",
    body: deleted ? "" : row.body || "",
    meta: deleted ? null : safeJsonParse(row.meta_json, null),
    replyToId: row.reply_to_id || null,
    replyPreview: deleted ? null : row.reply_preview || null,
    reactions: deleted ? {} : safeJsonParse(row.reactions_json, {}),
    isDeleted: deleted,
    readAt: row.read_at ? Number(row.read_at) : null,
    createdAt: Number(row.created_at) || 0,
  };
}

export function listMessages(convId, currentUserId, { limit = 60, beforeTs = null } = {}) {
  const db = getChatDb();
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 60));

  const rows = beforeTs
    ? db
        .prepare(`
          SELECT * FROM chat_messages
          WHERE conv_id = ? AND created_at < ?
          ORDER BY created_at DESC
          LIMIT ?
        `)
        .all(convId, Number(beforeTs), safeLimit)
    : db
        .prepare(`
          SELECT * FROM chat_messages
          WHERE conv_id = ?
          ORDER BY created_at DESC
          LIMIT ?
        `)
        .all(convId, safeLimit);

  return rows.reverse().map((r) => mapMessageRow(r, currentUserId));
}

export function insertMessage({
  convId,
  senderId,
  type = "text",
  body = "",
  meta = null,
  replyToId = null,
  replyPreview = null,
}) {
  const db = getChatDb();
  const now = Date.now();
  const publicId = makeDmId("msg");
  const metaJson = meta ? JSON.stringify(meta).slice(0, 4096) : null;

  const preview =
    type === "song"
      ? `🎵 ${meta?.title || "Shared a song"}`
      : type === "lyric"
      ? `❝ ${String(body || "").slice(0, 60)}`
      : type === "blend"
      ? "✨ Blend invite"
      : type === "room"
      ? "🎧 Listening room invite"
      : String(body || "").slice(0, 120);

  db.prepare(`
    INSERT INTO chat_messages (
      public_id, conv_id, sender_id, type, body, meta_json,
      reply_to_id, reply_preview, reactions_json, is_deleted, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, '{}', 0, ?)
  `).run(
    publicId,
    convId,
    senderId,
    type,
    String(body || "").slice(0, 2000),
    metaJson,
    replyToId ? String(replyToId).slice(0, 64) : null,
    replyPreview ? String(replyPreview).slice(0, 140) : null,
    now
  );

  db.prepare(`
    UPDATE chat_conversations
    SET last_text = ?, last_type = ?, last_sender_id = ?, last_at = ?
    WHERE public_id = ?
  `).run(preview, type, senderId, now, convId);

  return db
    .prepare(`SELECT * FROM chat_messages WHERE public_id = ? LIMIT 1`)
    .get(publicId);
}

export function markConversationRead(convId, readerId) {
  const db = getChatDb();
  const now = Date.now();
  db.prepare(`
    UPDATE chat_messages
    SET read_at = ?
    WHERE conv_id = ? AND sender_id != ? AND read_at IS NULL
  `).run(now, convId, readerId);
  return now;
}

export function getMessage(msgId) {
  const db = getChatDb();
  return db
    .prepare(`SELECT * FROM chat_messages WHERE public_id = ? LIMIT 1`)
    .get(msgId);
}

export function toggleMessageReaction(msgId, userId, emoji) {
  const db = getChatDb();
  const row = getMessage(msgId);
  if (!row) return null;

  const reactions = safeJsonParse(row.reactions_json, {});
  if (reactions[userId] === emoji) delete reactions[userId];
  else reactions[userId] = emoji;

  db.prepare(`UPDATE chat_messages SET reactions_json = ? WHERE public_id = ?`).run(
    JSON.stringify(reactions).slice(0, 4096),
    msgId
  );

  return { convId: row.conv_id, messageId: msgId, reactions };
}

export function softDeleteMessage(msgId) {
  const db = getChatDb();
  db.prepare(`
    UPDATE chat_messages
    SET is_deleted = 1, body = '', meta_json = NULL, reactions_json = '{}'
    WHERE public_id = ?
  `).run(msgId);
}
