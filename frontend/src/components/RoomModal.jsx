import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useRoom } from "../context/RoomContext";
import { useAudio } from "../context/AudioContext";
import toast from "react-hot-toast";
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

  const { currentSong, isPlaying } = useAudio();

  const [inputCode, setInputCode] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [activeTab, setActiveTab] = useState("create"); // 'create' | 'join'

  const reactions = ["🔥", "❤️", "🎉", "👏", "🎧", "🚀"];

  // Copy room code
  const handleCopyCode = () => {
    if (!room?.code) return;
    navigator.clipboard.writeText(room.code);
    setCopiedCode(true);
    toast.success("Room code copied!");
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // Copy full invite link
  const handleCopyLink = () => {
    if (!room?.code) return;
    const inviteUrl = `${window.location.origin}/?room=${room.code}`;
    navigator.clipboard.writeText(inviteUrl);
    setCopiedLink(true);
    toast.success("Invite link copied!");
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleJoin = (e) => {
    e.preventDefault();
    if (!inputCode.trim()) return;
    const success = joinRoom(inputCode.trim());
    if (success) {
      setInputCode("");
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/70 backdrop-blur-md"
        />

        {/* Floating live reaction animation */}
        {latestReaction && (
          <motion.div
            key={latestReaction.id}
            initial={{ opacity: 1, y: 50, scale: 0.5 }}
            animate={{ opacity: 0, y: -120, scale: 1.5 }}
            transition={{ duration: 1.8, ease: "easeOut" }}
            className="fixed bottom-24 right-10 z-[100000] pointer-events-none flex items-center gap-2 bg-[#1f1f2e]/90 px-3 py-1.5 rounded-full border border-white/10 shadow-2xl"
          >
            <span className="text-3xl">{latestReaction.emoji}</span>
            <span className="text-xs text-zinc-300 font-medium">{latestReaction.sender}</span>
          </motion.div>
        )}

        {/* Modal Container */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="relative w-full max-w-md bg-[#12121a] border border-white/10 rounded-2xl p-6 shadow-2xl text-white overflow-hidden"
        >
          {/* Top accent glow */}
          <div className="absolute -top-24 -left-24 w-48 h-48 bg-[#1ed760]/20 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -top-24 -right-24 w-48 h-48 bg-[#7C4DFF]/20 rounded-full blur-3xl pointer-events-none" />

          {/* Header */}
          <div className="flex items-center justify-between pb-4 border-b border-white/10">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-gradient-to-tr from-[#1ed760]/20 to-[#7C4DFF]/20 border border-white/10 text-[#1ed760]">
                <Radio className="w-5 h-5 animate-pulse" />
              </div>
              <div>
                <h3 className="font-bold text-lg text-white flex items-center gap-2">
                  Listen Together
                  {room?.isConnected && (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#1ed760]/10 text-[#1ed760] border border-[#1ed760]/30">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#1ed760] animate-ping" />
                      LIVE
                    </span>
                  )}
                </h3>
                <p className="text-xs text-zinc-400">
                  {room?.isConnected
                    ? "Audio is synchronizing in real time"
                    : "Stream and control music together with friends"}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/5 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Modal Body */}
          <div className="mt-5 space-y-5">
            {room?.isConnected ? (
              // =================== ACTIVE ROOM VIEW ===================
              <>
                {/* Room Info Box */}
                <div className="bg-[#181824] p-4 rounded-xl border border-white/5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs uppercase font-semibold tracking-wider text-zinc-400">
                      Room Code
                    </span>
                    <span className="text-xs text-zinc-500 font-mono">
                      {room.participants?.length || 1} listening now
                    </span>
                  </div>

                  <div className="flex items-center justify-between bg-[#0e0e16] p-3 rounded-lg border border-white/10">
                    <span className="text-2xl font-black tracking-widest text-[#1ed760] font-mono">
                      {room.code}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={handleCopyCode}
                        className="px-2.5 py-1.5 bg-white/10 hover:bg-white/20 rounded-md text-xs font-semibold flex items-center gap-1.5 transition"
                        title="Copy Code"
                      >
                        {copiedCode ? <Check className="w-3.5 h-3.5 text-[#1ed760]" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedCode ? "Copied" : "Code"}
                      </button>
                      <button
                        onClick={handleCopyLink}
                        className="px-2.5 py-1.5 bg-[#1ed760] hover:bg-[#1fdf64] text-black rounded-md text-xs font-bold flex items-center gap-1.5 transition"
                        title="Copy Invite Link"
                      >
                        {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                        {copiedLink ? "Copied" : "Link"}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Now Playing in Room */}
                {currentSong && (
                  <div className="flex items-center gap-3 bg-[#181824] p-3 rounded-xl border border-white/5">
                    {currentSong.image?.[1]?.url ? (
                      <img
                        src={currentSong.image[1].url}
                        alt="cover"
                        className="w-12 h-12 rounded-lg object-cover shadow"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-zinc-800 flex items-center justify-center text-zinc-500">
                        <Music className="w-6 h-6" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-[#1ed760] uppercase tracking-wider flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#1ed760]" />
                        Now Synced
                      </p>
                      <p className="text-sm font-semibold truncate text-white">{currentSong.name}</p>
                      <p className="text-xs text-zinc-400 truncate">
                        {currentSong.artists?.primary?.map((a) => a.name).join(", ") || "Unknown Artist"}
                      </p>
                    </div>
                  </div>
                )}

                {/* Participants List */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-400 font-semibold px-1">
                    <span className="flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5" />
                      Listeners ({room.participants?.length || 1})
                    </span>
                    <span className="text-[11px] text-zinc-500">Instant bi-directional sync</span>
                  </div>

                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                    {room.participants && room.participants.length > 0 ? (
                      room.participants.map((p, idx) => (
                        <div
                          key={p.userId || idx}
                          className="flex items-center justify-between bg-[#181824]/60 px-3 py-2 rounded-lg border border-white/5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {p.avatar ? (
                              <img src={p.avatar} alt={p.name} className="w-7 h-7 rounded-full object-cover" />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center text-xs font-bold text-white">
                                {p.name ? p.name.charAt(0).toUpperCase() : "U"}
                              </div>
                            )}
                            <span className="text-sm font-medium truncate text-zinc-200">
                              {p.name}
                              {(p.userId === currentUser?.userid || p.userId === currentUser?.google_id) && (
                                <span className="ml-1.5 text-[10px] text-zinc-400">(You)</span>
                              )}
                            </span>
                          </div>
                          {idx === 0 && (
                            <span className="text-[10px] font-semibold bg-white/10 text-zinc-300 px-2 py-0.5 rounded-full flex items-center gap-1">
                              <Shield className="w-3 h-3 text-amber-400" /> Host
                            </span>
                          )}
                        </div>
                      ))
                    ) : (
                      <div className="text-center py-3 text-xs text-zinc-500">
                        Waiting for friends to join...
                      </div>
                    )}
                  </div>
                </div>

                {/* Quick Reactions Bar */}
                <div className="flex items-center justify-between bg-[#181824] px-3 py-2 rounded-xl border border-white/5">
                  <span className="text-xs text-zinc-400 font-medium flex items-center gap-1">
                    <Smile className="w-3.5 h-3.5 text-zinc-400" /> React:
                  </span>
                  <div className="flex items-center gap-1.5">
                    {reactions.map((emoji) => (
                      <button
                        key={emoji}
                        onClick={() => sendReaction(emoji)}
                        className="hover:scale-130 active:scale-95 transition text-lg px-1 cursor-pointer"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Leave Session Button */}
                <button
                  onClick={() => {
                    leaveRoom();
                    onClose();
                  }}
                  className="w-full py-2.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition"
                >
                  <LogOut className="w-4 h-4" />
                  Leave Session
                </button>
              </>
            ) : (
              // =================== CREATE OR JOIN VIEW ===================
              <>
                {/* Tabs */}
                <div className="flex p-1 bg-[#181824] rounded-xl border border-white/5">
                  <button
                    onClick={() => setActiveTab("create")}
                    className={`flex-1 py-2 text-xs font-bold rounded-lg transition ${
                      activeTab === "create"
                        ? "bg-[#1ed760] text-black shadow-lg"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    Create Session
                  </button>
                  <button
                    onClick={() => setActiveTab("join")}
                    className={`flex-1 py-2 text-xs font-bold rounded-lg transition ${
                      activeTab === "join"
                        ? "bg-[#1ed760] text-black shadow-lg"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    Join with Code
                  </button>
                </div>

                {activeTab === "create" ? (
                  <div className="space-y-4 text-center py-2">
                    <div className="p-4 bg-[#181824] rounded-xl border border-white/5 space-y-2">
                      <div className="w-12 h-12 mx-auto rounded-full bg-[#1ed760]/10 border border-[#1ed760]/20 flex items-center justify-center text-[#1ed760]">
                        <Sparkles className="w-6 h-6" />
                      </div>
                      <h4 className="font-bold text-white text-base">Host a Listening Session</h4>
                      <p className="text-xs text-zinc-400 max-w-xs mx-auto">
                        Create a private room, share the code or link with friends, and whatever anyone plays will play together simultaneously.
                      </p>
                    </div>

                    <button
                      onClick={async () => {
                        await createRoom();
                      }}
                      disabled={isConnecting}
                      className="w-full py-3 bg-[#1ed760] hover:bg-[#1fdf64] disabled:opacity-50 text-black font-bold rounded-xl text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-[#1ed760]/20 cursor-pointer"
                    >
                      {isConnecting ? (
                        <div className="w-5 h-5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <>
                          <Radio className="w-4 h-4" />
                          Start Session Now
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleJoin} className="space-y-4 py-2">
                    <div className="space-y-2">
                      <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
                        Room Code
                      </label>
                      <input
                        type="text"
                        maxLength={8}
                        value={inputCode}
                        onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                        placeholder="e.g. 7X8K2M"
                        className="w-full px-4 py-3 bg-[#181824] border border-white/10 rounded-xl text-white font-mono text-center text-lg tracking-widest placeholder:text-zinc-600 focus:outline-none focus:border-[#1ed760] transition"
                        autoFocus
                      />
                      <p className="text-[11px] text-zinc-500 text-center">
                        Ask the host for the 6-character room code or open their invite link
                      </p>
                    </div>

                    <button
                      type="submit"
                      disabled={isConnecting || !inputCode.trim()}
                      className="w-full py-3 bg-[#1ed760] hover:bg-[#1fdf64] disabled:opacity-50 text-black font-bold rounded-xl text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-[#1ed760]/20 cursor-pointer"
                    >
                      {isConnecting ? (
                        <div className="w-5 h-5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <>
                          <Users className="w-4 h-4" />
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
    </AnimatePresence>
  );
}
