import { DurableObject } from "cloudflare:workers";

const MAX_PLAYLIST_ITEMS = 200;
const MAX_QUEUE_ITEMS = 50;
const MAX_CHAT_ITEMS = 60;

function sanitizeSong(raw, sender) {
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

function sortQueue(queue) {
  return [...queue].sort((a, b) => {
    const vDiff = (b.votes?.length || 0) - (a.votes?.length || 0);
    if (vDiff !== 0) return vDiff;
    return (a.addedAt || 0) - (b.addedAt || 0);
  });
}

export class RoomDurableObject extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sessions = new Map(); // WebSocket -> { userId, name, avatar, joinedAt }
    this.hostUserId = null;
    this.controlMode = "everyone"; // "everyone" | "host"
    this.queue = [];
    this.chat = [];
    this.roomState = {
      songId: null,
      songData: null,
      playlist: [],
      isPlaying: false,
      currentTime: 0,
      updatedAt: Date.now(),
      lastActionBy: null,
    };
  }

  getComputedTime() {
    if (!this.roomState.isPlaying) {
      return this.roomState.currentTime;
    }
    const elapsedSeconds = (Date.now() - this.roomState.updatedAt) / 1000;
    return this.roomState.currentTime + Math.max(0, elapsedSeconds);
  }

  getComputedState() {
    return {
      ...this.roomState,
      currentTime: this.getComputedTime(),
      serverTime: Date.now(),
      hostUserId: this.hostUserId,
      controlMode: this.controlMode,
      queue: this.queue,
      chat: this.chat,
    };
  }

  getParticipants() {
    return Array.from(this.sessions.values());
  }

  canControl(sender) {
    if (this.controlMode !== "host") return true;
    return sender.userId === this.hostUserId;
  }

  appendChat(entry) {
    this.chat = [...this.chat.slice(-(MAX_CHAT_ITEMS - 1)), entry];
    return entry;
  }

  ensureHost() {
    const participants = this.getParticipants();
    if (!participants.length) {
      this.hostUserId = null;
      return null;
    }
    const stillHere = participants.some((p) => p.userId === this.hostUserId);
    if (!stillHere) {
      participants.sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
      this.hostUserId = participants[0].userId;
      return participants[0];
    }
    return null;
  }

  broadcast(message, excludeWs = null) {
    const raw = typeof message === "string" ? message : JSON.stringify(message);
    let pruned = false;

    for (const [ws] of this.sessions) {
      if (ws === excludeWs) continue;
      if (ws.readyState !== undefined && ws.readyState !== 1) {
        this.sessions.delete(ws);
        pruned = true;
        continue;
      }
      try {
        ws.send(raw);
      } catch {
        this.sessions.delete(ws);
        pruned = true;
      }
    }

    if (pruned) {
      const nextHost = this.ensureHost();
      const participants = this.getParticipants();
      const updateMsg = JSON.stringify({
        type: "PARTICIPANTS_UPDATE",
        payload: { participants, count: participants.length, hostUserId: this.hostUserId },
      });
      for (const [ws] of this.sessions) {
        try {
          ws.send(updateMsg);
        } catch {
          this.sessions.delete(ws);
        }
      }
      if (nextHost) {
        this.broadcast({
          type: "HOST_UPDATED",
          payload: { hostUserId: this.hostUserId, hostName: nextHost.name },
        });
      }
    }
  }

  broadcastParticipants() {
    const participants = this.getParticipants();
    this.broadcast({
      type: "PARTICIPANTS_UPDATE",
      payload: {
        participants,
        count: participants.length,
        hostUserId: this.hostUserId,
      },
    });
  }

  emitSystemChat(text) {
    const msg = this.appendChat({
      id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: "system",
      text: String(text || "").slice(0, 200),
      ts: Date.now(),
    });
    this.broadcast({ type: "CHAT_MESSAGE", payload: msg });
  }

  async fetch(request) {
    const url = new URL(request.url);
    const upgradeHeader = request.headers.get("Upgrade");

    if (upgradeHeader === "websocket") {
      const webSocketPair = new WebSocketPair();
      const [client, server] = Object.values(webSocketPair);

      server.accept();

      const session = {
        userId:
          (url.searchParams.get("userId") || "").slice(0, 64) ||
          `user_${Math.random().toString(36).slice(2, 8)}`,
        name: (url.searchParams.get("userName") || "Music Lover").slice(0, 64),
        avatar: (url.searchParams.get("userAvatar") || "").slice(0, 512),
        joinedAt: Date.now(),
      };

      this.sessions.set(server, session);
      if (!this.hostUserId) {
        this.hostUserId = session.userId;
      }

      server.addEventListener("message", (event) => {
        try {
          const data = JSON.parse(event.data);
          if (!data || typeof data !== "object") return;
          this.handleMessage(server, session, data);
        } catch (err) {
          console.error("Invalid WebSocket message payload:", err);
        }
      });

      const cleanup = () => {
        if (!this.sessions.has(server)) return;
        const departingUser = this.sessions.get(server);
        this.sessions.delete(server);

        const nextHost = this.ensureHost();
        this.broadcastParticipants();
        this.broadcast({
          type: "USER_LEFT",
          payload: { user: departingUser, hostUserId: this.hostUserId },
        });
        if (departingUser?.name) {
          this.emitSystemChat(`${departingUser.name} left the session`);
        }
        if (nextHost) {
          this.broadcast({
            type: "HOST_UPDATED",
            payload: { hostUserId: this.hostUserId, hostName: nextHost.name },
          });
          this.emitSystemChat(`${nextHost.name} is now the host`);
        }
      };

      server.addEventListener("close", cleanup);
      server.addEventListener("error", cleanup);

      server.send(
        JSON.stringify({
          type: "INIT_ROOM",
          payload: {
            roomState: this.getComputedState(),
            participants: this.getParticipants(),
            yourSession: session,
            hostUserId: this.hostUserId,
            controlMode: this.controlMode,
            queue: this.queue,
            chat: this.chat,
          },
        })
      );

      this.broadcast(
        {
          type: "USER_JOINED",
          payload: {
            user: session,
            participants: this.getParticipants(),
            hostUserId: this.hostUserId,
          },
        },
        server
      );
      this.emitSystemChat(`${session.name} joined the room`);

      return new Response(null, {
        status: 101,
        webSocket: client,
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        roomState: this.getComputedState(),
        participantCount: this.sessions.size,
        participants: this.getParticipants(),
      }),
      {
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  handleMessage(senderWs, sender, data) {
    const { type, payload = {} } = data;
    const now = Date.now();

    switch (type) {
      case "PING": {
        if (senderWs.readyState === undefined || senderWs.readyState === 1) {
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
        if (!this.canControl(sender)) {
          senderWs.send(
            JSON.stringify({
              type: "ERROR",
              payload: { code: "HOST_ONLY", message: "Only the host can control playback" },
            })
          );
          break;
        }
        const { songId, songData, playlist, currentTime = 0 } = payload;
        const nextPlaylist = Array.isArray(playlist)
          ? playlist.slice(0, MAX_PLAYLIST_ITEMS)
          : this.roomState.playlist;
        this.roomState = {
          songId: songId ?? null,
          songData: songData || null,
          playlist: nextPlaylist,
          isPlaying: true,
          currentTime: Number.isFinite(Number(currentTime)) ? Number(currentTime) : 0,
          updatedAt: now,
          lastActionBy: sender.name,
        };

        this.broadcast(
          {
            type: "PLAY",
            payload: {
              songId: this.roomState.songId,
              songData: this.roomState.songData,
              playlist: this.roomState.playlist,
              currentTime: this.roomState.currentTime,
              timestamp: now,
            },
            sender,
          },
          senderWs
        );
        if (songData?.name) {
          this.emitSystemChat(`${sender.name} played "${songData.name}"`);
        }
        break;
      }

      case "PAUSE": {
        if (!this.canControl(sender)) break;
        const currentTime =
          payload.currentTime !== undefined && Number.isFinite(Number(payload.currentTime))
            ? Number(payload.currentTime)
            : this.getComputedTime();
        this.roomState.isPlaying = false;
        this.roomState.currentTime = currentTime;
        this.roomState.updatedAt = now;
        this.roomState.lastActionBy = sender.name;

        this.broadcast(
          { type: "PAUSE", payload: { currentTime, timestamp: now }, sender },
          senderWs
        );
        break;
      }

      case "RESUME": {
        if (!this.canControl(sender)) break;
        const currentTime =
          payload.currentTime !== undefined && Number.isFinite(Number(payload.currentTime))
            ? Number(payload.currentTime)
            : this.roomState.currentTime;
        this.roomState.isPlaying = true;
        this.roomState.currentTime = currentTime;
        this.roomState.updatedAt = now;
        this.roomState.lastActionBy = sender.name;

        this.broadcast(
          { type: "RESUME", payload: { currentTime, timestamp: now }, sender },
          senderWs
        );
        break;
      }

      case "SEEK": {
        if (!this.canControl(sender)) break;
        const currentTime = Number.isFinite(Number(payload.currentTime))
          ? Math.max(0, Number(payload.currentTime))
          : 0;
        this.roomState.currentTime = currentTime;
        this.roomState.updatedAt = now;
        this.roomState.lastActionBy = sender.name;

        this.broadcast(
          { type: "SEEK", payload: { currentTime, timestamp: now }, sender },
          senderWs
        );
        break;
      }

      case "QUEUE_ADD": {
        const song = sanitizeSong(payload.song, sender);
        if (!song) break;
        if (this.queue.some((q) => q.id === song.id)) break;
        if (this.queue.length >= MAX_QUEUE_ITEMS) break;
        this.queue = sortQueue([...this.queue, song]);
        this.broadcast({ type: "QUEUE_UPDATE", payload: { queue: this.queue } });
        this.emitSystemChat(`${sender.name} queued "${song.name}"`);
        break;
      }

      case "QUEUE_VOTE": {
        const songId = String(payload.songId || "").trim();
        if (!songId) break;
        this.queue = sortQueue(
          this.queue.map((item) => {
            if (item.id !== songId) return item;
            const votes = new Set(item.votes || []);
            if (votes.has(sender.userId)) votes.delete(sender.userId);
            else votes.add(sender.userId);
            return { ...item, votes: Array.from(votes) };
          })
        );
        this.broadcast({ type: "QUEUE_UPDATE", payload: { queue: this.queue } });
        break;
      }

      case "QUEUE_REMOVE": {
        const songId = String(payload.songId || "").trim();
        if (!songId) break;
        const target = this.queue.find((q) => q.id === songId);
        if (!target) break;
        if (sender.userId !== this.hostUserId && target.addedById !== sender.userId) break;
        this.queue = this.queue.filter((q) => q.id !== songId);
        this.broadcast({ type: "QUEUE_UPDATE", payload: { queue: this.queue } });
        break;
      }

      case "QUEUE_PLAY_NOW": {
        if (!this.canControl(sender)) break;
        const songId = String(payload.songId || "").trim();
        const song = this.queue.find((q) => q.id === songId);
        if (!song) break;
        this.queue = this.queue.filter((q) => q.id !== songId);
        this.roomState = {
          songId: song.id,
          songData: song,
          playlist: this.roomState.playlist,
          isPlaying: true,
          currentTime: 0,
          updatedAt: now,
          lastActionBy: sender.name,
        };
        this.broadcast({ type: "QUEUE_UPDATE", payload: { queue: this.queue } });
        this.broadcast({
          type: "PLAY",
          payload: {
            songId: song.id,
            songData: song,
            playlist: this.roomState.playlist,
            currentTime: 0,
            timestamp: now,
          },
          sender,
        });
        this.emitSystemChat(`${sender.name} started "${song.name}"`);
        break;
      }

      case "CHAT_MESSAGE": {
        const text = String(payload.text || "").trim().slice(0, 300);
        if (!text) break;
        const msg = this.appendChat({
          id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
          type: "user",
          text,
          sender: { userId: sender.userId, name: sender.name, avatar: sender.avatar },
          ts: now,
        });
        this.broadcast({ type: "CHAT_MESSAGE", payload: msg });
        break;
      }

      case "SET_CONTROL_MODE": {
        if (sender.userId !== this.hostUserId) break;
        const mode = payload.mode === "host" ? "host" : "everyone";
        this.controlMode = mode;
        this.broadcast({ type: "CONTROL_MODE_UPDATED", payload: { controlMode: mode } });
        this.emitSystemChat(
          mode === "host"
            ? `${sender.name} switched to Host-Only DJ mode`
            : `${sender.name} opened playback to everyone`
        );
        break;
      }

      case "TRANSFER_HOST": {
        if (sender.userId !== this.hostUserId) break;
        const targetId = String(payload.targetUserId || "");
        const target = this.getParticipants().find((p) => p.userId === targetId);
        if (!target) break;
        this.hostUserId = target.userId;
        this.broadcast({
          type: "HOST_UPDATED",
          payload: { hostUserId: this.hostUserId, hostName: target.name },
        });
        this.emitSystemChat(`${sender.name} made ${target.name} the host`);
        break;
      }

      case "KICK_USER": {
        if (sender.userId !== this.hostUserId) break;
        const targetId = String(payload.targetUserId || "");
        if (!targetId || targetId === sender.userId) break;
        for (const [ws, sess] of this.sessions) {
          if (sess.userId === targetId) {
            try {
              ws.send(JSON.stringify({ type: "KICKED", payload: { by: sender.name } }));
              ws.close(4001, "Removed by host");
            } catch {
              // ignore
            }
            this.sessions.delete(ws);
          }
        }
        this.broadcastParticipants();
        break;
      }

      case "REQUEST_SYNC": {
        if (senderWs.readyState === undefined || senderWs.readyState === 1) {
          senderWs.send(
            JSON.stringify({
              type: "SYNC_STATE",
              payload: this.getComputedState(),
            })
          );
        }
        break;
      }

      case "REACTION": {
        const emoji = String(payload.emoji || "").slice(0, 16);
        if (!emoji) break;
        this.broadcast({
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
        console.warn("Unknown message type:", type);
    }
  }
}
