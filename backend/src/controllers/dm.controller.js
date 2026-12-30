import { getChatDb } from "../utils/chatDb.js";
import {
  acceptMessageRequest,
  blockChatUser,
  createMessageRequest,
  declineOrCancelRequest,
  findProfileByUsername,
  getChatProfile,
  getConversation,
  getMessage,
  getOrCreateConversation,
  getRelationBetween,
  getUnreadCounts,
  insertMessage,
  listConversations,
  listMessages,
  listRequests,
  mapMessageRow,
  markConversationRead,
  searchChatProfiles,
  setChatUsername,
  softDeleteMessage,
  syncChatProfile,
  toggleMessageReaction,
  updateChatProfilePrefs,
} from "../repositories/dm.repository.js";
import { findByPublicId } from "../repositories/user.repository.js";
import { getUserNowPlaying, isUserOnline, sendToUser } from "../utils/dmHub.js";
import { cleanString, readJsonBody } from "../utils/response.js";

const VALID_TYPES = new Set(["text", "song", "lyric", "blend", "room"]);
const ALLOWED_REACTIONS = new Set(["❤️", "🔥", "😂", "😭", "🎵", "👍", "💯"]);

function requireChatDb(c) {
  if (!getChatDb()) {
    return c.json(
      { success: false, message: "Chat service is available on the VPS Node runtime" },
      503
    );
  }
  return null;
}

function enrichPeer(profile) {
  if (!profile) return null;
  const online = isUserOnline(profile.id);
  return {
    ...profile,
    online,
    nowPlaying: online && profile.showNowPlaying !== false ? getUserNowPlaying(profile.id) : null,
  };
}

async function syncSelf(c) {
  const user = c.get("user");
  let avatar = "";
  try {
    const dbRow = await findByPublicId(c.env.music_db, user.publicId);
    avatar = dbRow?.avatar || "";
  } catch {
    // non-fatal
  }
  return syncChatProfile(user.publicId, user.name || "Music Lover", avatar);
}

export const getDmMe = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const user = c.get("user");
  const profile = await syncSelf(c);
  const counts = getUnreadCounts(user.publicId);

  c.header("Cache-Control", "no-store");
  return c.json({
    success: true,
    data: {
      profile,
      ...counts,
    },
  });
};

export const checkUsernameAvailability = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const user = c.get("user");
  const raw = cleanString(c.req.query("u") || "", 32)
    .replace(/^@+/, "")
    .toLowerCase();

  if (!/^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$/.test(raw)) {
    return c.json({ success: true, available: false, reason: "3–20 chars: a-z, 0-9, . or _" });
  }

  const existing = findProfileByUsername(raw);
  const available = !existing || existing.id === user.publicId;
  return c.json({
    success: true,
    available,
    reason: available ? "" : "Already taken",
  });
};

export const claimUsername = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const user = c.get("user");
  let avatar = "";
  try {
    const dbRow = await findByPublicId(c.env.music_db, user.publicId);
    avatar = dbRow?.avatar || "";
  } catch {
    // ignore
  }

  const displayName =
    data.name !== undefined ? cleanString(data.name, 40) : user.name;
  const bio = data.bio !== undefined ? cleanString(data.bio, 160) : undefined;

  const result = setChatUsername(
    user.publicId,
    data.username,
    displayName,
    avatar,
    bio
  );
  if (result.error) {
    return c.json({ success: false, message: result.error }, result.status || 400);
  }

  return c.json({ success: true, data: result.profile });
};

export const updateDmProfile = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const user = c.get("user");
  await syncSelf(c);
  const profile = updateChatProfilePrefs(user.publicId, {
    name: data.name !== undefined ? cleanString(data.name, 40) : undefined,
    bio: data.bio !== undefined ? cleanString(data.bio, 160) : undefined,
    showNowPlaying: data.showNowPlaying,
  });

  return c.json({ success: true, data: profile });
};

export const searchDmUsers = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const user = c.get("user");
  const q = cleanString(c.req.query("q") || "", 60);
  const list = searchChatProfiles(user.publicId, q, 20).map(enrichPeer);

  c.header("Cache-Control", "no-store");
  return c.json({ success: true, data: list });
};

export const getDmRequests = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const user = c.get("user");
  const { incoming, outgoing } = listRequests(user.publicId);

  c.header("Cache-Control", "no-store");
  return c.json({
    success: true,
    data: {
      incoming: incoming.map(enrichPeer),
      outgoing: outgoing.map(enrichPeer),
    },
  });
};

