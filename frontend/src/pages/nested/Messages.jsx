import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Search,
  Send,
  ArrowLeft,
  Check,
  CheckCheck,
  Music2,
  Quote,
  Sparkles,
  Users,
  Radio,
  Play,
  Pause,
  Reply,
  Trash2,
  Settings,
  X,
  Loader2,
  MessageCircle,
  UserPlus,
  SmilePlus,
} from "lucide-react";
import api from "@/api/api";
import SmartImage from "@/components/SmartImage";
import StudioLoader from "@/components/StudioLoader";
import { useAudio } from "@/context/AudioContext";
import { useDm } from "@/context/DmContext";
import { useRoom } from "@/context/RoomContext";
import { getArtistNames, getImageUrl, getSongId, getSongTitle } from "@/utils/media";
import { notify } from "@/utils/toast";

const API_URL2 = import.meta.env.VITE_API_URL2;
const QUICK_REACTIONS = ["❤️", "🔥", "😂", "😭", "🎵", "👍"];

function formatTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString([], { day: "numeric", month: "short" });
}

function Avatar({ user, size = "w-10 h-10", online = false }) {
  const initial = (user?.name || user?.username || "?").charAt(0).toUpperCase();
  return (
    <span className={`relative ${size} shrink-0 inline-flex`}>
      <span className="w-full h-full rounded-full overflow-hidden bg-gradient-to-br from-violet-500 to-fuchsia-600 flex items-center justify-center text-white font-bold text-sm ring-1 ring-white/10">
        {user?.avatar ? (
          <img src={user.avatar} alt={user.name || "User"} className="w-full h-full object-cover" />
        ) : (
          initial
        )}
      </span>
      {online && (
        <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#121212]" />
      )}
    </span>
  );
}

function authHeaders() {
  const token = localStorage.getItem("token");
  return token
    ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
}

