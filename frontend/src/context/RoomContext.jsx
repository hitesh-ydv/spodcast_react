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
import { notify } from "@/utils/toast";

const RoomContext = createContext();
const API_URL2 = import.meta.env.VITE_API_URL2 || "http://127.0.0.1:8787";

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
  const [latestReaction, setLatestReaction] = useState(null);

  const wsRef = useRef(null);
  const reactionTimerRef = useRef(null);
  const autoJoinedRef = useRef(false);

  // Clean up WebSocket and timers on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (reactionTimerRef.current) {
        clearTimeout(reactionTimerRef.current);
      }
    };
  }, []);

  const connectToRoom = useCallback(
    (roomId, isCreator = false) => {
      if (!roomId) return;
      const normalizedRoomId = roomId.trim().toUpperCase();

      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      setIsConnecting(true);

      const wsUrl = getWebSocketUrl(normalizedRoomId, currentUser);
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setIsConnecting(false);
        setRoom((prev) => ({
          ...(prev || {}),
          id: normalizedRoomId,
          code: normalizedRoomId,
          isConnected: true,
          isHost: isCreator || prev?.isHost || false,
          participants: prev?.participants || [],
        }));

        notify.success(`Joined room ${normalizedRoomId}`, {
          id: "room-connected",
          icon: "🎧",
        });
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          const { type, payload, sender } = data;

          switch (type) {
            case "INIT_ROOM": {
              const { roomState, participants } = payload || {};
              setRoom((prev) => ({
                ...(prev || {}),
                id: normalizedRoomId,
                code: normalizedRoomId,
                isConnected: true,
                participants: participants || [],
                nowPlaying: roomState,
              }));

              if (roomState?.songId) {
                let targetTime = roomState.currentTime || 0;
                if (roomState.isPlaying && roomState.serverTime) {
                  const elapsed = (Date.now() - roomState.serverTime) / 1000;
                  targetTime += Math.max(0, elapsed);
                }
                playSong(
                  roomState.songId,
                  roomState.playlist || [],
                  roomState.isPlaying,
                  true,
                  targetTime
                );
              }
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

            case "PARTICIPANTS_UPDATE": {
              setRoom((prev) =>
                prev
                  ? { ...prev, participants: payload.participants || [] }
                  : null
              );
              break;
            }

            case "USER_JOINED": {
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
              setLatestReaction({
                id: Date.now(),
                emoji: payload.emoji,
                sender: sender?.name || "Listener",
              });
              if (reactionTimerRef.current) {
                clearTimeout(reactionTimerRef.current);
              }
              reactionTimerRef.current = setTimeout(() => {
                setLatestReaction(null);
              }, 2100);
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
        notify.error("Room connection failed", { id: "room-err" });
      };

      ws.onclose = () => {
        setIsConnecting(false);
        setRoom((prev) => (prev ? { ...prev, isConnected: false } : null));
      };
    },
    [currentUser, playSong, audioRef]
  );

  // Tell AudioContext when a Listen Together room is live so crossfade pauses cleanly
  useEffect(() => {
    setRoomActive?.(Boolean(room?.isConnected));
  }, [room?.isConnected, setRoomActive]);

  // Sync local audio actions to room
  useEffect(() => {
    if (!registerSyncHandler) return;

    registerSyncHandler({
      onPlay: (songId, playlist) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          const minimalPlaylist = Array.isArray(playlist)
            ? playlist.slice(0, 40).map((s) => ({
                id: s.id || s.song_id,
                name: s.name || s.title,
                artists: s.artists,
              }))
            : [];
          wsRef.current.send(
            JSON.stringify({
              type: "PLAY",
              payload: { songId, playlist: minimalPlaylist, currentTime: 0 },
            })
          );
        }
      },
      onPause: (currentTime) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: "PAUSE", payload: { currentTime } })
          );
        }
      },
      onResume: (currentTime) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: "RESUME", payload: { currentTime } })
          );
        }
      },
      onSeek: (currentTime) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: "SEEK", payload: { currentTime } })
          );
        }
      },
    });
  }, [registerSyncHandler]);

  const createRoom = useCallback(async () => {
    try {
      setIsConnecting(true);
      const res = await axios.post(`${API_URL2}/api/room/create`);
      const { roomId } = res.data;

      connectToRoom(roomId, true);

      if (currentSong?.id && isPlaying) {
        setTimeout(() => {
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({
                type: "PLAY",
                payload: {
                  songId: currentSong.id,
                  playlist: [],
                  currentTime: audioRef.current?.currentTime || 0,
                },
              })
            );
          }
        }, 500);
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
  }, [connectToRoom, currentSong?.id, isPlaying, audioRef]);

  const joinRoom = useCallback(
    (code) => {
      if (!code || !code.trim()) return false;
      connectToRoom(code.trim().toUpperCase(), false);
      return true;
    },
    [connectToRoom]
  );

  const leaveRoom = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setRoom(null);
    setIsConnecting(false);
    notify.info("Left listening session", { id: "room-left" });
  }, []);

  const sendReaction = useCallback((emoji) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: "REACTION", payload: { emoji } })
      );
    }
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
      createRoom,
      joinRoom,
      leaveRoom,
      sendReaction,
      latestReaction,
      currentUser,
    }),
    [
      room,
      isConnecting,
      createRoom,
      joinRoom,
      leaveRoom,
      sendReaction,
      latestReaction,
      currentUser,
    ]
  );

  return <RoomContext.Provider value={value}>{children}</RoomContext.Provider>;
};

export const useRoom = () => useContext(RoomContext);
