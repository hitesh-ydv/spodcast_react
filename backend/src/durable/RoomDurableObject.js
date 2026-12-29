import { DurableObject } from "cloudflare:workers";

const MAX_PLAYLIST_ITEMS = 200;

export class RoomDurableObject extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sessions = new Map(); // WebSocket -> { userId, name, avatar, joinedAt }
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
    };
  }

  getParticipants() {
    return Array.from(this.sessions.values());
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
      const participants = this.getParticipants();
      const updateMsg = JSON.stringify({
        type: "PARTICIPANTS_UPDATE",
        payload: { participants, count: participants.length },
      });
      for (const [ws] of this.sessions) {
        try {
          ws.send(updateMsg);
        } catch {
          this.sessions.delete(ws);
        }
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
      },
    });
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
        this.broadcastParticipants();
        this.broadcast({
          type: "USER_LEFT",
          payload: { user: departingUser },
        });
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
          },
        })
      );

      this.broadcast(
        {
          type: "USER_JOINED",
          payload: {
            user: session,
            participants: this.getParticipants(),
          },
        },
        server
      );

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
        headers: {
          "Content-Type": "application/json",
        },
      }
    );
  }

  handleMessage(senderWs, sender, data) {
    const { type, payload = {} } = data;
    const now = Date.now();

    switch (type) {
      case "PLAY": {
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
        break;
      }

      case "PAUSE": {
        const currentTime =
          payload.currentTime !== undefined && Number.isFinite(Number(payload.currentTime))
            ? Number(payload.currentTime)
            : this.getComputedTime();
        this.roomState.isPlaying = false;
        this.roomState.currentTime = currentTime;
        this.roomState.updatedAt = now;
        this.roomState.lastActionBy = sender.name;

        this.broadcast(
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
            : this.roomState.currentTime;
        this.roomState.isPlaying = true;
        this.roomState.currentTime = currentTime;
        this.roomState.updatedAt = now;
        this.roomState.lastActionBy = sender.name;

        this.broadcast(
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
        this.roomState.currentTime = currentTime;
        this.roomState.updatedAt = now;
        this.roomState.lastActionBy = sender.name;

        this.broadcast(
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
          payload: { emoji, sender },
        });
        break;
      }

      default:
        console.warn("Unknown message type:", type);
    }
  }
}