export default function Messages() {
  const { convId: routeConvId } = useParams();
  const navigate = useNavigate();
  const {
    profile,
    setProfile,
    pendingRequests,
    onlineSet,
    nowPlayingMap,
    typingMap,
    refreshMe,
    refreshUnread,
    subscribe,
    sendTyping,
  } = useDm();
  const { currentSong, isPlaying, playSong, togglePlayPause } = useAudio();
  const { createRoom } = useRoom() || {};

  // Onboarding / settings state
  const [usernameInput, setUsernameInput] = useState("");
  const [usernameStatus, setUsernameStatus] = useState({ checking: false, available: null, reason: "" });
  const [savingUsername, setSavingUsername] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [bioInput, setBioInput] = useState("");

  // Left pane state
  const [activeTab, setActiveTab] = useState("chats"); // "chats" | "requests"
  const [conversations, setConversations] = useState([]);
  const [requests, setRequests] = useState({ incoming: [], outgoing: [] });
  const [loadingInbox, setLoadingInbox] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);

  // Active thread state
  const [activeConv, setActiveConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [composerText, setComposerText] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [pickerMsgId, setPickerMsgId] = useState(null);

  // Rich share modals
  const [songPickerOpen, setSongPickerOpen] = useState(false);
  const [songSearch, setSongSearch] = useState("");
  const [songResults, setSongResults] = useState([]);
  const [searchingSongs, setSearchingSongs] = useState(false);
  const [lyricModalOpen, setLyricModalOpen] = useState(false);
  const [lyricText, setLyricText] = useState("");

  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  const loadInbox = useCallback(async () => {
    try {
      const [cRes, rRes] = await Promise.all([
        fetch(`${API_URL2}/api/dm/conversations`, { headers: authHeaders() }),
        fetch(`${API_URL2}/api/dm/requests`, { headers: authHeaders() }),
      ]);
      const cData = await cRes.json();
      const rData = await rRes.json();
      if (cData?.success) setConversations(cData.data || []);
      if (rData?.success && rData.data) setRequests(rData.data);
    } catch {
      // ignore
    } finally {
      setLoadingInbox(false);
    }
  }, []);

  const loadThread = useCallback(
    async (convId) => {
      if (!convId) {
        setActiveConv(null);
        setMessages([]);
        return;
      }
      setLoadingThread(true);
      try {
        const res = await fetch(`${API_URL2}/api/dm/conversations/${convId}`, {
          headers: authHeaders(),
        });
        const data = await res.json();
        if (!res.ok || !data?.success) {
          notify.error(data?.message || "Couldn't open chat", { id: "dm" });
          navigate("/messages", { replace: true });
          return;
        }
        setActiveConv(data.data.conversation);
        setMessages(data.data.messages || []);
        fetch(`${API_URL2}/api/dm/conversations/${convId}/read`, {
          method: "POST",
          headers: authHeaders(),
        })
          .then(() => {
            setConversations((prev) =>
              prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
            );
            refreshUnread();
          })
          .catch(() => {});
      } catch {
        notify.error("Couldn't load messages", { id: "dm" });
      } finally {
        setLoadingThread(false);
      }
    },
    [navigate, refreshUnread]
  );

  useEffect(() => {
    refreshMe();
    loadInbox();
  }, [refreshMe, loadInbox]);

  useEffect(() => {
    loadThread(routeConvId || null);
    setReplyTo(null);
    setPickerMsgId(null);
  }, [routeConvId, loadThread]);

  useEffect(() => {
    if (profile?.bio !== undefined) setBioInput(profile.bio || "");
    if (profile?.name !== undefined) setNameInput(profile.name || "");
  }, [profile?.bio, profile?.name]);

  // Auto-scroll to newest message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, typingMap[routeConvId]]);

  // Live WebSocket event handling
  useEffect(() => {
    return subscribe((evt) => {
      const p = evt.payload || {};
      if (evt.type === "NEW_MESSAGE") {
        if (p.convId === routeConvId && p.message) {
          setMessages((prev) =>
            prev.some((m) => m.id === p.message.id) ? prev : [...prev, p.message]
          );
          fetch(`${API_URL2}/api/dm/conversations/${p.convId}/read`, {
            method: "POST",
            headers: authHeaders(),
          })
            .then(() => refreshUnread())
            .catch(() => {});
        }
        loadInbox();
      } else if (evt.type === "READ_RECEIPT") {
        if (p.convId === routeConvId) {
          setMessages((prev) =>
            prev.map((m) => (m.isMine && !m.readAt ? { ...m, readAt: p.readAt } : m))
          );
        }
      } else if (evt.type === "REACTION_UPDATE") {
        if (p.convId === routeConvId) {
          setMessages((prev) =>
            prev.map((m) => (m.id === p.messageId ? { ...m, reactions: p.reactions } : m))
          );
        }
      } else if (evt.type === "MESSAGE_DELETED") {
        if (p.convId === routeConvId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === p.messageId
                ? { ...m, isDeleted: true, body: "", meta: null, reactions: {} }
                : m
            )
          );
        }
        loadInbox();
      } else if (evt.type === "REQUEST_RECEIVED" || evt.type === "REQUEST_ACCEPTED") {
        loadInbox();
        refreshUnread();
        if (evt.type === "REQUEST_ACCEPTED" && p.by?.name) {
          notify.success(`${p.by.name} accepted your message request!`, { id: "dm-req" });
        }
      }
    });
  }, [subscribe, routeConvId, loadInbox, refreshUnread]);

  // Live @username availability check
  useEffect(() => {
    const clean = usernameInput.trim().replace(/^@+/, "").toLowerCase();
    if (!clean || clean === profile?.username) {
      setUsernameStatus({ checking: false, available: null, reason: "" });
      return;
    }
    const timer = setTimeout(async () => {
      setUsernameStatus({ checking: true, available: null, reason: "" });
      try {
        const res = await fetch(
          `${API_URL2}/api/dm/username/check?u=${encodeURIComponent(clean)}`,
          { headers: authHeaders() }
        );
        const data = await res.json();
        setUsernameStatus({
          checking: false,
          available: Boolean(data?.available),
          reason: data?.reason || "",
        });
      } catch {
        setUsernameStatus({ checking: false, available: null, reason: "" });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [usernameInput, profile?.username]);

  // Search users by @username or name
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `${API_URL2}/api/dm/users?q=${encodeURIComponent(q)}`,
          { headers: authHeaders() }
        );
        const data = await res.json();
        if (data?.success) setSearchResults(data.data || []);
      } catch {
        // ignore
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Song search inside share modal
  useEffect(() => {
    if (!songPickerOpen) return;
    const q = songSearch.trim();
    if (!q) {
      setSongResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingSongs(true);
      try {
        const { data } = await api.get(
          `/api/search/songs?query=${encodeURIComponent(q)}&limit=8`
        );
        setSongResults(data?.data?.results || []);
      } catch {
        setSongResults([]);
      } finally {
        setSearchingSongs(false);
      }
    }, 320);
    return () => clearTimeout(timer);
  }, [songSearch, songPickerOpen]);

  const handleClaimUsername = async (e) => {
    e.preventDefault();
    const clean = usernameInput.trim().replace(/^@+/, "").toLowerCase();
    if (!clean) return;
    setSavingUsername(true);
    try {
      const res = await fetch(`${API_URL2}/api/dm/username`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ username: clean }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        notify.error(data?.message || "Couldn't save username", { id: "dm" });
        return;
      }
      setProfile(data.data);
      setUsernameInput("");
      setSettingsOpen(false);
      notify.success(`@${data.data.username} is yours!`, { id: "dm" });
      loadInbox();
    } catch {
      notify.error("Couldn't save username", { id: "dm" });
    } finally {
      setSavingUsername(false);
    }
  };

  const handleSavePrefs = async (patch) => {
    try {
      const res = await fetch(`${API_URL2}/api/dm/me`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (data?.success && data.data) {
        setProfile(data.data);
        notify.success("Updated chat profile", { id: "dm" });
      }
    } catch {
      notify.error("Couldn't update profile", { id: "dm" });
    }
  };

  const handleSendRequest = async (targetUser) => {
    try {
      const res = await fetch(`${API_URL2}/api/dm/requests`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ userId: targetUser.id }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        notify.error(data?.message || "Couldn't send request", { id: "dm" });
        return;
      }
      if (data.data?.convId) {
        notify.success("Connected! Opening chat…", { id: "dm" });
        setSearchQuery("");
        await loadInbox();
        navigate(`/messages/${data.data.convId}`);
      } else {
        notify.success(`Request sent to @${targetUser.username}`, { id: "dm" });
        setSearchResults((prev) =>
          prev.map((u) => (u.id === targetUser.id ? { ...u, relation: "pending_sent" } : u))
        );
        loadInbox();
      }
    } catch {
      notify.error("Couldn't send request", { id: "dm" });
    }
  };

  const handleAcceptRequest = async (userId) => {
    try {
      const res = await fetch(`${API_URL2}/api/dm/requests/${userId}/accept`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        notify.error(data?.message || "Couldn't accept", { id: "dm" });
        return;
      }
      notify.success("Request accepted!", { id: "dm" });
      setActiveTab("chats");
      setSearchQuery("");
      await loadInbox();
      refreshUnread();
      if (data.data?.convId) navigate(`/messages/${data.data.convId}`);
    } catch {
      notify.error("Couldn't accept request", { id: "dm" });
    }
  };

  const handleDeclineRequest = async (userId) => {
    try {
      await fetch(`${API_URL2}/api/dm/requests/${userId}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      setRequests((prev) => ({
        incoming: prev.incoming.filter((u) => u.id !== userId),
        outgoing: prev.outgoing.filter((u) => u.id !== userId),
      }));
      refreshUnread();
    } catch {
      notify.error("Couldn't update request", { id: "dm" });
    }
  };

  const handleOpenFriendChat = async (userId) => {
    try {
      const res = await fetch(`${API_URL2}/api/dm/conversations`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ userId }),
      });
      const data = await res.json();
      if (data?.success && data.data?.id) {
        setSearchQuery("");
        navigate(`/messages/${data.data.id}`);
      }
    } catch {
      notify.error("Couldn't open chat", { id: "dm" });
    }
  };

  const sendPayload = async ({ type = "text", body = "", meta = null }) => {
    if (!routeConvId || sending) return;
    setSending(true);
    try {
      const res = await fetch(`${API_URL2}/api/dm/conversations/${routeConvId}`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          type,
          body,
          meta,
          replyToId: replyTo?.id || null,
          replyPreview: replyTo
            ? replyTo.type === "song"
              ? `🎵 ${replyTo.meta?.title || "Song"}`
              : (replyTo.body || "").slice(0, 80)
            : null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        notify.error(data?.message || "Couldn't send", { id: "dm" });
        return;
      }
      setMessages((prev) => [...prev, data.data]);
      setComposerText("");
      setReplyTo(null);
      if (activeConv?.peer?.id) sendTyping(routeConvId, activeConv.peer.id, false);
      loadInbox();
    } catch {
      notify.error("Message failed to send", { id: "dm" });
    } finally {
      setSending(false);
    }
  };

  const handleComposerSubmit = (e) => {
    e.preventDefault();
    const text = composerText.trim();
    if (!text) return;
    sendPayload({ type: "text", body: text });
  };

  const handleComposerChange = (e) => {
    setComposerText(e.target.value);
    if (!activeConv?.peer?.id || !routeConvId) return;
    sendTyping(routeConvId, activeConv.peer.id, true);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      sendTyping(routeConvId, activeConv.peer.id, false);
    }, 1800);
  };

  const handleSendSong = (song) => {
    const id = getSongId(song);
    if (!id) return;
    sendPayload({
      type: "song",
      body: "",
      meta: {
        id,
        title: getSongTitle(song),
        artist: getArtistNames(song),
        image: getImageUrl(song.image, 1),
      },
    });
    setSongPickerOpen(false);
    setSongSearch("");
  };

  const handleSendBlendInvite = async () => {
    try {
      const res = await fetch(`${API_URL2}/api/blend/create`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!data?.success || !data.data?.code) throw new Error();
      await sendPayload({
        type: "blend",
        body: "Join my Spodcast Blend!",
        meta: { code: data.data.code },
      });
    } catch {
      notify.error("Couldn't create Blend invite", { id: "dm" });
    }
  };

  const handleSendRoomInvite = async () => {
    try {
      const res = await fetch(`${API_URL2}/api/room/create`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await res.json();
      const code = data?.roomCode || data?.roomId;
      if (!code) throw new Error();
      await sendPayload({
        type: "room",
        body: "Come vibe in my Listening Room!",
        meta: { code },
      });
      if (typeof createRoom === "function") {
        // Optional auto-join left to user clicking card
      }
    } catch {
      notify.error("Couldn't create Room invite", { id: "dm" });
    }
  };

  const handleReact = async (msgId, emoji) => {
    setPickerMsgId(null);
    try {
      const res = await fetch(`${API_URL2}/api/dm/messages/${msgId}/react`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ emoji }),
      });
      const data = await res.json();
      if (data?.success && data.data) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, reactions: data.data.reactions } : m))
        );
      }
    } catch {
      // ignore
    }
  };

  const handleDeleteMessage = async (msgId) => {
    try {
      const res = await fetch(`${API_URL2}/api/dm/messages/${msgId}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (res.ok) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId ? { ...m, isDeleted: true, body: "", meta: null, reactions: {} } : m
          )
        );
        loadInbox();
      }
    } catch {
      notify.error("Couldn't delete message", { id: "dm" });
    }
  };

  const activePeer = activeConv?.peer || null;
  const activePeerOnline = activePeer ? onlineSet.has(activePeer.id) : false;
  const activePeerTrack = activePeer
    ? nowPlayingMap[activePeer.id] || activePeer.nowPlaying
    : null;
  const isPeerTyping = Boolean(routeConvId && typingMap[routeConvId]);

  const totalIncomingCount = useMemo(
    () => requests.incoming?.length || pendingRequests,
    [requests.incoming?.length, pendingRequests]
  );

  return (
    <div className="h-full w-full min-h-0 min-w-0 flex bg-[#121212] overflow-hidden">
      {/* ==================== LEFT PANE: INBOX & SEARCH ==================== */}
      <aside
        className={`${
          routeConvId ? "hidden md:flex" : "flex"
        } flex-col w-full md:w-[230px] lg:w-[255px] xl:w-[285px] 2xl:w-[320px] border-r border-white/[0.07] shrink-0 h-full min-h-0 overflow-hidden`}
      >
        {/* Header */}
        <div className="px-4 pt-4 pb-3 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold tracking-tight text-white truncate">
              {profile?.username ? `@${profile.username}` : "Messages"}
            </h1>
            <p className="text-[11px] text-[#b3b3b3]">Spodcast Direct</p>
          </div>

          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            title="Chat settings"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#b3b3b3] hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
          >
            <Settings size={17} />
          </button>
        </div>

        {/* Inline Settings Drawer */}
        <AnimatePresence>
          {settingsOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden border-b border-white/[0.07] bg-white/[0.03] px-4"
            >
              <div className="py-3 space-y-3">
                <form onSubmit={handleClaimUsername} className="space-y-1">
                  <div className="flex gap-1.5">
                    <div className="flex-1 min-w-0 flex items-center gap-1 rounded-lg bg-black/40 border border-white/10 focus-within:border-violet-400 px-2.5 py-1.5">
                      <span className="text-xs text-violet-300 font-bold">@</span>
                      <input
                        type="text"
                        value={usernameInput}
                        onChange={(e) => setUsernameInput(e.target.value)}
                        placeholder={profile?.username || "username"}
                        className="flex-1 min-w-0 bg-transparent text-xs text-white outline-none"
                      />
                      {usernameStatus.checking && (
                        <Loader2 size={12} className="animate-spin text-zinc-400 shrink-0" />
                      )}
                      {!usernameStatus.checking && usernameStatus.available === true && (
                        <Check size={12} className="text-emerald-400 shrink-0" />
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={
                        savingUsername ||
                        !usernameInput.trim() ||
                        usernameStatus.available === false
                      }
                      className="px-3 py-1.5 rounded-lg bg-white text-black text-xs font-bold cursor-pointer disabled:opacity-40"
                    >
                      Save
                    </button>
                  </div>
                  {usernameInput.trim() && usernameStatus.available === false && (
                    <p className="text-[10px] text-rose-400 px-1">
                      {usernameStatus.reason || "Not available"}
                    </p>
                  )}
                  {usernameInput.trim() && usernameStatus.available === true && (
                    <p className="text-[10px] text-emerald-400 px-1">
                      Available!
                    </p>
                  )}
                </form>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300">Show what I&apos;m playing</span>
                  <button
                    type="button"
                    onClick={() =>
                      handleSavePrefs({ showNowPlaying: !profile?.showNowPlaying })
                    }
                    className={`w-9 h-5 rounded-full p-0.5 transition cursor-pointer ${
                      profile?.showNowPlaying ? "bg-violet-500" : "bg-white/15"
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                        profile?.showNowPlaying ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="Display name…"
                    maxLength={40}
                    className="flex-1 min-w-0 rounded-lg bg-black/40 border border-white/10 px-2.5 py-1.5 text-xs text-white outline-none focus:border-violet-400"
                  />
                  <button
                    type="button"
                    disabled={nameInput.trim().length < 2}
                    onClick={() => handleSavePrefs({ name: nameInput.trim() })}
                    className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer disabled:opacity-40"
                  >
                    Name
                  </button>
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={bioInput}
                    onChange={(e) => setBioInput(e.target.value)}
                    placeholder="Short music bio…"
                    maxLength={120}
                    className="flex-1 min-w-0 rounded-lg bg-black/40 border border-white/10 px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleSavePrefs({ bio: bioInput })}
                    className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                  >
                    Bio
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Search Users by @username */}
        <div className="px-3 pb-2.5 shrink-0">
          <div className="flex items-center gap-2 rounded-full bg-[#202024] focus-within:ring-1 focus-within:ring-white/30 px-3.5 py-2">
            <Search size={14} className="text-[#9a9a9a] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search @username or name…"
              className="flex-1 min-w-0 bg-transparent text-xs text-white placeholder:text-[#9a9a9a] outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Search Results Overlay */}
        {searchQuery.trim() ? (
          <div className="flex-1 overflow-y-auto studio-scroll px-2 pb-4 space-y-1">
            {searching ? (
              <div className="py-10 text-center text-xs text-zinc-400">
                <Loader2 size={16} className="animate-spin mx-auto mb-1.5" />
                Searching…
              </div>
            ) : searchResults.length === 0 ? (
              <p className="py-10 text-center text-xs text-zinc-500">
                No users found for &ldquo;{searchQuery}&rdquo;
              </p>
            ) : (
              searchResults.map((u) => {
                const online = onlineSet.has(u.id);
                return (
                  <div
                    key={u.id}
                    className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-white/[0.06] transition"
                  >
                    <Avatar user={u} online={online} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{u.name}</p>
                      <p className="text-xs text-[#b3b3b3] truncate">@{u.username}</p>
                    </div>
                    {u.relation === "friends" ? (
                      <button
                        type="button"
                        onClick={() => handleOpenFriendChat(u.id)}
                        className="px-3 py-1.5 rounded-full bg-white text-black text-xs font-bold cursor-pointer shrink-0"
                      >
                        Chat
                      </button>
                    ) : u.relation === "pending_sent" ? (
                      <span className="px-2.5 py-1 rounded-full bg-white/10 text-zinc-300 text-[11px] font-semibold shrink-0">
                        Requested
                      </span>
                    ) : u.relation === "pending_received" ? (
                      <button
                        type="button"
                        onClick={() => handleAcceptRequest(u.id)}
                        className="px-3 py-1.5 rounded-full bg-violet-500 text-white text-xs font-bold cursor-pointer shrink-0"
                      >
                        Accept
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSendRequest(u)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/30 text-violet-200 text-xs font-bold cursor-pointer shrink-0 transition"
                      >
                        <UserPlus size={12} />
                        Request
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <>
            {/* Chats / Requests Tabs */}
            <div className="flex gap-1.5 px-3 pb-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab("chats")}
                className={`flex-1 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                  activeTab === "chats"
                    ? "bg-white text-black"
                    : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]"
                }`}
              >
                Chats
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("requests")}
                className={`flex-1 py-1.5 rounded-full text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  activeTab === "requests"
                    ? "bg-white text-black"
                    : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]"
                }`}
              >
                Requests
                {totalIncomingCount > 0 && (
                  <span className="px-1.5 py-[1px] rounded-full bg-fuchsia-500 text-white text-[10px] font-black tabular-nums">
                    {totalIncomingCount}
                  </span>
                )}
              </button>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto studio-scroll px-2 pb-4 space-y-0.5">
              {loadingInbox ? (
                <StudioLoader variant="inline" label="Loading chats…" />
              ) : activeTab === "chats" ? (
                conversations.length === 0 ? (
                  <div className="py-14 px-5 text-center">
                    <MessageCircle size={28} className="mx-auto text-zinc-600 mb-2.5" />
                    <p className="text-sm font-bold text-white">No chats yet</p>
                    <p className="text-xs text-[#9a9a9a] mt-1">
                      Search a friend&apos;s @username above to send a message request.
                    </p>
                  </div>
                ) : (
                  conversations.map((conv) => {
                    const peer = conv.peer;
                    const active = conv.id === routeConvId;
                    const online = peer && onlineSet.has(peer.id);
                    const liveTrack = peer ? nowPlayingMap[peer.id] || peer.nowPlaying : null;
                    return (
                      <div
                        key={conv.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => navigate(`/messages/${conv.id}`)}
                        onKeyDown={(e) => e.key === "Enter" && navigate(`/messages/${conv.id}`)}
                        className={`flex items-center gap-3 p-2.5 rounded-xl transition cursor-pointer ${
                          active ? "bg-white/[0.12]" : "hover:bg-white/[0.06]"
                        }`}
                      >
                        <Avatar user={peer} size="w-11 h-11" online={online} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-white truncate">
                              {peer?.name || peer?.username}
                            </p>
                            <span className="text-[10px] text-zinc-500 shrink-0 tabular-nums">
                              {formatTime(conv.lastAt)}
                            </span>
                          </div>
                          <p
                            className={`text-xs truncate mt-0.5 ${
                              typingMap[conv.id]
                                ? "text-violet-300 font-medium"
                                : conv.unreadCount > 0
                                ? "text-white font-semibold"
                                : liveTrack
                                ? "text-emerald-300/90"
                                : "text-[#9a9a9a]"
                            }`}
                          >
                            {typingMap[conv.id]
                              ? "typing…"
                              : liveTrack
                              ? `🎵 ${liveTrack.title}`
                              : conv.lastText || `@${peer?.username || "say hi"}`}
                          </p>
                        </div>
                        {conv.unreadCount > 0 && (
                          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-violet-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shrink-0">
                            {conv.unreadCount}
                          </span>
                        )}
                      </div>
                    );
                  })
                )
              ) : requests.incoming.length === 0 && requests.outgoing.length === 0 ? (
                <div className="py-14 px-5 text-center">
                  <UserPlus size={26} className="mx-auto text-zinc-600 mb-2" />
                  <p className="text-sm font-bold text-white">No requests</p>
                  <p className="text-xs text-[#9a9a9a] mt-1">
                    Incoming message requests appear here.
                  </p>
                </div>
              ) : (
                <div className="space-y-4 px-1 pt-1">
                  {requests.incoming.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 px-2">
                        Incoming ({requests.incoming.length})
                      </p>
                      {requests.incoming.map((u) => (
                        <div
                          key={u.id}
                          className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06]"
                        >
                          <Avatar user={u} online={onlineSet.has(u.id)} />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-white truncate">{u.name}</p>
                            <p className="text-[11px] text-[#9a9a9a] truncate">@{u.username}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAcceptRequest(u.id)}
                            className="px-2.5 py-1 rounded-full bg-white text-black text-[11px] font-bold cursor-pointer"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeclineRequest(u.id)}
                            className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {requests.outgoing.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 px-2">
                        Sent ({requests.outgoing.length})
                      </p>
                      {requests.outgoing.map((u) => (
                        <div
                          key={u.id}
                          className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.03]"
                        >
                          <Avatar user={u} size="w-9 h-9" />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-white truncate">{u.name}</p>
                            <p className="text-[11px] text-[#9a9a9a] truncate">@{u.username}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeclineRequest(u.id)}
                            className="px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-semibold text-zinc-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </aside>

      {/* ==================== RIGHT PANE: ACTIVE CHAT ==================== */}
      <main
        className={`${
          routeConvId ? "flex" : "hidden md:flex"
        } flex-1 flex-col min-w-0 min-h-0 h-full bg-[#0e0e12] overflow-hidden`}
      >
        {!routeConvId ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-16 h-16 rounded-full bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 border border-white/10 flex items-center justify-center text-violet-300 mb-4">
              <MessageCircle size={30} />
            </div>
            <h2 className="text-xl font-bold text-white">Your Spodcast Messages</h2>
            <p className="text-sm text-[#9a9a9a] mt-1.5 max-w-sm">
              Send message requests by @username, share playable songs, lyric quotes, Blends, and invite friends to Listening Rooms.
            </p>
          </div>
        ) : loadingThread ? (
          <StudioLoader label="Opening chat" />
        ) : (
          <>
            {/* Thread Header */}
            <header className="flex items-center justify-between gap-2 px-3 sm:px-5 h-16 border-b border-white/[0.07] bg-[#121216]/90 backdrop-blur-md shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => navigate("/messages")}
                  className="md:hidden p-1.5 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <ArrowLeft size={19} />
                </button>
                <Avatar user={activePeer} size="w-10 h-10" online={activePeerOnline} />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">
                    {activePeer?.name || activePeer?.username}
                  </p>
                  <p className="text-[11px] truncate text-[#b3b3b3]">
                    {isPeerTyping ? (
                      <span className="text-violet-300 font-medium">typing…</span>
                    ) : activePeerTrack ? (
                      <button
                        type="button"
                        onClick={() => playSong(activePeerTrack.id, null, true)}
                        className="text-emerald-300 hover:underline cursor-pointer truncate max-w-[200px]"
                      >
                        🎵 {activePeerTrack.title}
                      </button>
                    ) : activePeerOnline ? (
                      <span className="text-emerald-400">Online</span>
                    ) : (
                      `@${activePeer?.username || "friend"}`
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleSendBlendInvite}
                  title="Send Blend invite"
                  aria-label="Send Blend invite"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-400/25 text-fuchsia-200 text-xs font-semibold transition cursor-pointer shrink-0"
                >
                  <Users size={13} />
                  <span className="hidden xl:inline">Blend</span>
                </button>
                <button
                  type="button"
                  onClick={handleSendRoomInvite}
                  title="Invite to Listening Room"
                  aria-label="Invite to Listening Room"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/25 text-violet-200 text-xs font-semibold transition cursor-pointer shrink-0"
                >
                  <Radio size={13} />
                  <span className="hidden xl:inline">Room</span>
                </button>
              </div>
            </header>

            {/* Messages Scroll */}
            <div className="flex-1 min-h-0 overflow-y-auto studio-scroll px-3 sm:px-5 py-4 space-y-2.5">
              {messages.length === 0 ? (
                <div className="py-16 text-center text-xs text-zinc-500">
                  Say hi or share the song you&apos;re vibing to 🎵
                </div>
              ) : (
                messages.map((msg) => {
                  const isSongPlayingHere =
                    msg.type === "song" &&
                    getSongId(currentSong) === String(msg.meta?.id) &&
                    isPlaying;
                  const reactionEntries = Object.values(msg.reactions || {});

                  return (
                    <motion.div
                      key={msg.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      className={`group flex flex-col ${
                        msg.isMine ? "items-end" : "items-start"
                      }`}
                    >
                      <div
                        className={`relative flex items-end gap-1.5 max-w-[82%] sm:max-w-[68%] ${
                          msg.isMine ? "flex-row-reverse" : "flex-row"
                        }`}
                      >
                        {/* Message Bubble */}
                        <div className="space-y-1">
                          {msg.replyPreview && !msg.isDeleted && (
                            <div
                              className={`text-[11px] px-3 py-1 rounded-xl bg-white/[0.06] border-l-2 border-violet-400 text-zinc-300 truncate max-w-[260px] ${
                                msg.isMine ? "ml-auto" : ""
                              }`}
                            >
                              {msg.replyPreview}
                            </div>
                          )}

                          {msg.isDeleted ? (
                            <div className="px-3.5 py-2 rounded-2xl bg-white/[0.04] border border-white/[0.06] text-xs italic text-zinc-500">
                              Message deleted
                            </div>
                          ) : msg.type === "song" && msg.meta ? (
                            <div className="w-[240px] sm:w-[270px] rounded-2xl p-2.5 bg-gradient-to-br from-[#232030] to-[#17171f] border border-white/10 shadow-xl flex items-center gap-3">
                              <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0">
                                <SmartImage
                                  src={msg.meta.image}
                                  alt={msg.meta.title}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-bold text-white truncate">
                                  {msg.meta.title}
                                </p>
                                <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                                  {msg.meta.artist}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  if (getSongId(currentSong) === String(msg.meta.id)) {
                                    togglePlayPause();
                                  } else {
                                    playSong(msg.meta.id, null, true);
                                  }
                                }}
                                className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center shrink-0 hover:scale-105 transition cursor-pointer"
                              >
                                {isSongPlayingHere ? (
                                  <Pause size={15} fill="currentColor" />
                                ) : (
                                  <Play size={15} fill="currentColor" className="translate-x-[1px]" />
                                )}
                              </button>
                            </div>
                          ) : msg.type === "lyric" ? (
                            <div className="w-[240px] sm:w-[270px] rounded-2xl p-4 bg-gradient-to-br from-violet-700/70 via-fuchsia-800/50 to-indigo-900/75 border border-white/15 shadow-xl">
                              <Quote size={14} className="text-white/60 mb-1.5" />
                              <p className="text-sm font-bold text-white leading-snug whitespace-pre-wrap">
                                {msg.body}
                              </p>
                            </div>
                          ) : msg.type === "blend" && msg.meta?.code ? (
                            <button
                              type="button"
                              onClick={() => navigate(`/blend/${msg.meta.code}`)}
                              className="w-[240px] text-left rounded-2xl p-3.5 bg-gradient-to-br from-fuchsia-600/45 to-violet-700/45 border border-fuchsia-300/30 hover:brightness-110 transition cursor-pointer shadow-xl"
                            >
                              <div className="flex items-center gap-2 text-xs font-extrabold text-white">
                                <Sparkles size={14} className="text-fuchsia-200" />
                                Spodcast Blend Invite
                              </div>
                              <p className="text-[11px] text-white/80 mt-1">
                                Tap to match your taste % &amp; unlock a shared playlist!
                              </p>
                            </button>
                          ) : msg.type === "room" && msg.meta?.code ? (
                            <div className="w-[240px] rounded-2xl p-3.5 bg-gradient-to-br from-violet-600/45 to-indigo-700/45 border border-violet-300/30 shadow-xl">
                              <div className="flex items-center gap-2 text-xs font-extrabold text-white">
                                <Radio size={14} className="text-violet-200" />
                                Listening Room: {msg.meta.code}
                              </div>
                              <p className="text-[11px] text-white/80 mt-1">
                                Join with code <span className="font-mono font-bold">{msg.meta.code}</span> in Listen Together.
                              </p>
                            </div>
                          ) : (
                            <div
                              className={`px-3.5 py-2 rounded-2xl text-[13.5px] leading-relaxed whitespace-pre-wrap break-words ${
                                msg.isMine
                                  ? "bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white rounded-br-md"
                                  : "bg-[#222229] text-zinc-100 rounded-bl-md"
                              }`}
                            >
                              {msg.body}
                            </div>
                          )}

                          {/* Reaction Chips */}
                          {reactionEntries.length > 0 && (
                            <div
                              className={`flex gap-1 ${
                                msg.isMine ? "justify-end" : "justify-start"
                              }`}
                            >
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#1e1e26] border border-white/10 text-xs shadow">
                                {Array.from(new Set(reactionEntries)).join(" ")}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Hover Actions */}
                        {!msg.isDeleted && (
                          <div className="relative flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition">
                            <button
                              type="button"
                              onClick={() =>
                                setPickerMsgId((curr) => (curr === msg.id ? null : msg.id))
                              }
                              className="p-1 rounded-full text-zinc-500 hover:text-white hover:bg-white/10 cursor-pointer"
                            >
                              <SmilePlus size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReplyTo(msg);
                                inputRef.current?.focus();
                              }}
                              className="p-1 rounded-full text-zinc-500 hover:text-white hover:bg-white/10 cursor-pointer"
                            >
                              <Reply size={13} />
                            </button>
                            {msg.isMine && (
                              <button
                                type="button"
                                onClick={() => handleDeleteMessage(msg.id)}
                                className="p-1 rounded-full text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}

                            {pickerMsgId === msg.id && (
                              <div
                                className={`absolute bottom-7 z-30 flex items-center gap-1 px-2 py-1 rounded-full bg-[#24242e] border border-white/15 shadow-2xl ${
                                  msg.isMine ? "right-0" : "left-0"
                                }`}
                              >
                                {QUICK_REACTIONS.map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => handleReact(msg.id, emoji)}
                                    className="text-sm hover:scale-125 transition cursor-pointer px-0.5"
                                  >
                                    {emoji}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1 px-1 mt-0.5 text-[10px] text-zinc-500 tabular-nums">
                        <span>{formatTime(msg.createdAt)}</span>
                        {msg.isMine &&
                          (msg.readAt ? (
                            <CheckCheck size={12} className="text-violet-400" />
                          ) : (
                            <Check size={12} className="text-zinc-500" />
                          ))}
                      </div>
                    </motion.div>
                  );
                })
              )}

              {isPeerTyping && (
                <div className="flex items-center gap-1.5 px-3.5 py-2.5 w-fit rounded-2xl bg-[#222229] text-zinc-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-bounce [animation-delay:120ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-bounce [animation-delay:240ms]" />
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            {/* Reply Preview Bar */}
            {replyTo && (
              <div className="flex items-center justify-between gap-2 px-4 py-2 bg-white/[0.04] border-t border-white/[0.07] text-xs">
                <span className="truncate text-zinc-300">
                  Replying to:{" "}
                  <strong className="text-white">
                    {replyTo.type === "song"
                      ? `🎵 ${replyTo.meta?.title}`
                      : replyTo.body}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Composer */}
            <form
              onSubmit={handleComposerSubmit}
              className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2.5 sm:py-3 border-t border-white/[0.07] bg-[#121216] shrink-0 w-full min-w-0"
            >
              <button
                type="button"
                onClick={() => setSongPickerOpen(true)}
                title="Share a song"
                aria-label="Share a song"
                className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-violet-300 flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <Music2 size={16} />
              </button>

              <button
                type="button"
                onClick={() => setLyricModalOpen(true)}
                title="Share a lyric quote"
                aria-label="Share a lyric quote"
                className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-fuchsia-300 flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <Quote size={15} />
              </button>

              {currentSong && (
                <button
                  type="button"
                  onClick={() => handleSendSong(currentSong)}
                  title={`Send Now Playing: ${getSongTitle(currentSong)}`}
                  aria-label="Send currently playing song"
                  className="inline-flex items-center justify-center gap-1 h-9 px-2.5 xl:px-3 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/25 text-emerald-200 text-[11px] font-semibold transition cursor-pointer shrink-0"
                >
                  <Play size={11} fill="currentColor" />
                  <span className="hidden xl:inline">Now Playing</span>
                </button>
              )}

              <input
                ref={inputRef}
                type="text"
                value={composerText}
                onChange={handleComposerChange}
                placeholder="Message…"
                className="flex-1 min-w-0 rounded-full bg-[#222229] px-3.5 sm:px-4 py-2 sm:py-2.5 text-[13px] sm:text-sm text-white placeholder:text-zinc-500 outline-none focus:ring-1 focus:ring-violet-400/60"
              />

              <button
                type="submit"
                disabled={!composerText.trim() || sending}
                aria-label="Send message"
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition cursor-pointer disabled:opacity-40"
              >
                <Send size={15} />
              </button>
            </form>
          </>
        )}
      </main>

      {/* Share Song Picker Modal */}
      <AnimatePresence>
        {songPickerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSongPickerOpen(false)}
            className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-[#1a1a22] border border-white/12 shadow-2xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white">Share a song</h3>
                <button
                  type="button"
                  onClick={() => setSongPickerOpen(false)}
                  className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
              <input
                type="text"
                autoFocus
                value={songSearch}
                onChange={(e) => setSongSearch(e.target.value)}
                placeholder="Search any song to send…"
                className="w-full rounded-xl bg-black/40 border border-white/10 px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-400"
              />
              <div className="max-h-72 overflow-y-auto studio-scroll space-y-1">
                {searchingSongs ? (
                  <p className="py-8 text-center text-xs text-zinc-400">Searching…</p>
                ) : (
                  songResults.map((song) => (
                    <button
                      key={getSongId(song)}
                      type="button"
                      onClick={() => handleSendSong(song)}
                      className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-white/[0.08] text-left cursor-pointer"
                    >
                      <SmartImage
                        src={getImageUrl(song.image, 0)}
                        alt={getSongTitle(song)}
                        className="w-10 h-10 rounded-lg object-cover shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {getSongTitle(song)}
                        </p>
                        <p className="text-xs text-zinc-400 truncate">
                          {getArtistNames(song)}
                        </p>
                      </div>
                      <Send size={14} className="text-violet-300 shrink-0" />
                    </button>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Share Lyric Quote Modal */}
      <AnimatePresence>
        {lyricModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLyricModalOpen(false)}
            className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-[#1a1a22] border border-white/12 shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white">Send a Lyric Quote</h3>
                <button
                  type="button"
                  onClick={() => setLyricModalOpen(false)}
                  className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
              <textarea
                rows={3}
                autoFocus
                value={lyricText}
                onChange={(e) => setLyricText(e.target.value)}
                placeholder="Paste your favorite lyric lines…"
                className="w-full rounded-xl bg-black/40 border border-white/10 p-3 text-sm text-white outline-none focus:border-fuchsia-400 resize-none"
              />
              <button
                type="button"
                disabled={!lyricText.trim()}
                onClick={() => {
                  sendPayload({ type: "lyric", body: lyricText.trim() });
                  setLyricText("");
                  setLyricModalOpen(false);
                }}
                className="w-full py-2.5 rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white text-sm font-bold cursor-pointer disabled:opacity-40"
              >
                Send Quote Card
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
