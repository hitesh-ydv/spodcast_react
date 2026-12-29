import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Users,
  Copy,
  Check,
  LogOut,
  Sparkles,
  Share2,
  Radio,
  Music,
  X,
  Crown,
  Search,
  Plus,
  ArrowBigUp,
  Play,
  Trash2,
  Send,
  RefreshCw,
  MessageSquare,
  ListMusic,
  Lock,
  Unlock,
  UserMinus,
  Loader2,
  WifiOff,
} from "lucide-react";
import api from "@/api/api";
import { useRoom } from "@/context/RoomContext";
import { useAudio } from "@/context/AudioContext";
import { getArtistNames, getImageUrl, getSongId, getSongTitle } from "@/utils/media";
import { copyToClipboard } from "@/utils/clipboard";
import { notify } from "@/utils/toast";

const REACTIONS = ["🔥", "❤️", "🎉", "👏", "🎧", "🚀"];

const LIVE_TABS = [
  { id: "now", label: "Now", icon: Radio },
  { id: "queue", label: "Queue", icon: ListMusic },
  { id: "chat", label: "Chat", icon: MessageSquare },
  { id: "people", label: "People", icon: Users },
];

function formatClock(ts) {
  if (!ts) return "";
  return new Date(ts).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export default function RoomModal({ isOpen, onClose }) {
  const {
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
  } = useRoom();
  const { currentSong, isPlaying } = useAudio();

  const [preTab, setPreTab] = useState("create");
  const [liveTab, setLiveTab] = useState("now");
  const [inputCode, setInputCode] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Queue inline search
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);

  // Chat composer
  const [chatInput, setChatInput] = useState("");
  const chatEndRef = useRef(null);

  // Inform RoomContext when Chat tab is visible so unread badge stays accurate
  useEffect(() => {
    setChatOpen(Boolean(isOpen && room?.isConnected && liveTab === "chat"));
    return () => setChatOpen(false);
  }, [isOpen, room?.isConnected, liveTab, setChatOpen]);

  useEffect(() => {
    if (isOpen && liveTab === "chat") {
      requestAnimationFrame(() => {
        chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
      });
    }
  }, [isOpen, liveTab, chatMessages.length]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  // Debounced song search inside Queue tab
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q || liveTab !== "queue") {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const { data } = await api.get(
          `/api/search/songs?query=${encodeURIComponent(q)}&limit=5`
        );
        setSearchResults(Array.isArray(data?.data?.results) ? data.data.results : []);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 320);
    return () => clearTimeout(timer);
  }, [searchQuery, liveTab]);

  const handleCopyCode = async () => {
    if (!room?.code) return;
    const ok = await copyToClipboard(room.code);
    if (ok) {
      setCopiedCode(true);
      notify.success("Room code copied!", { id: "room-copy" });
      setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  const handleCopyLink = async () => {
    if (!room?.code) return;
    const url = `${window.location.origin}/?room=${room.code}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Listen Together · Room ${room.code}`,
          text: `Join my Spodcast listening room (${room.code})!`,
          url,
        });
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }
    const ok = await copyToClipboard(url);
    if (ok) {
      setCopiedLink(true);
      notify.success("Invite link copied!", { id: "room-copy" });
      setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const handleJoin = (e) => {
    e.preventDefault();
    if (!inputCode.trim()) return;
    if (joinRoom(inputCode.trim())) setInputCode("");
  };

  const handleSendChat = (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    sendChat(chatInput.trim());
    setChatInput("");
  };

  const isLive = Boolean(room?.code && (room?.isConnected || isReconnecting));
  const participantCount = room?.participants?.length || 1;
  const queuedIds = new Set(queue.map((q) => String(q.id)));

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="relative w-full max-w-[460px] max-h-[88dvh] flex flex-col bg-[#141414] border border-white/10 rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.85)] text-white overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-white/[0.08] shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-violet-500/15 border border-violet-500/25 text-violet-300 flex items-center justify-center shrink-0">
                  <Radio size={17} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-[15px] text-white truncate">
                      Listen Together
                    </h3>
                    {isLive && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                          isReconnecting
                            ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                            : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                        }`}
                      >
                        {isReconnecting ? (
                          <>
                            <WifiOff size={10} /> Reconnecting
                          </>
                        ) : (
                          <>
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                            LIVE{latencyMs ? ` · ${latencyMs}ms` : ""}
                          </>
                        )}
                      </span>
                    )}
                  </div>
                  <p className="text-[11.5px] text-zinc-400 truncate">
                    {isLive
                      ? `Room ${room.code} · ${participantCount} listening`
                      : "Real-time synced music sessions with friends"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isLive && (
                  <button
                    type="button"
                    onClick={requestResync}
                    title="Force sync"
                    aria-label="Resync with room"
                    className="p-2 text-zinc-400 hover:text-white rounded-full hover:bg-white/[0.08] transition cursor-pointer"
                  >
                    <RefreshCw size={15} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close modal"
                  className="p-2 text-zinc-400 hover:text-white rounded-full hover:bg-white/[0.08] transition cursor-pointer"
                >
                  <X size={17} />
                </button>
              </div>
            </div>

            {isLive ? (
              <>
                {/* 4-Tab Segmented Bar */}
                <div className="grid grid-cols-4 gap-1 px-4 py-2.5 border-b border-white/[0.06] shrink-0">
                  {LIVE_TABS.map(({ id, label, icon: Icon }) => {
                    const active = liveTab === id;
                    const badge =
                      id === "queue" && queue.length > 0
                        ? queue.length
                        : id === "chat" && unreadChatCount > 0
                        ? unreadChatCount
                        : id === "people"
                        ? participantCount
                        : null;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setLiveTab(id)}
                        className={`relative flex items-center justify-center gap-1.5 py-2 px-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          active
                            ? "bg-white/[0.12] text-white"
                            : "text-zinc-400 hover:text-white hover:bg-white/[0.05]"
                        }`}
                      >
                        <Icon size={14} className={active ? "text-violet-300" : ""} />
                        <span>{label}</span>
                        {badge !== null && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-[1px] rounded-full tabular-nums ${
                              id === "chat" && unreadChatCount > 0
                                ? "bg-violet-500 text-white"
                                : "bg-white/10 text-zinc-300"
                            }`}
                          >
                            {badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Tab Content */}
                <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-5">
                  {/* TAB 1: NOW */}
                  {liveTab === "now" && (
                    <div className="space-y-4">
                      {/* Room Code & Share */}
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-black/50 p-3.5 rounded-xl border border-white/[0.07]">
                        <div>
                          <p className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500">
                            Room Code
                          </p>
                          <p className="text-xl font-black tracking-[0.2em] studio-text-gradient font-mono mt-0.5">
                            {room.code}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleCopyCode}
                            className="px-3 py-2 bg-white/[0.08] hover:bg-white/[0.14] rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                          >
                            {copiedCode ? (
                              <Check size={13} className="text-emerald-400" />
                            ) : (
                              <Copy size={13} />
                            )}
                            {copiedCode ? "Copied" : "Code"}
                          </button>
                          <button
                            type="button"
                            onClick={handleCopyLink}
                            className="px-3 py-2 studio-gradient-btn text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                          >
                            {copiedLink ? <Check size={13} /> : <Share2 size={13} />}
                            {copiedLink ? "Copied" : "Invite"}
                          </button>
                        </div>
                      </div>

                      {/* Now Synced Song */}
                      {currentSong ? (
                        <div className="flex items-center gap-3.5 bg-white/[0.04] p-3.5 rounded-xl border border-white/[0.06]">
                          <img
                            src={getImageUrl(currentSong.image, 1)}
                            alt={currentSong.name}
                            className="w-14 h-14 rounded-lg object-cover shrink-0 shadow-md"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] font-bold text-violet-400 uppercase tracking-wider">
                              {isPlaying ? "Now Playing · Synced" : "Paused · Synced"}
                            </p>
                            <p className="text-sm font-bold text-white truncate mt-0.5">
                              {currentSong.name}
                            </p>
                            <p className="text-xs text-zinc-400 truncate">
                              {getArtistNames(currentSong)}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-3 bg-white/[0.03] p-4 rounded-xl border border-white/[0.06] text-zinc-400">
                          <Music size={18} className="shrink-0" />
                          <p className="text-xs">
                            No track playing yet — search a song in <strong>Queue</strong> or play anything in Spodcast.
                          </p>
                        </div>
                      )}

                      {/* DJ Control Mode */}
                      <div className="flex items-center justify-between gap-3 bg-white/[0.04] px-4 py-3 rounded-xl border border-white/[0.06]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {controlMode === "host" ? (
                            <Lock size={15} className="text-amber-300 shrink-0" />
                          ) : (
                            <Unlock size={15} className="text-emerald-300 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white">
                              {controlMode === "host" ? "Host-Only DJ Mode" : "Collaborative Jam"}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {controlMode === "host"
                                ? "Friends can queue, upvote & chat"
                                : "Everyone can control playback"}
                            </p>
                          </div>
                        </div>

                        {isHost && (
                          <button
                            type="button"
                            onClick={() =>
                              setControlMode(controlMode === "host" ? "everyone" : "host")
                            }
                            className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-white cursor-pointer shrink-0 transition"
                          >
                            Switch
                          </button>
                        )}
                      </div>

                      {/* Reactions Bar */}
                      <div className="flex items-center justify-between gap-2 bg-white/[0.04] px-3.5 py-2.5 rounded-xl border border-white/[0.06]">
                        <span className="text-xs text-zinc-400 font-medium">React</span>
                        <div className="flex items-center gap-1">
                          {REACTIONS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => sendReaction(emoji)}
                              className="w-9 h-9 rounded-full hover:bg-white/10 hover:scale-125 active:scale-95 transition text-lg flex items-center justify-center cursor-pointer"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          leaveRoom();
                          onClose();
                        }}
                        className="w-full py-2.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <LogOut size={14} />
                        Leave Session
                      </button>
                    </div>
                  )}

                  {/* TAB 2: COLLABORATIVE QUEUE */}
                  {liveTab === "queue" && (
                    <div className="space-y-4">
                      {/* Search & Add Song */}
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#222222] focus-within:ring-1 focus-within:ring-violet-500">
                          <Search size={15} className="text-zinc-400 shrink-0" />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search song to add to room queue..."
                            className="flex-1 min-w-0 bg-transparent text-xs text-white placeholder:text-zinc-500 outline-none"
                          />
                          {searching && (
                            <Loader2 size={14} className="animate-spin text-violet-400 shrink-0" />
                          )}
                          {searchQuery && (
                            <button
                              type="button"
                              onClick={() => setSearchQuery("")}
                              className="text-zinc-400 hover:text-white cursor-pointer"
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>

                        {searchResults.length > 0 && (
                          <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] p-1.5 space-y-1">
                            {searchResults.map((song) => {
                              const sid = getSongId(song);
                              const already = queuedIds.has(String(sid));
                              return (
                                <div
                                  key={sid}
                                  className="flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-white/[0.06]"
                                >
                                  <img
                                    src={getImageUrl(song.image, 1)}
                                    alt={getSongTitle(song)}
                                    className="w-9 h-9 rounded object-cover shrink-0"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-semibold text-white truncate">
                                      {getSongTitle(song)}
                                    </p>
                                    <p className="text-[11px] text-zinc-400 truncate">
                                      {getArtistNames(song)}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={already}
                                    onClick={() => {
                                      addToRoomQueue(song);
                                      notify.success("Added to room queue", {
                                        id: "room-queue",
                                      });
                                    }}
                                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 shrink-0 transition ${
                                      already
                                        ? "bg-white/[0.06] text-zinc-500 cursor-default"
                                        : "bg-violet-500/20 hover:bg-violet-500/35 text-violet-200 cursor-pointer"
                                    }`}
                                  >
                                    {already ? <Check size={12} /> : <Plus size={12} />}
                                    {already ? "Added" : "Add"}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Upvoted Queue List */}
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 px-1">
                          Up Next · Sorted by Votes
                        </p>

                        {queue.length === 0 ? (
                          <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-6 text-center space-y-1">
                            <ListMusic size={22} className="mx-auto text-zinc-500" />
                            <p className="text-xs font-semibold text-zinc-300">
                              Shared queue is empty
                            </p>
                            <p className="text-[11px] text-zinc-500">
                              Search above so everyone can upvote what plays next.
                            </p>
                          </div>
                        ) : (
                          queue.map((item) => {
                            const voted = item.votes?.includes(yourSession?.userId);
                            const canRemove =
                              isHost || item.addedById === yourSession?.userId;
                            return (
                              <div
                                key={item.id}
                                className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.04] border border-white/[0.05]"
                              >
                                {item.image ? (
                                  <img
                                    src={item.image}
                                    alt={item.name}
                                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                                    <Music size={15} className="text-zinc-400" />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-semibold text-white truncate">
                                    {item.name}
                                  </p>
                                  <p className="text-[11px] text-zinc-400 truncate">
                                    {item.artists || `Added by ${item.addedBy}`}
                                  </p>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => voteRoomQueue(item.id)}
                                  className={`px-2 py-1 rounded-full text-[11px] font-bold flex items-center gap-0.5 tabular-nums cursor-pointer transition ${
                                    voted
                                      ? "bg-violet-500 text-white"
                                      : "bg-white/[0.08] text-zinc-300 hover:bg-white/[0.15]"
                                  }`}
                                >
                                  <ArrowBigUp size={13} fill={voted ? "currentColor" : "none"} />
                                  {item.votes?.length || 1}
                                </button>

                                {canControlPlayback && (
                                  <button
                                    type="button"
                                    onClick={() => playFromRoomQueue(item.id)}
                                    title="Play now"
                                    className="w-7 h-7 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 transition cursor-pointer shrink-0"
                                  >
                                    <Play size={11} fill="currentColor" className="translate-x-[0.5px]" />
                                  </button>
                                )}

                                {canRemove && (
                                  <button
                                    type="button"
                                    onClick={() => removeFromRoomQueue(item.id)}
                                    title="Remove"
                                    className="p-1 text-zinc-500 hover:text-red-400 transition cursor-pointer shrink-0"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 3: LIVE CHAT */}
                  {liveTab === "chat" && (
                    <div className="flex flex-col h-[320px] sm:h-[360px]">
                      <div className="flex-1 overflow-y-auto studio-scroll space-y-2.5 pr-1">
                        {chatMessages.length === 0 ? (
                          <div className="h-full flex flex-col items-center justify-center text-center text-zinc-500 gap-1.5">
                            <MessageSquare size={22} />
                            <p className="text-xs">Say hi to your listening room!</p>
                          </div>
                        ) : (
                          chatMessages.map((m) => {
                            if (m.type === "system") {
                              return (
                                <p
                                  key={m.id}
                                  className="text-center text-[10.5px] font-medium text-zinc-500 py-0.5"
                                >
                                  {m.text}
                                </p>
                              );
                            }
                            const isMine =
                              yourSession?.userId &&
                              m.sender?.userId === yourSession.userId;
                            return (
                              <div
                                key={m.id}
                                className={`flex flex-col ${
                                  isMine ? "items-end" : "items-start"
                                }`}
                              >
                                {!isMine && (
                                  <span className="text-[10px] font-semibold text-zinc-400 mb-0.5 px-1">
                                    {m.sender?.name || "Listener"}
                                  </span>
                                )}
                                <div
                                  className={`max-w-[82%] px-3 py-2 rounded-2xl text-xs leading-relaxed ${
                                    isMine
                                      ? "bg-violet-600 text-white rounded-br-sm"
                                      : "bg-white/[0.08] text-zinc-100 rounded-bl-sm"
                                  }`}
                                >
                                  {m.text}
                                </div>
                                <span className="text-[9.5px] text-zinc-600 mt-0.5 px-1">
                                  {formatClock(m.ts)}
                                </span>
                              </div>
                            );
                          })
                        )}
                        <div ref={chatEndRef} />
                      </div>

                      <form
                        onSubmit={handleSendChat}
                        className="flex items-center gap-2 pt-3 mt-2 border-t border-white/[0.07]"
                      >
                        <input
                          type="text"
                          value={chatInput}
                          onChange={(e) => setChatInput(e.target.value)}
                          placeholder="Send a message..."
                          maxLength={300}
                          className="flex-1 min-w-0 px-3.5 py-2 rounded-full bg-[#222222] text-xs text-white placeholder:text-zinc-500 outline-none focus:ring-1 focus:ring-violet-500"
                        />
                        <button
                          type="submit"
                          disabled={!chatInput.trim()}
                          aria-label="Send chat message"
                          className="w-8 h-8 rounded-full bg-white disabled:bg-white/15 text-black disabled:text-zinc-500 flex items-center justify-center shrink-0 cursor-pointer disabled:cursor-not-allowed transition"
                        >
                          <Send size={13} className="-translate-x-[0.5px]" />
                        </button>
                      </form>
                    </div>
                  )}

                  {/* TAB 4: PEOPLE */}
                  {liveTab === "people" && (
                    <div className="space-y-2">
                      {(room.participants || []).map((p, idx) => {
                        const isThisHost = p.userId && p.userId === hostUserId;
                        const isMe =
                          yourSession?.userId && p.userId === yourSession.userId;
                        return (
                          <div
                            key={p.userId || idx}
                            className="flex items-center justify-between gap-2 bg-white/[0.04] px-3.5 py-2.5 rounded-xl border border-white/[0.05]"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {p.avatar ? (
                                <img
                                  src={p.avatar}
                                  alt={p.name}
                                  className="w-9 h-9 rounded-full object-cover shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full studio-gradient-btn flex items-center justify-center text-xs font-bold shrink-0">
                                  {p.name?.charAt(0)?.toUpperCase() || "U"}
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-white truncate">
                                  {p.name}
                                  {isMe && (
                                    <span className="ml-1.5 text-[10px] text-zinc-500">
                                      (You)
                                    </span>
                                  )}
                                </p>
                                {isThisHost && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300 mt-0.5">
                                    <Crown size={10} /> Host
                                  </span>
                                )}
                              </div>
                            </div>

                            {isHost && !isMe && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => transferHost(p.userId)}
                                  title="Make host"
                                  className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition"
                                >
                                  <Crown size={11} /> Host
                                </button>
                                <button
                                  type="button"
                                  onClick={() => kickUser(p.userId)}
                                  title="Remove from room"
                                  className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/25 text-red-400 cursor-pointer transition"
                                >
                                  <UserMinus size={13} />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* PRE-JOIN SCREEN */
              <div className="p-5 space-y-4">
                <div className="flex p-1 bg-white/[0.05] rounded-xl border border-white/[0.06]">
                  {["create", "join"].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setPreTab(t)}
                      className={`flex-1 py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
                        preTab === t
                          ? "bg-white text-black shadow"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {t === "create" ? "Create Session" : "Join with Code"}
                    </button>
                  ))}
                </div>

                {preTab === "create" ? (
                  <div className="space-y-4 text-center pt-1">
                    <div className="p-5 bg-white/[0.03] rounded-2xl border border-white/[0.06] space-y-2.5">
                      <div className="w-12 h-12 mx-auto rounded-2xl bg-violet-500/15 border border-violet-500/25 flex items-center justify-center text-violet-300">
                        <Sparkles size={22} />
                      </div>
                      <h4 className="font-bold text-white text-base">
                        Host a Listening Room
                      </h4>
                      <p className="text-xs text-zinc-400 max-w-xs mx-auto leading-relaxed">
                        Synced playback, shared upvoted queue, live chat, floating emoji reactions & Host-Only DJ mode.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => createRoom()}
                      disabled={isConnecting}
                      className="w-full py-3 studio-gradient-btn disabled:opacity-50 text-white font-semibold rounded-xl text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      {isConnecting ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <>
                          <Radio size={16} />
                          Start Session
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleJoin} className="space-y-4 pt-1">
                    <div className="space-y-2">
                      <label className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider block">
                        Room Code
                      </label>
                      <input
                        type="text"
                        maxLength={8}
                        value={inputCode}
                        onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                        placeholder="7X8K2M"
                        autoFocus
                        className="w-full px-4 py-3 bg-white/[0.05] border border-white/10 rounded-xl text-white font-mono text-center text-lg tracking-[0.25em] placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 transition"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isConnecting || !inputCode.trim()}
                      className="w-full py-3 studio-gradient-btn disabled:opacity-50 text-white font-semibold rounded-xl text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      {isConnecting ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <>
                          <Users size={16} />
                          Join Room
                        </>
                      )}
                    </button>
                  </form>
                )}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
