export class RoomDurableObject {
  constructor(state, env) {
    this.state = state;
    this.env = env;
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
    for (const [ws] of this.sessions) {
      if (ws !== excludeWs) {
        try {
          ws.send(raw);
        } catch (err) {
          console.error("Failed to send to client:", err);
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

    // Check if this is a WebSocket upgrade request
    const upgradeHeader = request.headers.get("Upgrade");
    if (upgradeHeader === "websocket") {
      const webSocketPair = new WebSocketPair();
      const [client, server] = Object.values(webSocketPair);

      server.accept();

      const userId = url.searchParams.get("userId") || `user_${Math.random().toString(36).slice(2, 8)}`;
      const userName = url.searchParams.get("userName") || "Music Lover";
      const userAvatar = url.searchParams.get("userAvatar") || "";

      const session = {
        userId,
        name: userName,
        avatar: userAvatar,
        joinedAt: Date.now(),
      };

      this.sessions.set(server, session);

      // Listen to incoming messages
      server.addEventListener("message", (event) => {
        try {
          const data = JSON.parse(event.data);
          this.handleMessage(server, session, data);
        } catch (err) {
          console.error("Invalid WebSocket message payload:", err);
        }
      });

      const cleanup = () => {
        if (this.sessions.has(server)) {
          const departingUser = this.sessions.get(server);
          this.sessions.delete(server);
          this.broadcastParticipants();
          this.broadcast({
            type: "USER_LEFT",
            payload: {
              user: departingUser,
            },
          });
        }
      };

      server.addEventListener("close", cleanup);
      server.addEventListener("error", cleanup);

      // Send initial room state to newly joined user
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

      // Notify other participants that a new user joined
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

    // Standard HTTP response for checking room status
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
          "Access-Control-Allow-Origin": "*",
        },
      }
    );
  }

  handleMessage(senderWs, sender, data) {
    const { type, payload = {} } = data;

    switch (type) {
      case "PLAY": {
        const { songId, songData, playlist, currentTime = 0 } = payload;
        this.roomState = {
          songId,
          songData: songData || null,
          playlist: Array.isArray(playlist) ? playlist : this.roomState.playlist,
          isPlaying: true,
          currentTime,
          updatedAt: Date.now(),
          lastActionBy: sender.name,
        };

        this.broadcast(
          {
            type: "PLAY",
            payload: {
              songId,
              songData: this.roomState.songData,
              playlist: this.roomState.playlist,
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
        const currentTime = payload.currentTime !== undefined ? payload.currentTime : this.getComputedTime();
        this.roomState.isPlaying = false;
        this.roomState.currentTime = currentTime;
        this.roomState.updatedAt = Date.now();
        this.roomState.lastActionBy = sender.name;

        this.broadcast(
          {
            type: "PAUSE",
            payload: {
              currentTime,
              timestamp: Date.now(),
            },
            sender,
          },
          senderWs
        );
        break;
      }

      case "RESUME": {
        const currentTime = payload.currentTime !== undefined ? payload.currentTime : this.roomState.currentTime;
        this.roomState.isPlaying = true;
        this.roomState.currentTime = currentTime;
        this.roomState.updatedAt = Date.now();
        this.roomState.lastActionBy = sender.name;

        this.broadcast(
          {
            type: "RESUME",
            payload: {
              currentTime,
              timestamp: Date.now(),
            },
            sender,
          },
          senderWs
        );
        break;
      }

      case "SEEK": {
        const { currentTime = 0 } = payload;
        this.roomState.currentTime = currentTime;
        this.roomState.updatedAt = Date.now();
        this.roomState.lastActionBy = sender.name;

        this.broadcast(
          {
            type: "SEEK",
            payload: {
              currentTime,
              timestamp: Date.now(),
            },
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
            payload: this.getComputedState(),
          })
        );
        break;
      }

      case "REACTION": {
        this.broadcast({
          type: "REACTION",
          payload: {
            emoji: payload.emoji,
            sender,
          },
        });
        break;
      }

      default:
        console.warn("Unknown message type:", type);
    }
  }
}
