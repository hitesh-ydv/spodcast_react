// Lightweight in-memory WebSocket hub for real-time DMs (< 1 MB RAM)
// Persistent messages live on disk in ./data/chats.db (SQLite)

const socketsByUser = new Map(); // publicId -> Set<WebSocket>
const nowPlayingByUser = new Map(); // publicId -> { id, title, artist, image, updatedAt }

export function registerDmSocket(publicId, ws) {
  if (!publicId || !ws) return false;
  const wasOnline = isUserOnline(publicId);
  let set = socketsByUser.get(publicId);
  if (!set) {
    set = new Set();
    socketsByUser.set(publicId, set);
  }
  set.add(ws);
  return !wasOnline;
}

export function unregisterDmSocket(publicId, ws) {
  if (!publicId) return false;
  const set = socketsByUser.get(publicId);
  if (!set) return false;
  set.delete(ws);
  if (set.size === 0) {
    socketsByUser.delete(publicId);
    nowPlayingByUser.delete(publicId);
    return true; // went offline
  }
  return false;
}

export function isUserOnline(publicId) {
  const set = socketsByUser.get(publicId);
  if (!set) return false;
  for (const ws of set) {
    if (ws.readyState === ws.OPEN) return true;
  }
  return false;
}

export function getOnlineUserIds() {
  const ids = [];
  for (const [uid, set] of socketsByUser.entries()) {
    for (const ws of set) {
      if (ws.readyState === ws.OPEN) {
        ids.push(uid);
        break;
      }
    }
  }
  return ids;
}

export function setUserNowPlaying(publicId, song) {
  if (!publicId) return;
  if (!song || !song.id) {
    nowPlayingByUser.delete(publicId);
    return;
  }
  nowPlayingByUser.set(publicId, {
    id: String(song.id).slice(0, 64),
    title: String(song.title || "").slice(0, 120),
    artist: String(song.artist || "").slice(0, 120),
    image: String(song.image || "").slice(0, 512),
    updatedAt: Date.now(),
  });
}

export function getUserNowPlaying(publicId) {
  return nowPlayingByUser.get(publicId) || null;
}

export function getAllNowPlaying() {
  const out = {};
  for (const [uid, track] of nowPlayingByUser.entries()) {
    if (isUserOnline(uid)) out[uid] = track;
  }
  return out;
}

export function sendToUser(publicId, payload) {
  const set = socketsByUser.get(publicId);
  if (!set || !set.size) return false;
  const raw = typeof payload === "string" ? payload : JSON.stringify(payload);
  let delivered = false;
  for (const ws of set) {
    if (ws.readyState === ws.OPEN) {
      try {
        ws.send(raw);
        delivered = true;
      } catch {
        set.delete(ws);
      }
    }
  }
  if (set.size === 0) socketsByUser.delete(publicId);
  return delivered;
}

export function broadcastToAllDmUsers(payload, excludeUserId = null) {
  const raw = typeof payload === "string" ? payload : JSON.stringify(payload);
  for (const [uid, set] of socketsByUser.entries()) {
    if (excludeUserId && uid === excludeUserId) continue;
    for (const ws of set) {
      if (ws.readyState === ws.OPEN) {
        try {
          ws.send(raw);
        } catch {
          set.delete(ws);
        }
      }
    }
    if (set.size === 0) socketsByUser.delete(uid);
  }
}
