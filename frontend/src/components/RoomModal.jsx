import { useState } from "react";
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
  Smile,
  Shield,
} from "lucide-react";
import { useRoom } from "@/context/RoomContext";
import { useAudio } from "@/context/AudioContext";
import { getArtistNames, getImageUrl } from "@/utils/media";
import { copyToClipboard } from "@/utils/clipboard";
import { notify } from "@/utils/toast";

const REACTIONS = ["🔥", "❤️", "🎉", "👏", "🎧", "🚀"];

export default function RoomModal({ isOpen, onClose }) {
  const {
    room,
    isConnecting,
    createRoom,
    joinRoom,
    leaveRoom,
    sendReaction,
    latestReaction,
    currentUser,
  } = useRoom();
  const { currentSong } = useAudio();

  const [inputCode, setInputCode] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [activeTab, setActiveTab] = useState("create");

  const handleCopyCode = async () => {
    if (!room?.code) return;
    const ok = await copyToClipboard(room.code);
    if (ok) {
      setCopiedCode(true);
      notify.success("Room code copied!", { id: "room-copy" });
      setTimeout(() => setCopiedCode(false), 2000);
    } else {
      notify.error("Couldn't copy room code", { id: "room-copy" });
    }
  };

  const handleCopyLink = async () => {
    if (!room?.code) return;
    const ok = await copyToClipboard(`${window.location.origin}/?room=${room.code}`);
    if (ok) {
      setCopiedLink(true);
      notify.success("Invite link copied!", { id: "room-copy" });
      setTimeout(() => setCopiedLink(false), 2000);
    } else {
      notify.error("Couldn't copy invite link", { id: "room-copy" });
    }
  };

  const handleJoin = (e) => {
    e.preventDefault();
    if (!inputCode.trim()) return;
    if (joinRoom(inputCode.trim())) setInputCode("");
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
          />

          {latestReaction && (
            <motion.div
              key={latestReaction.id}
              initial={{ opacity: 1, y: 40, scale: 0.6 }}
              animate={{ opacity: 0, y: -110, scale: 1.4 }}
              transition={{ duration: 1.7, ease: "easeOut" }}
              className="fixed bottom-24 right-8 z-[110] pointer-events-none flex items-center gap-2 bg-[#161622]/95 px-3 py-1.5 rounded-full border border-white/10 shadow-2xl"
            >
              <span className="text-2xl">{latestReaction.emoji}</span>
              <span className="text-xs text-zinc-200 font-medium">
                {latestReaction.sender}
              </span>
            </motion.div>
          )}

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto studio-scroll bg-[#181818] border border-white/10 rounded-xl p-4 sm:p-6 shadow-2xl text-white"
          >
            <div className="pointer-events-none absolute -top-24 -left-24 w-48 h-48 bg-violet-500/15 rounded-full blur-3xl" />

            {/* Header */}
            <div className="relative flex items-center justify-between pb-4 border-b border-white/[0.08]">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-violet-500/15 border border-violet-500/25 text-violet-300">
                  <Radio size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white flex items-center gap-2">
                    Listen Together
                    {room?.isConnected && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/20 text-violet-300 border border-violet-500/35">
                        <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-pulse" />
                        LIVE
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {room?.isConnected
                      ? "Playback synced in real time"
                      : "Share music simultaneously with friends"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-1.5 text-zinc-400 hover:text-white rounded-full hover:bg-white/10 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="relative mt-5 space-y-4">
              {room?.isConnected ? (
                <>
                  <div className="bg-white/[0.04] p-4 rounded-2xl border border-white/[0.06] space-y-3">
                    <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      <span>Room Code</span>
                      <span className="tabular-nums">
                        {room.participants?.length || 1} listening
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 bg-[#09090e] p-3 rounded-xl border border-white/[0.08]">
                      <span className="text-lg sm:text-xl font-black tracking-[0.18em] sm:tracking-[0.2em] studio-text-gradient font-mono">
                        {room.code}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleCopyCode}
                          className="px-2.5 py-1.5 bg-white/10 hover:bg-white/15 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                        >
                          {copiedCode ? <Check size={13} className="text-violet-400" /> : <Copy size={13} />}
                          {copiedCode ? "Copied" : "Code"}
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyLink}
                          className="px-2.5 py-1.5 studio-gradient-btn text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                        >
                          {copiedLink ? <Check size={13} /> : <Share2 size={13} />}
                          {copiedLink ? "Copied" : "Invite"}
                        </button>
                      </div>
                    </div>
                  </div>

                  {currentSong && (
                    <div className="flex items-center gap-3 bg-white/[0.04] p-3 rounded-2xl border border-white/[0.06]">
                      {currentSong.image ? (
                        <img
                          src={getImageUrl(currentSong.image, 1)}
                          alt={currentSong.name}
                          className="w-11 h-11 rounded-xl object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center text-zinc-400">
                          <Music size={18} />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-[10px] font-bold text-violet-400 uppercase tracking-wider">
                          Now Synced
                        </p>
                        <p className="text-sm font-semibold truncate text-white">
                          {currentSong.name}
                        </p>
                        <p className="text-xs text-zinc-400 truncate">
                          {getArtistNames(currentSong)}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-zinc-400 font-semibold px-1">
                      <span className="flex items-center gap-1.5">
                        <Users size={13} />
                        Listeners ({room.participants?.length || 1})
                      </span>
                    </div>
                    <div className="max-h-32 overflow-y-auto studio-scroll space-y-1.5">
                      {room.participants?.length > 0 ? (
                        room.participants.map((p, idx) => (
                          <div
                            key={p.userId || idx}
                            className="flex items-center justify-between bg-white/[0.03] px-3 py-2 rounded-xl border border-white/[0.05]"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {p.avatar ? (
                                <img
                                  src={p.avatar}
                                  alt={p.name}
                                  className="w-7 h-7 rounded-full object-cover"
                                />
                              ) : (
                                <div className="w-7 h-7 rounded-full studio-gradient-btn flex items-center justify-center text-xs font-bold">
                                  {p.name?.charAt(0)?.toUpperCase() || "U"}
                                </div>
                              )}
                              <span className="text-xs font-medium truncate text-zinc-200">
                                {p.name}
                                {(p.userId === currentUser?.userid ||
                                  p.userId === currentUser?.google_id) && (
                                  <span className="ml-1.5 text-[10px] text-zinc-500">
                                    (You)
                                  </span>
                                )}
                              </span>
                            </div>
                            {idx === 0 && (
                              <span className="text-[10px] font-semibold bg-amber-500/15 text-amber-300 px-2 py-0.5 rounded-full flex items-center gap-1">
                                <Shield size={11} /> Host
                              </span>
                            )}
                          </div>
                        ))
                      ) : (
                        <p className="text-center py-3 text-xs text-zinc-500">
                          Waiting for friends to join...
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white/[0.04] px-3 sm:px-3.5 py-2 rounded-2xl border border-white/[0.06]">
                    <span className="text-xs text-zinc-400 font-medium flex items-center gap-1.5">
                      <Smile size={14} /> React
                    </span>
                    <div className="flex items-center gap-1">
                      {REACTIONS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => sendReaction(emoji)}
                          className="hover:scale-125 active:scale-95 transition text-lg px-1 cursor-pointer"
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
                    className="w-full py-2.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <LogOut size={15} />
                    Leave Session
                  </button>
                </>
              ) : (
                <>
                  <div className="flex p-1 bg-white/[0.05] rounded-xl border border-white/[0.06]">
                    {["create", "join"].map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setActiveTab(t)}
                        className={`flex-1 py-2 text-xs font-semibold rounded-lg transition cursor-pointer capitalize ${
                          activeTab === t
                            ? "bg-white text-black shadow"
                            : "text-zinc-400 hover:text-white"
                        }`}
                      >
                        {t === "create" ? "Create Session" : "Join with Code"}
                      </button>
                    ))}
                  </div>

                  {activeTab === "create" ? (
                    <div className="space-y-4 text-center pt-1">
                      <div className="p-5 bg-white/[0.03] rounded-2xl border border-white/[0.06] space-y-2">
                        <div className="w-12 h-12 mx-auto rounded-2xl bg-violet-500/15 border border-violet-500/25 flex items-center justify-center text-violet-300">
                          <Sparkles size={22} />
                        </div>
                        <h4 className="font-bold text-white text-base">
                          Host a Listening Room
                        </h4>
                        <p className="text-xs text-zinc-400 max-w-xs mx-auto leading-relaxed">
                          Share a 6-character code or link and play, pause, or seek together in sync.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => createRoom()}
                        disabled={isConnecting}
                        className="w-full py-3 studio-gradient-btn disabled:opacity-50 text-white font-semibold rounded-xl text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        {isConnecting ? (
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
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
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                          <>
                            <Users size={16} />
                            Join Room
                          </>
                        )}
                      </button>
                    </form>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