export const sendDmRequest = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const user = c.get("user");
  const targetId = cleanString(data.userId, 64);
  if (!targetId || targetId === user.publicId) {
    return c.json({ success: false, message: "Invalid user" }, 400);
  }

  const me = await syncSelf(c);
  if (!me?.username) {
    return c.json({ success: false, message: "Please pick a @username first" }, 400);
  }

  const result = createMessageRequest(user.publicId, targetId);
  if (result.error) {
    return c.json({ success: false, message: result.error }, result.status || 400);
  }

  if (result.autoAccepted) {
    const peerProfile = getChatProfile(targetId);
    sendToUser(targetId, {
      type: "REQUEST_ACCEPTED",
      payload: { by: enrichPeer(me), convId: result.conversation.public_id },
    });
    return c.json({
      success: true,
      data: {
        status: "friends",
        convId: result.conversation.public_id,
        peer: enrichPeer(peerProfile),
      },
    });
  }

  if (result.status === "pending_sent") {
    sendToUser(targetId, {
      type: "REQUEST_RECEIVED",
      payload: { from: enrichPeer(me) },
    });
  }

  return c.json({ success: true, data: { status: result.status } });
};

export const acceptDmRequest = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const user = c.get("user");
  const requesterId = cleanString(c.req.param("userId"), 64);
  if (!requesterId) return c.json({ success: false, message: "Invalid user" }, 400);

  const me = await syncSelf(c);
  const result = acceptMessageRequest(user.publicId, requesterId);
  if (result.error) {
    return c.json({ success: false, message: result.error }, result.status || 404);
  }

  const convId = result.conversation.public_id;
  sendToUser(requesterId, {
    type: "REQUEST_ACCEPTED",
    payload: { by: enrichPeer(me), convId },
  });

  return c.json({
    success: true,
    data: { convId, peer: enrichPeer(getChatProfile(requesterId)) },
  });
};

export const declineDmRequest = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const user = c.get("user");
  const otherId = cleanString(c.req.param("userId"), 64);
  declineOrCancelRequest(user.publicId, otherId);
  return c.json({ success: true });
};

export const blockUser = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const user = c.get("user");
  const otherId = cleanString(c.req.param("userId"), 64);
  if (!otherId || otherId === user.publicId) {
    return c.json({ success: false, message: "Invalid user" }, 400);
  }
  blockChatUser(user.publicId, otherId);
  return c.json({ success: true });
};

export const getDmConversations = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const user = c.get("user");
  const list = listConversations(user.publicId).map((conv) => ({
    ...conv,
    peer: enrichPeer(conv.peer),
  }));
  const counts = getUnreadCounts(user.publicId);

  c.header("Cache-Control", "no-store");
  return c.json({ success: true, data: list, ...counts });
};

export const openOrGetDmWithUser = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const user = c.get("user");
  const otherId = cleanString(data.userId, 64);
  if (!otherId || otherId === user.publicId) {
    return c.json({ success: false, message: "Invalid user" }, 400);
  }

  const rel = getRelationBetween(user.publicId, otherId);
  if (rel !== "friends") {
    return c.json(
      { success: false, message: "Accept message request first", relation: rel },
      403
    );
  }

  const conv = getOrCreateConversation(user.publicId, otherId);
  return c.json({
    success: true,
    data: { id: conv.public_id, peer: enrichPeer(getChatProfile(otherId)) },
  });
};

export const getDmMessages = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const user = c.get("user");
  const convId = cleanString(c.req.param("convId"), 64);
  const conv = getConversation(convId);
  if (!conv) return c.json({ success: false, message: "Conversation not found" }, 404);
  if (conv.user_a !== user.publicId && conv.user_b !== user.publicId) {
    return c.json({ success: false, message: "Forbidden" }, 403);
  }

  const peerId = conv.user_a === user.publicId ? conv.user_b : conv.user_a;
  const beforeTs = c.req.query("before") || null;
  const messages = listMessages(conv.public_id, user.publicId, {
    limit: 60,
    beforeTs,
  });

  c.header("Cache-Control", "no-store");
  return c.json({
    success: true,
    data: {
      conversation: {
        id: conv.public_id,
        peer: enrichPeer(getChatProfile(peerId) || { id: peerId, name: "Friend", avatar: "" }),
      },
      messages,
    },
  });
};

