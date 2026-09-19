import { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import toast from "react-hot-toast";
import { useAudio } from "./AudioContext";
import axios from "axios";

const RoomContext = createContext();

const API_URL2 = import.meta.env.VITE_API_URL2 || "http://127.0.0.1:8787";

// Helper to construct WebSocket URL
function getWebSocketUrl(roomId, user) {
  const wsProto = API_URL2.startsWith("https") ? "wss" : "ws";
  const host = API_URL2.replace(/^https?:\/\//, "").replace(/\/+$/, "");

  const params = new URLSearchParams({
    userId: user?.userid || user?.google_id || `guest_${Math.random().toString(36).slice(2, 7)}`,
    userName: user?.name || "Music Guest",
    userAvatar: user?.avatar || "",
  });

  return `${wsProto}://${host}/api/room/${roomId}/ws?${params.toString()}`;
}

export const RoomProvider = ({ children }) => {
  const { playSong, audioRef, registerSyncHandler, currentSong, isPlaying } = useAudio();

  const [room, setRoom] = useState(null); // { id, code, isConnected, participants, isHost, nowPlaying }
  const [isConnecting, setIsConnecting] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [latestReaction, setLatestReaction] = useState(null);

  const wsRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const activeRoomIdRef = useRef(null);

  // Fetch local user details
  useEffect(() => {
    const fetchUser = async () => {
      const stored = localStorage.getItem("user");
      if (stored) {
        try {
          setCurrentUser(JSON.parse(stored));
          return;
        } catch (e) {
          // parse error
        }
      }

      const token = localStorage.getItem("token");
      if (!token) return;

      try {
        const res = await axios.get(`${API_URL2}/api/user/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.data?.user) {
          setCurrentUser(res.data.user);
        }
      } catch (err) {
        console.error("RoomContext: Failed to load user", err);
      }
    };

    fetchUser();
  }, []);

  // Connect to room WebSocket
  const connectToRoom = useCallback(
    (roomId, isCreator = false) => {
      if (!roomId) return;
      const normalizedRoomId = roomId.trim().toUpperCase();

      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      setIsConnecting(true);
      activeRoomIdRef.current = normalizedRoomId;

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

        toast.success(`Connected to Room ${normalizedRoomId}`, {
          id: "room-connected",
          icon: "🎧",
          style: { background: "#181824", color: "#fff", border: "1px solid #2a2a3c" },
        });
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          const { type, payload, sender } = data;

          switch (type) {
            case "INIT_ROOM": {
              const { roomState, participants } = payload;
              setRoom((prev) => ({
                ...(prev || {}),
                id: normalizedRoomId,
                code: normalizedRoomId,
                isConnected: true,
                participants: participants || [],
                nowPlaying: roomState,
              }));

              // If a song is currently playing in the room, immediately sync to it!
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
                  true, // isRemote = true
                  targetTime
                );
              }
              break;
            }

            case "PLAY": {
              if (sender?.name) {
                toast(`Playing next: track in sync`, {
                  id: "room-play",
                  icon: "🎵",
                  style: { background: "#181824", color: "#fff" },
                  duration: 2500,
                });
              }

              playSong(
                payload.songId,
                payload.playlist || [],
                true,
                true, // isRemote = true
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
                toast(`${sender.name} paused`, {
                  id: "room-pause",
                  icon: "⏸️",
                  style: { background: "#181824", color: "#fff" },
                  duration: 2000,
                });
              }
              break;
            }

            case "RESUME": {
              if (audioRef.current) {
                const elapsed = payload.timestamp ? (Date.now() - payload.timestamp) / 1000 : 0;
                if (payload.currentTime !== undefined) {
                  audioRef.current.currentTime = payload.currentTime + Math.max(0, elapsed);
                }
                audioRef.current.play().catch((e) => console.log("Resume play error:", e));
              }
              if (sender?.name) {
                toast(`${sender.name} resumed playback`, {
                  id: "room-resume",
                  icon: "▶️",
                  style: { background: "#181824", color: "#fff" },
                  duration: 2000,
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
              setRoom((prev) => (prev ? { ...prev, participants: payload.participants || [] } : null));
              break;
            }

            case "USER_JOINED": {
              if (payload.user?.name) {
                toast(`${payload.user.name} joined the room!`, {
                  icon: "👋",
                  style: { background: "#181824", color: "#fff" },
                });
              }
              setRoom((prev) => (prev ? { ...prev, participants: payload.participants || prev.participants } : null));
              break;
            }

            case "USER_LEFT": {
              if (payload.user?.name) {
                toast(`${payload.user.name} left the room`, {
                  icon: "🚶",
                  style: { background: "#181824", color: "#fff" },
                });
              }
              break;
            }

            case "REACTION": {
              setLatestReaction({
                id: Date.now(),
                emoji: payload.emoji,
                sender: sender?.name || "Someone",
              });
              break;
            }

            default:
              break;
          }
        } catch (err) {
          console.error("RoomContext onmessage error:", err);
        }
      };

      ws.onerror = (err) => {
        console.error("Room WebSocket error:", err);
        setIsConnecting(false);
      };

      ws.onclose = () => {
        setIsConnecting(false);
        setRoom((prev) => (prev ? { ...prev, isConnected: false } : null));
      };
    },
    [currentUser, playSong, audioRef]
  );

  // Register audio sync hooks so user actions automatically broadcast to room
  useEffect(() => {
    if (!registerSyncHandler) return;

    registerSyncHandler({
      onPlay: (songId, playlist) => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          const minimalPlaylist = Array.isArray(playlist)
            ? playlist.slice(0, 40).map((s) => ({
                id: s.id,
                name: s.name,
                artists: s.artists,
              }))
            : [];

          wsRef.current.send(
            JSON.stringify({
              type: "PLAY",
              payload: {
                songId,
                playlist: minimalPlaylist,
                currentTime: 0,
              },
            })
          );
        }
      },
      onPause: (currentTime) => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: "PAUSE",
              payload: { currentTime },
            })
          );
        }
      },
      onResume: (currentTime) => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: "RESUME",
              payload: { currentTime },
            })
          );
        }
      },
      onSeek: (currentTime) => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: "SEEK",
              payload: { currentTime },
            })
          );
        }
      },
    });
  }, [registerSyncHandler]);

  // Create Room
  const createRoom = async () => {
    try {
      setIsConnecting(true);
      const res = await axios.post(`${API_URL2}/api/room/create`);
      const { roomId } = res.data;

      connectToRoom(roomId, true);

      // If a song is currently playing locally, sync it into the new room!
      if (currentSong?.id && isPlaying) {
        setTimeout(() => {
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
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
    } catch (err) {
      console.error("Failed to create room:", err);
      // Fallback: generate local random room code
      const fallbackCode = Math.random().toString(36).substring(2, 8).toUpperCase();
      connectToRoom(fallbackCode, true);
      return fallbackCode;
    }
  };

  // Join Room
  const joinRoom = (code) => {
    if (!code || !code.trim()) return false;
    connectToRoom(code.trim().toUpperCase(), false);
    return true;
  };

  // Leave Room
  const leaveRoom = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    activeRoomIdRef.current = null;
    setRoom(null);
    setIsConnecting(false);
    toast("Left the listening session", {
      icon: "👋",
      style: { background: "#181824", color: "#fff" },
    });
  };

  // Send Emoji Reaction
  const sendReaction = (emoji) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "REACTION",
          payload: { emoji },
        })
      );
    }
  };

  // Auto-join from URL parameter ?room=XYZ
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get("room");
    if (roomParam && !room?.isConnected && !isConnecting) {
      joinRoom(roomParam);
      // Clean URL param without page reload
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, [currentUser]);

  return (
    <RoomContext.Provider
      value={{
        room,
        isConnecting,
        createRoom,
        joinRoom,
        leaveRoom,
        sendReaction,
        latestReaction,
        currentUser,
      }}
    >
      {children}
    </RoomContext.Provider>
  );
};

export const useRoom = () => useContext(RoomContext);
