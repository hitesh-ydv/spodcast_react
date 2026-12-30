import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAudio } from "./AudioContext";
import { getArtistNames, getImageUrl, getSongId, getSongTitle } from "@/utils/media";

const API_URL2 = import.meta.env.VITE_API_URL2;
const DmContext = createContext(null);

function buildWsUrl(token) {
  if (!API_URL2) return "";
  const wsBase = API_URL2.replace(/^http/i, "ws").replace(/\/+$/, "");
  return `${wsBase}/api/dm/ws?token=${encodeURIComponent(token)}`;
}

export function DmProvider({ children }) {
  const { currentSong, isPlaying } = useAudio();
  const [profile, setProfile] = useState(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [pendingRequests, setPendingRequests] = useState(0);
  const [onlineSet, setOnlineSet] = useState(() => new Set());
  const [nowPlayingMap, setNowPlayingMap] = useState({});
  const [typingMap, setTypingMap] = useState({}); // convId -> boolean
  const [connected, setConnected] = useState(false);

  const wsRef = useRef(null);
  const listenersRef = useRef(new Set());
  const reconnectTimerRef = useRef(null);
  const typingTimersRef = useRef(new Map());

  const subscribe = useCallback((fn) => {
    listenersRef.current.add(fn);
    return () => listenersRef.current.delete(fn);
  }, []);

  const emit = useCallback((event) => {
    listenersRef.current.forEach((fn) => {
      try {
        fn(event);
      } catch {
        // ignore listener errors
      }
    });
  }, []);

  const refreshMe = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) return;
    try {
      const res = await fetch(`${API_URL2}/api/dm/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data?.success && data.data) {
        setProfile(data.data.profile || null);
        setUnreadMessages(Number(data.data.unreadMessages) || 0);
        setPendingRequests(Number(data.data.pendingRequests) || 0);
      }
    } catch {
      // ignore if offline or worker runtime
    } finally {
      setProfileLoaded(true);
    }
  }, []);

  const refreshUnread = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) return;
    try {
      const res = await fetch(`${API_URL2}/api/dm/unread`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data?.success && data.data) {
        setUnreadMessages(Number(data.data.unreadMessages) || 0);
        setPendingRequests(Number(data.data.pendingRequests) || 0);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  // Real-time WebSocket connection (with clean reconnect backoff)
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) return;

    let closedByUs = false;
    let attempt = 0;

    const connect = () => {
      if (closedByUs) return;
      const url = buildWsUrl(token);
      if (!url) return;

      let ws;
      try {
        ws = new WebSocket(url);
      } catch {
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (!msg?.type) return;
          const p = msg.payload || {};

          if (msg.type === "DM_INIT") {
            setOnlineSet(new Set(p.onlineUsers || []));
            setNowPlayingMap(p.nowPlaying || {});
          } else if (msg.type === "PRESENCE") {
            setOnlineSet((prev) => {
              const next = new Set(prev);
              if (p.online) next.add(p.userId);
              else next.delete(p.userId);
              return next;
            });
            if (!p.online) {
              setNowPlayingMap((prev) => {
                if (!prev[p.userId]) return prev;
                const copy = { ...prev };
                delete copy[p.userId];
                return copy;
              });
            }
          } else if (msg.type === "NOW_PLAYING") {
            setNowPlayingMap((prev) => {
              if (!p.song) {
                if (!prev[p.userId]) return prev;
                const copy = { ...prev };
                delete copy[p.userId];
                return copy;
              }
              return { ...prev, [p.userId]: p.song };
            });
          } else if (msg.type === "TYPING") {
            const convId = p.convId;
            if (!convId) return;
            setTypingMap((prev) => ({ ...prev, [convId]: Boolean(p.isTyping) }));
            const existing = typingTimersRef.current.get(convId);
            if (existing) clearTimeout(existing);
            if (p.isTyping) {
              const t = setTimeout(() => {
                setTypingMap((prev) => ({ ...prev, [convId]: false }));
              }, 3500);
              typingTimersRef.current.set(convId, t);
            }
          } else if (msg.type === "NEW_MESSAGE") {
            refreshUnread();
            emit(msg);
          } else if (
            msg.type === "REQUEST_RECEIVED" ||
            msg.type === "REQUEST_ACCEPTED"
          ) {
            refreshUnread();
            emit(msg);
          } else {
            emit(msg);
          }
        } catch {
          // ignore bad frames
        }
      };

      ws.onclose = () => {
        setConnected(false);
        wsRef.current = null;
        if (closedByUs) return;
        const delay = Math.min(15000, 1500 * Math.pow(1.6, attempt++));
        reconnectTimerRef.current = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          // ignore
        }
      };
    };

    connect();

    return () => {
      closedByUs = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      typingTimersRef.current.forEach((t) => clearTimeout(t));
      typingTimersRef.current.clear();
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [emit, refreshUnread]);

  // Broadcast live Now Playing status to friends (respects privacy toggle)
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    if (!currentSong || !isPlaying || profile?.showNowPlaying === false) {
      ws.send(JSON.stringify({ type: "NOW_PLAYING", payload: { song: null } }));
      return;
    }

    ws.send(
      JSON.stringify({
        type: "NOW_PLAYING",
        payload: {
          song: {
            id: getSongId(currentSong),
            title: getSongTitle(currentSong),
            artist: getArtistNames(currentSong),
            image: getImageUrl(currentSong.image, 0),
          },
        },
      })
    );
  }, [connected, currentSong?.id, isPlaying, profile?.showNowPlaying, currentSong]);

  const sendTyping = useCallback((convId, toUserId, isTyping) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !toUserId) return;
    try {
      ws.send(
        JSON.stringify({
          type: "TYPING",
          payload: { convId, toUserId, isTyping: Boolean(isTyping) },
        })
      );
    } catch {
      // ignore
    }
  }, []);

  const totalBadge = unreadMessages + pendingRequests;

  const value = useMemo(
    () => ({
      profile,
      profileLoaded,
      setProfile,
      unreadMessages,
      pendingRequests,
      totalBadge,
      onlineSet,
      nowPlayingMap,
      typingMap,
      connected,
      refreshMe,
      refreshUnread,
      subscribe,
      sendTyping,
    }),
    [
      profile,
      profileLoaded,
      unreadMessages,
      pendingRequests,
      totalBadge,
      onlineSet,
      nowPlayingMap,
      typingMap,
      connected,
      refreshMe,
      refreshUnread,
      subscribe,
      sendTyping,
    ]
  );

  return <DmContext.Provider value={value}>{children}</DmContext.Provider>;
}

export function useDm() {
  return useContext(DmContext);
}