export const postDmMessage = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const user = c.get("user");
  const convId = cleanString(c.req.param("convId"), 64);
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const conv = getConversation(convId);
  if (!conv) return c.json({ success: false, message: "Conversation not found" }, 404);
  if (conv.user_a !== user.publicId && conv.user_b !== user.publicId) {
    return c.json({ success: false, message: "Forbidden" }, 403);
  }

  const peerId = conv.user_a === user.publicId ? conv.user_b : conv.user_a;
  if (getRelationBetween(user.publicId, peerId) !== "friends") {
    return c.json({ success: false, message: "Chat request not accepted" }, 403);
  }

  const type = VALID_TYPES.has(data.type) ? data.type : "text";
  const body = cleanString(data.body || "", 2000);
  const meta = data.meta && typeof data.meta === "object" ? data.meta : null;

  if ((type === "text" || type === "lyric") && !body) {
    return c.json({ success: false, message: "Message cannot be empty" }, 400);
  }
  if (type === "song" && !meta?.id) {
    return c.json({ success: false, message: "Song metadata required" }, 400);
  }
  if ((type === "blend" || type === "room") && !meta?.code) {
    return c.json({ success: false, message: "Invite code required" }, 400);
  }

  const row = insertMessage({
    convId: conv.public_id,
    senderId: user.publicId,
    type,
    body,
    meta,
    replyToId: cleanString(data.replyToId || "", 64) || null,
    replyPreview: cleanString(data.replyPreview || "", 140) || null,
  });

  const senderMsg = mapMessageRow(row, user.publicId);
  const peerMsg = mapMessageRow(row, peerId);

  sendToUser(peerId, {
    type: "NEW_MESSAGE",
    payload: { convId: conv.public_id, message: peerMsg },
  });

  return c.json({ success: true, data: senderMsg }, 201);
};

export const markDmRead = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const user = c.get("user");
  const convId = cleanString(c.req.param("convId"), 64);
  const conv = getConversation(convId);
  if (!conv) return c.json({ success: false, message: "Conversation not found" }, 404);
  if (conv.user_a !== user.publicId && conv.user_b !== user.publicId) {
    return c.json({ success: false, message: "Forbidden" }, 403);
  }

  const peerId = conv.user_a === user.publicId ? conv.user_b : conv.user_a;
  const readAt = markConversationRead(conv.public_id, user.publicId);

  sendToUser(peerId, {
    type: "READ_RECEIPT",
    payload: { convId: conv.public_id, readAt, by: user.publicId },
  });

  return c.json({ success: true, readAt });
};

export const reactDmMessage = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const user = c.get("user");
  const msgId = cleanString(c.req.param("msgId"), 64);
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const emoji = String(data.emoji || "").trim();
  if (!ALLOWED_REACTIONS.has(emoji)) {
    return c.json({ success: false, message: "Unsupported emoji" }, 400);
  }

  const msg = getMessage(msgId);
  if (!msg || msg.is_deleted) return c.json({ success: false, message: "Message not found" }, 404);

  const conv = getConversation(msg.conv_id);
  if (!conv || (conv.user_a !== user.publicId && conv.user_b !== user.publicId)) {
    return c.json({ success: false, message: "Forbidden" }, 403);
  }

  const updated = toggleMessageReaction(msgId, user.publicId, emoji);
  const peerId = conv.user_a === user.publicId ? conv.user_b : conv.user_a;

  sendToUser(peerId, {
    type: "REACTION_UPDATE",
    payload: updated,
  });

  return c.json({ success: true, data: updated });
};

export const deleteDmMessage = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const user = c.get("user");
  const msgId = cleanString(c.req.param("msgId"), 64);
  const msg = getMessage(msgId);
  if (!msg) return c.json({ success: false, message: "Message not found" }, 404);
  if (msg.sender_id !== user.publicId) {
    return c.json({ success: false, message: "Only sender can delete" }, 403);
  }

  softDeleteMessage(msgId);

  const conv = getConversation(msg.conv_id);
  if (conv) {
    const peerId = conv.user_a === user.publicId ? conv.user_b : conv.user_a;
    sendToUser(peerId, {
      type: "MESSAGE_DELETED",
      payload: { convId: conv.public_id, messageId: msgId },
    });
  }

  return c.json({ success: true });
};

export const getDmUnread = async (c) => {
  const err = requireChatDb(c);
  if (err) return err;

  const user = c.get("user");
  c.header("Cache-Control", "no-store");
  return c.json({ success: true, data: getUnreadCounts(user.publicId) });
};
