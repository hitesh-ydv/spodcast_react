import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import axios from "axios";
import { useAudio } from "./AudioContext";
import { useCurrentUser } from "@/hooks/service";
import { getArtistNames, getImageUrl, getSongId } from "@/utils/media";
import { notify } from "@/utils/toast";

const RoomContext = createContext();
const API_URL2 = import.meta.env.VITE_API_URL2 || "http://127.0.0.1:8787";
const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 12000];
const MAX_ACTIVE_REACTIONS = 8;

function getWebSocketUrl(roomId, user) {
  const wsProto = API_URL2.startsWith("https") ? "wss" : "ws";
  const host = API_URL2.replace(/^https?:\/\//, "").replace(/\/+$/, "");

  const params = new URLSearchParams({
    userId:
      user?.userid ||
      user?.google_id ||
      `guest_${Math.random().toString(36).slice(2, 7)}`,
    userName: user?.name || "Music Guest",
    userAvatar: user?.avatar || "",
  });

  return `${wsProto}://${host}/api/room/${roomId}/ws?${params.toString()}`;
}

export const RoomProvider = ({ children }) => {
  const {
    playSong,
    audioRef,
    registerSyncHandler,
    setRoomActive,
    currentSong,
    isPlaying,
  } = useAudio();
  const { data: currentUser } = useCurrentUser();

  const [room, setRoom] = useState(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [latencyMs, setLatencyMs] = useState(null);
  const [hostUserId, setHostUserId] = useState(null);
  const [controlMode, setControlModeState] = useState("everyone");
  const [queue, setQueue] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [reactions, setReactions] = useState([]);
  const [yourSession, setYourSession] = useState(null);

  const wsRef = useRef(null);
  const intentionalCloseRef = useRef(false);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef(null);
  const pingIntervalRef = useRef(null);
  const syncIntervalRef = useRef(null);
  const roomIdRef = useRef(null);
  const chatOpenRef = useRef(false);
  const autoJoinedRef = useRef(false);
  const latestStateRef = useRef({
    currentSong: null,
    isPlaying: false,
    hostUserId: null,
    controlMode: "everyone",
    yourUserId: null,
  });

  const isHost = Boolean(
    yourSession?.userId && hostUserId && yourSession.userId === hostUserId
  );
  const canControlPlayback = controlMode !== "host" || isHost;

  useEffect(() => {
    latestStateRef.current = {
      currentSong,
      isPlaying,
      hostUserId,
      controlMode,
      yourUserId: yourSession?.userId || null,
    };
  }, [currentSong, isPlaying, hostUserId, controlMode, yourSession?.userId]);

  const clearHeartbeatTimers = useCallback(() => {
    if (pingIntervalRef.current) {
      clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
    if (syncIntervalRef.current) {
      clearInterval(syncIntervalRef.current);
      syncIntervalRef.current = null;
    }
  }, []);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const resetRoomData = useCallback(() => {
    setRoom(null);
    setIsConnecting(false);
    setIsReconnecting(false);
    setLatencyMs(null);
    setHostUserId(null);
    setControlModeState("everyone");
    setQueue([]);
    setChatMessages([]);
    setUnreadChatCount(0);
    setYourSession(null);
    roomIdRef.current = null;
  }, []);

  const sendFrame = useCallback((type, payload = {}) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type, payload }));
      return true;
    }
    return false;
  }, []);

  const pushFloatingReaction = useCallback((emoji, senderName, id) => {
    const rid = id || `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const xOffset = Math.round(Math.random() * 56) - 28;
    setReactions((prev) => [
      ...prev.slice(-(MAX_ACTIVE_REACTIONS - 1)),
      { id: rid, emoji, sender: senderName || "Listener", xOffset },
    ]);
    setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== rid));
    }, 2400);
  }, []);

  const applyDriftSync = useCallback(
    (roomState) => {
      if (!roomState?.songId) return;
      let targetTime = Number(roomState.currentTime) || 0;
      if (roomState.isPlaying && roomState.serverTime) {
        targetTime += Math.max(0, (Date.now() - roomState.serverTime) / 1000);
      }

      const currId = getSongId(latestStateRef.current.currentSong);
      if (currId !== String(roomState.songId)) {
        playSong(
          roomState.songId,
          roomState.playlist || [],
          Boolean(roomState.isPlaying),
          true,
          targetTime
        );
        return;
      }

      const el = audioRef.current;
      if (!el) return;
      if (roomState.isPlaying && el.paused) {
        el.currentTime = targetTime;
        el.play().catch(() => {});
      } else if (!roomState.isPlaying && !el.paused) {
        el.pause();
        el.currentTime = targetTime;
      } else if (Math.abs((el.currentTime || 0) - targetTime) > 2.2) {
        el.currentTime = targetTime;
      }
    },
    [playSong, audioRef]
  );

  // Clean up WebSocket and timers on unmount
  useEffect(() => {
    return () => {
      intentionalCloseRef.current = true;
      clearReconnectTimer();
      clearHeartbeatTimers();
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [clearReconnectTimer, clearHeartbeatTimers]);

  const connectToRoom = useCallback(
    (roomId, isCreator = false, isRetry = false) => {
      if (!roomId) return;
      const normalizedRoomId = roomId.trim().toUpperCase();

      clearReconnectTimer();
      clearHeartbeatTimers();
      intentionalCloseRef.current = false;
      roomIdRef.current = normalizedRoomId;

      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }

      if (isRetry) setIsReconnecting(true);
      else setIsConnecting(true);

      const wsUrl = getWebSocketUrl(normalizedRoomId, currentUser);
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        reconnectAttemptRef.current = 0;
        setIsConnecting(false);
        setIsReconnecting(false);
        setRoom((prev) => ({
          ...(prev || {}),
          id: normalizedRoomId,
          code: normalizedRoomId,
          isConnected: true,
          isHost: isCreator || prev?.isHost || false,
          participants: prev?.participants || [],
        }));

        sendFrame("PING", { clientTs: Date.now() });
        pingIntervalRef.current = setInterval(() => {
          sendFrame("PING", { clientTs: Date.now() });
        }, 10000);
        syncIntervalRef.current = setInterval(() => {
          sendFrame("REQUEST_SYNC");
        }, 15000);

        if (!isRetry) {
          notify.success(`Joined room ${normalizedRoomId}`, {
            id: "room-connected",
            icon: "🎧",
          });
        } else {
          notify.success("Reconnected to room", { id: "room-connected" });
        }
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          const { type, payload, sender } = data;

          switch (type) {
            case "PONG": {
              const rtt = Math.max(1, Date.now() - (payload?.clientTs || Date.now()));
              setLatencyMs(rtt);
              break;
            }

            case "INIT_ROOM": {
              const {
                roomState,
                participants,
                yourSession: sess,
                hostUserId: hId,
                controlMode: mode,
                queue: q,
                chat: cHistory,
              } = payload || {};

              if (sess) setYourSession(sess);
              if (hId) setHostUserId(hId);
              if (mode) setControlModeState(mode);
              if (Array.isArray(q)) setQueue(q);
              if (Array.isArray(cHistory)) setChatMessages(cHistory);

              setRoom((prev) => ({
                ...(prev || {}),
                id: normalizedRoomId,
                code: normalizedRoomId,
                isConnected: true,
                participants: participants || [],
                nowPlaying: roomState,
              }));

              if (roomState?.songId) {
                applyDriftSync(roomState);
              }
              break;
            }

            case "SYNC_STATE": {
              if (payload?.hostUserId) setHostUserId(payload.hostUserId);
              if (payload?.controlMode) setControlModeState(payload.controlMode);
              if (Array.isArray(payload?.queue)) setQueue(payload.queue);
              applyDriftSync(payload);
              break;
            }

            case "PLAY": {
              if (sender?.name) {
                notify.info(`${sender.name} changed the track`, {
                  id: "room-play",
                  icon: "🎵",
                });
              }
              playSong(
                payload.songId,
                payload.playlist || [],
                true,
                true,
                payload.currentTime || 0
              );
              break;
            }

            case "PAUSE": {
              if (audioRef.current) {
                audioRef.current.pause();
                if (payload.currentTime !== undefined) {
                  audioRef.current.currentTime = payload.currentTime;
                }
              }
              if (sender?.name) {
                notify.info(`${sender.name} paused`, { id: "room-pause" });
              }
              break;
            }

            case "RESUME": {
              if (audioRef.current) {
                const elapsed = payload.timestamp
                  ? (Date.now() - payload.timestamp) / 1000
                  : 0;
                if (payload.currentTime !== undefined) {
                  audioRef.current.currentTime =
                    payload.currentTime + Math.max(0, elapsed);
                }
                audioRef.current.play().catch(() => {});
              }
              if (sender?.name) {
                notify.info(`${sender.name} resumed playback`, {
                  id: "room-resume",
                });
              }
              break;
            }

            case "SEEK": {
              if (audioRef.current && payload.currentTime !== undefined) {
                audioRef.current.currentTime = payload.currentTime;
              }
              break;
            }

            case "QUEUE_UPDATE": {
              if (Array.isArray(payload?.queue)) setQueue(payload.queue);
              break;
            }

            case "CHAT_MESSAGE": {
              if (!payload?.id) break;
              setChatMessages((prev) => [...prev.slice(-59), payload]);
              if (payload.type === "user" && !chatOpenRef.current) {
                const myId = latestStateRef.current.yourUserId;
                if (!myId || payload.sender?.userId !== myId) {
                  setUnreadChatCount((n) => n + 1);
                }
              }
              break;
            }

            case "CONTROL_MODE_UPDATED": {
              if (payload?.controlMode) setControlModeState(payload.controlMode);
              break;
            }

            case "HOST_UPDATED": {
              if (payload?.hostUserId) setHostUserId(payload.hostUserId);
              if (payload?.hostName) {
                notify.info(`${payload.hostName} is now the host`, {
                  id: "room-host",
                  icon: "👑",
                });
              }
              break;
            }

            case "KICKED": {
              intentionalCloseRef.current = true;
              clearReconnectTimer();
              clearHeartbeatTimers();
              resetRoomData();
              notify.error(
                payload?.by
                  ? `${payload.by} removed you from the room`
                  : "You were removed from the room",
                { id: "room-kick" }
              );
              break;
            }

            case "ERROR": {
              if (payload?.message) {
                notify.info(payload.message, { id: "room-perm" });
              }
              break;
            }

            case "PARTICIPANTS_UPDATE": {
              if (payload?.hostUserId) setHostUserId(payload.hostUserId);
              setRoom((prev) =>
                prev
                  ? { ...prev, participants: payload.participants || [] }
                  : null
              );
              break;
            }

            case "USER_JOINED": {
              if (payload?.hostUserId) setHostUserId(payload.hostUserId);
              if (payload.user?.name) {
                notify.info(`${payload.user.name} joined the room`, {
                  id: "room-user",
                });
              }
              setRoom((prev) =>
                prev
                  ? {
                      ...prev,
                      participants: payload.participants || prev.participants,
                    }
                  : null
              );
              break;
            }

            case "USER_LEFT": {
              if (payload?.hostUserId) setHostUserId(payload.hostUserId);
              if (payload.user?.name) {
                notify.info(`${payload.user.name} left the room`, {
                  id: "room-user",
                });
              }
              if (payload.participants) {
                setRoom((prev) =>
                  prev ? { ...prev, participants: payload.participants } : null
                );
              }
              break;
            }

            case "REACTION": {
              const senderName =
                payload?.sender?.name || sender?.name || "Listener";
              if (payload?.emoji) {
                pushFloatingReaction(payload.emoji, senderName, payload.id);
              }
              break;
            }

            default:
              break;
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {
        setIsConnecting(false);
      };

      ws.onclose = () => {
        clearHeartbeatTimers();
        setIsConnecting(false);

        if (intentionalCloseRef.current || !roomIdRef.current) {
          return;
        }

        setRoom((prev) => (prev ? { ...prev, isConnected: false } : null));

        const attempt = reconnectAttemptRef.current;
        if (attempt < RECONNECT_DELAYS_MS.length) {
          const delay = RECONNECT_DELAYS_MS[attempt];
          reconnectAttemptRef.current = attempt + 1;
          setIsReconnecting(true);
          reconnectTimerRef.current = setTimeout(() => {
            if (!intentionalCloseRef.current && roomIdRef.current) {
              connectToRoom(roomIdRef.current, false, true);
            }
          }, delay);
        } else {
          setIsReconnecting(false);
          notify.error("Lost connection to room", { id: "room-err" });
        }
      };
    },
    [
      currentUser,
      playSong,
      audioRef,
      clearReconnectTimer,
      clearHeartbeatTimers,
      sendFrame,
      applyDriftSync,
      resetRoomData,
      pushFloatingReaction,
    ]
  );

  // Resync smoothly when user returns to the browser tab
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && roomIdRef.current) {
        sendFrame("REQUEST_SYNC");
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [sendFrame]);

  // Tell AudioContext when a Listen Together room is live so crossfade & speed pause cleanly
  useEffect(() => {
    setRoomActive?.(Boolean(room?.isConnected));
  }, [room?.isConnected, setRoomActive]);

  // Sync local audio actions to room
  useEffect(() => {
    if (!registerSyncHandler) return;

    registerSyncHandler({
      onPlay: (songId, playlist) => {
        if (wsRef.current?.readyState !== WebSocket.OPEN) return;
        const { controlMode: mode, hostUserId: hId, yourUserId } = latestStateRef.current;
        if (mode === "host" && yourUserId !== hId) {
          notify.info("Host-Only DJ mode is active — add songs to the Queue instead!", {
            id: "room-perm",
          });
          return;
        }
        const minimalPlaylist = Array.isArray(playlist)
          ? playlist.slice(0, 40).map((s) => ({
              id: s.id || s.song_id,
              name: s.name || s.title,
              artists: s.artists,
            }))
          : [];
        const matched = Array.isArray(playlist)
          ? playlist.find((s) => String(s.id || s.song_id) === String(songId))
          : null;
        sendFrame("PLAY", {
          songId,
          songData: matched
            ? {
                id: String(matched.id || matched.song_id),
                name: matched.name || matched.title || "",
                artists: getArtistNames(matched),
                image: getImageUrl(matched.image, 1),
              }
            : null,
          playlist: minimalPlaylist,
          currentTime: 0,
        });
      },
      onPause: (currentTime) => sendFrame("PAUSE", { currentTime }),
      onResume: (currentTime) => sendFrame("RESUME", { currentTime }),
      onSeek: (currentTime) => sendFrame("SEEK", { currentTime }),
    });
  }, [registerSyncHandler, sendFrame]);

  const createRoom = useCallback(async () => {
    try {
      setIsConnecting(true);
      const res = await axios.post(`${API_URL2}/api/room/create`);
      const { roomId } = res.data;

      connectToRoom(roomId, true);

      if (currentSong?.id && isPlaying) {
        setTimeout(() => {
          sendFrame("PLAY", {
            songId: currentSong.id,
            songData: {
              id: String(currentSong.id),
              name: currentSong.name || "",
              artists: getArtistNames(currentSong),
              image: getImageUrl(currentSong.image, 1),
            },
            playlist: [],
            currentTime: audioRef.current?.currentTime || 0,
          });
        }, 550);
      }

      return roomId;
    } catch {
      const fallbackCode = Math.random()
        .toString(36)
        .substring(2, 8)
        .toUpperCase();
      connectToRoom(fallbackCode, true);
      return fallbackCode;
    }
  }, [connectToRoom, currentSong, isPlaying, audioRef, sendFrame]);

  const joinRoom = useCallback(
    (code) => {
      if (!code || !code.trim()) return false;
      connectToRoom(code.trim().toUpperCase(), false);
      return true;
    },
    [connectToRoom]
  );

  const leaveRoom = useCallback(() => {
    intentionalCloseRef.current = true;
    clearReconnectTimer();
    clearHeartbeatTimers();
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    resetRoomData();
    notify.info("Left listening session", { id: "room-left" });
  }, [clearReconnectTimer, clearHeartbeatTimers, resetRoomData]);

  const sendReaction = useCallback(
    (emoji) => sendFrame("REACTION", { emoji }),
    [sendFrame]
  );

  const sendChat = useCallback(
    (text) => {
      const clean = String(text || "").trim();
      if (!clean) return false;
      return sendFrame("CHAT_MESSAGE", { text: clean });
    },
    [sendFrame]
  );

  const addToRoomQueue = useCallback(
    (song) => {
      const id = getSongId(song);
      if (!id) return false;
      return sendFrame("QUEUE_ADD", {
        song: {
          id,
          name: song.name || song.title || "Untitled",
          artists: getArtistNames(song),
          image: getImageUrl(song.image, 1),
          duration: Number(song.duration) || 0,
        },
      });
    },
    [sendFrame]
  );

  const voteRoomQueue = useCallback(
    (songId) => sendFrame("QUEUE_VOTE", { songId }),
    [sendFrame]
  );

  const removeFromRoomQueue = useCallback(
    (songId) => sendFrame("QUEUE_REMOVE", { songId }),
    [sendFrame]
  );

  const playFromRoomQueue = useCallback(
    (songId) => sendFrame("QUEUE_PLAY_NOW", { songId }),
    [sendFrame]
  );

  const setControlMode = useCallback(
    (mode) => sendFrame("SET_CONTROL_MODE", { mode }),
    [sendFrame]
  );

  const transferHost = useCallback(
    (targetUserId) => sendFrame("TRANSFER_HOST", { targetUserId }),
    [sendFrame]
  );

  const kickUser = useCallback(
    (targetUserId) => sendFrame("KICK_USER", { targetUserId }),
    [sendFrame]
  );

  const requestResync = useCallback(() => {
    const ok = sendFrame("REQUEST_SYNC");
    if (ok) notify.success("Synced with room!", { id: "room-sync" });
  }, [sendFrame]);

  const setChatOpen = useCallback((isOpen) => {
    chatOpenRef.current = Boolean(isOpen);
    if (isOpen) setUnreadChatCount(0);
  }, []);

  // Auto-join from ?room=XYZ once
  useEffect(() => {
    if (autoJoinedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get("room");
    if (roomParam) {
      autoJoinedRef.current = true;
      joinRoom(roomParam);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, [joinRoom]);

  const value = useMemo(
    () => ({
      room,
      isConnecting,
      isReconnecting,
      latencyMs,
      hostUserId,
      isHost,
      controlMode,
      canControlPlayback,
      queue,
      chatMessages,
      unreadChatCount,
      reactions,
      yourSession,
      createRoom,
      joinRoom,
      leaveRoom,
      sendReaction,
      sendChat,
      addToRoomQueue,
      voteRoomQueue,
      removeFromRoomQueue,
      playFromRoomQueue,
      setControlMode,
      transferHost,
      kickUser,
      requestResync,
      setChatOpen,
      currentUser,
    }),
    [
      room,
      isConnecting,
      isReconnecting,
      latencyMs,
      hostUserId,
      isHost,
      controlMode,
      canControlPlayback,
      queue,
      chatMessages,
      unreadChatCount,
      reactions,
      yourSession,
      createRoom,
      joinRoom,
      leaveRoom,
      sendReaction,
      sendChat,
      addToRoomQueue,
      voteRoomQueue,
      removeFromRoomQueue,
      playFromRoomQueue,
      setControlMode,
      transferHost,
      kickUser,
      requestResync,
      setChatOpen,
      currentUser,
    ]
  );

  return <RoomContext.Provider value={value}>{children}</RoomContext.Provider>;
};

export const useRoom = () => useContext(RoomContext);
