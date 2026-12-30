import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Play,
  Pause,
  Shuffle,
  Copy,
  Share2,
  Trash2,
  Plus,
  ArrowLeft,
  Heart,
  Sparkles,
  Users,
  Music2,
  Loader2,
  Link2,
} from "lucide-react";
import SmartImage from "@/components/SmartImage";
import Equalizer from "@/components/Equalizer";
import StudioLoader from "@/components/StudioLoader";
import ConfirmModal from "@/components/ConfirmModal";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { useCurrentUser } from "@/hooks/service";
import { copyToClipboard } from "@/utils/clipboard";
import { getArtistNames, getImageUrl, getSongId, getSongTitle } from "@/utils/media";
import { notify } from "@/utils/toast";

const API_URL = import.meta.env.VITE_API_URL2;

function getFirstName(name = "") {
  return String(name || "Friend").trim().split(" ")[0] || "Friend";
}

function AvatarCircle({ user, sizeClass = "w-16 h-16", ringClass = "ring-black" }) {
  const initial = (user?.name || "?").charAt(0).toUpperCase();
  return (
    <span
      className={`${sizeClass} rounded-full overflow-hidden shrink-0 inline-flex items-center justify-center bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white font-bold ring-4 ${ringClass} shadow-2xl`}
    >
      {user?.avatar ? (
        <img
          src={user.avatar}
          alt={user.name || "Friend"}
          className="w-full h-full object-cover"
        />
      ) : (
        <span className="text-lg">{initial}</span>
      )}
    </span>
  );
}

function getInviteUrl(code) {
  if (typeof window === "undefined") return `/blend/${code}`;
  return `${window.location.origin}/blend/${code}`;
}

export default function Blend() {
  const { code: routeCode } = useParams();
  const code = routeCode ? routeCode.toUpperCase() : null;
  const navigate = useNavigate();
  const { data: currentUser } = useCurrentUser();
  const {
    currentSong,
    isPlaying,
    playSong,
    togglePlayPause,
    setPlaylistSongs,
    activeCollectionKey,
    setActiveCollectionKey,
  } = useAudio();
  const { isLiked, toggleLike } = useLibrary();

  const [blends, setBlends] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(null);

  const authHeaders = () => {
    const token = localStorage.getItem("token");
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const fetchList = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch(`${API_URL}/api/blend`, {
        headers: authHeaders(),
      });
      const data = await res.json();
      if (data?.success && Array.isArray(data.data)) {
        setBlends(data.data);
      }
    } catch {
      notify.error("Couldn't load your blends", { id: "blend" });
    } finally {
      setLoadingList(false);
    }
  }, []);

  const fetchDetail = useCallback(async (targetCode) => {
    setLoadingDetail(true);
    setDetailError("");
    try {
      const res = await fetch(
        `${API_URL}/api/blend/${encodeURIComponent(targetCode)}`,
        { headers: authHeaders() }
      );
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setDetail(null);
        setDetailError(data?.message || "Blend not found");
        return;
      }
      setDetail(data.data);
    } catch {
      setDetail(null);
      setDetailError("Couldn't load this Blend right now.");
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (code) fetchDetail(code);
    else fetchList();
  }, [code, fetchDetail, fetchList]);

  const handleCreateBlend = async () => {
    setCreating(true);
    try {
      const res = await fetch(`${API_URL}/api/blend/create`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data.data?.code) {
        throw new Error(data?.message || "Create failed");
      }
      notify.success("Blend invite created!", { id: "blend" });
      navigate(`/blend/${data.data.code}`);
    } catch (err) {
      notify.error(err?.message || "Couldn't create Blend", { id: "blend" });
    } finally {
      setCreating(false);
    }
  };

  const handleJoinSubmit = (e) => {
    e.preventDefault();
    const cleaned = joinCodeInput
      .trim()
      .replace(/^.*\/blend\//i, "")
      .replace(/[^a-z0-9]/gi, "")
      .toUpperCase();
    if (cleaned.length < 4) {
      notify.info("Enter a valid Blend code or invite link", { id: "blend" });
      return;
    }
    setJoinCodeInput("");
    navigate(`/blend/${cleaned}`);
  };

  const handleJoinBlend = async () => {
    if (!code) return;
    setJoining(true);
    try {
      const res = await fetch(
        `${API_URL}/api/blend/${encodeURIComponent(code)}/join`,
        {
          method: "POST",
          headers: authHeaders(),
        }
      );
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || "Couldn't join Blend");
      }
      notify.success("Blend unlocked!", { id: "blend" });
      await fetchDetail(code);
    } catch (err) {
      notify.error(err?.message || "Couldn't join Blend", { id: "blend" });
    } finally {
      setJoining(false);
    }
  };

  const handleCopyInvite = async (targetCode) => {
    const ok = await copyToClipboard(getInviteUrl(targetCode));
    if (ok) notify.success("Invite link copied!", { id: "blend-copy" });
    else notify.error("Couldn't copy link", { id: "blend-copy" });
  };

  const handleShareInvite = async (targetCode) => {
    const url = getInviteUrl(targetCode);
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Join my Spodcast Blend",
          text: "Let's see our music taste match % on Spodcast!",
          url,
        });
        return;
      } catch {
        // fallback to copy
      }
    }
    await handleCopyInvite(targetCode);
  };

  const handleDeleteBlend = async () => {
    if (!confirmDelete) return;
    try {
      const res = await fetch(
        `${API_URL}/api/blend/${encodeURIComponent(confirmDelete)}`,
        {
          method: "DELETE",
          headers: authHeaders(),
        }
      );
      const data = await res.json();
      if (!res.ok || !data?.success) throw new Error("Delete failed");
      notify.success("Blend removed", { id: "blend" });
      const deletedCode = confirmDelete;
      setConfirmDelete(null);
      if (code === deletedCode) {
        navigate("/blend", { replace: true });
      } else {
        setBlends((prev) => prev.filter((b) => b.code !== deletedCode));
      }
    } catch {
      notify.error("Couldn't remove Blend", { id: "blend" });
      setConfirmDelete(null);
    }
  };

  const mixSongs = useMemo(() => detail?.songs || [], [detail?.songs]);
  const blendKey = code ? `blend:${code}` : "";
  const isBlendCurrent = Boolean(blendKey && activeCollectionKey === blendKey);

  const handlePlayAll = (shuffle = false) => {
    if (!mixSongs.length) return;
    if (!shuffle && isBlendCurrent) {
      togglePlayPause();
      return;
    }
    const queue = shuffle
      ? [...mixSongs].sort(() => Math.random() - 0.5)
      : mixSongs;
    setPlaylistSongs(queue);
    setActiveCollectionKey(blendKey);
    playSong(getSongId(queue[0]), queue, true);
  };

  const handlePlayTrack = (song) => {
    const sid = getSongId(song);
    if (!sid) return;
    if (getSongId(currentSong) === sid) {
      togglePlayPause();
      return;
    }
    setPlaylistSongs(mixSongs);
    setActiveCollectionKey(blendKey);
    playSong(sid, mixSongs, true);
  };

  // ==================== HUB VIEW (/blend) ====================
  if (!code) {
    return (
      <div className="p-4 sm:p-6 md:p-8 2xl:p-10 pb-14 space-y-8 fade-up-soft">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-3xl p-6 sm:p-9 bg-gradient-to-br from-violet-700/75 via-fuchsia-700/55 to-indigo-900/80 border border-white/15 shadow-[0_20px_70px_rgba(88,28,135,0.35)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-20 w-72 h-72 rounded-full bg-fuchsia-400/25 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-10 -bottom-24 w-64 h-64 rounded-full bg-violet-400/25 blur-3xl"
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-xl">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/30 border border-white/15 text-[11px] font-bold uppercase tracking-wider text-white/90">
                <Sparkles size={12} className="text-fuchsia-300" />
                Spodcast Blend
              </span>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white leading-tight">
                Match your music vibe with friends
              </h1>
              <p className="text-sm sm:text-base text-white/80 leading-relaxed">
                Share one invite link to unlock your taste match %, shared favorite artists, and a 50/50 blended playlist updated from both libraries.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleCreateBlend}
                  disabled={creating}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-black text-sm font-bold hover:scale-[1.02] active:scale-[0.98] transition cursor-pointer disabled:opacity-60 shadow-xl"
                >
                  {creating ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Plus size={16} strokeWidth={2.6} />
                  )}
                  Create a Blend
                </button>

                <form
                  onSubmit={handleJoinSubmit}
                  className="flex items-center gap-1.5 rounded-full bg-black/35 border border-white/15 pl-3.5 pr-1.5 py-1"
                >
                  <Link2 size={14} className="text-white/60 shrink-0" />
                  <input
                    type="text"
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value)}
                    placeholder="Paste code or link"
                    aria-label="Blend invite code or link"
                    className="w-36 sm:w-44 bg-transparent text-xs sm:text-sm text-white placeholder:text-white/50 outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-bold text-white transition cursor-pointer"
                  >
                    Join
                  </button>
                </form>
              </div>
            </div>

            {/* Iconic overlapping dual circles */}
            <div className="hidden sm:flex items-center justify-center shrink-0 pr-4">
              <div className="flex items-center -space-x-6">
                <AvatarCircle
                  user={currentUser}
                  sizeClass="w-24 h-24 md:w-28 md:h-28"
                  ringClass="ring-white/20"
                />
                <span className="w-24 h-24 md:w-28 md:h-28 rounded-full bg-gradient-to-br from-fuchsia-500/80 to-indigo-500/80 backdrop-blur-md border-2 border-dashed border-white/50 flex items-center justify-center text-white shadow-2xl">
                  <Users size={34} />
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Your Blends List */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Your Blends
            </h2>
          </div>

          {loadingList ? (
            <StudioLoader variant="inline" label="Loading blends…" />
          ) : blends.length === 0 ? (
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] py-14 px-6 text-center">
              <Users size={30} className="mx-auto text-zinc-500 mb-3" />
              <p className="text-base font-bold text-white">No Blends yet</p>
              <p className="text-sm text-[#b3b3b3] mt-1 max-w-sm mx-auto">
                Create an invite link and send it to a friend to see how closely your music tastes match.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
              {blends.map((b) => {
                const other = b.role === "creator" ? b.partner : b.creator;
                const isReady = b.status === "ready" && other;
                return (
                  <div
                    key={b.code}
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(`/blend/${b.code}`)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") navigate(`/blend/${b.code}`);
                    }}
                    className="group relative rounded-2xl p-4 bg-[#181818] hover:bg-[#232323] border border-white/[0.06] transition cursor-pointer flex flex-col gap-4"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center -space-x-3">
                        <AvatarCircle
                          user={b.creator}
                          sizeClass="w-12 h-12"
                          ringClass="ring-[#181818]"
                        />
                        {b.partner ? (
                          <AvatarCircle
                            user={b.partner}
                            sizeClass="w-12 h-12"
                            ringClass="ring-[#181818]"
                          />
                        ) : (
                          <span className="w-12 h-12 rounded-full bg-white/[0.07] border border-dashed border-white/30 flex items-center justify-center text-white/60 ring-4 ring-[#181818]">
                            <Plus size={16} />
                          </span>
                        )}
                      </div>

                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          isReady
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/25"
                            : "bg-amber-500/15 text-amber-200 border border-amber-400/25"
                        }`}
                      >
                        {isReady ? "Matched" : "Pending"}
                      </span>
                    </div>

                    <div>
                      <p className="text-base font-bold text-white truncate">
                        {isReady
                          ? `${getFirstName(b.creator?.name)} + ${getFirstName(
                              b.partner?.name
                            )}`
                          : "Waiting for friend"}
                      </p>
                      <p className="text-xs text-[#b3b3b3] mt-0.5 font-mono">
                        Code: {b.code}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopyInvite(b.code);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white transition cursor-pointer"
                      >
                        <Copy size={12} />
                        Copy link
                      </button>
                      <button
                        type="button"
                        aria-label="Delete blend"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDelete(b.code);
                        }}
                        className="ml-auto p-1.5 rounded-full text-[#b3b3b3] hover:text-red-400 hover:bg-red-500/10 transition cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <ConfirmModal
          open={Boolean(confirmDelete)}
          title="Remove this Blend?"
          description="This will remove the shared Blend playlist and invalidate its invite link."
          confirmText="Remove"
          cancelText="Cancel"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={handleDeleteBlend}
        />
      </div>
    );
  }

  // ==================== DETAIL VIEW (/blend/:code) ====================
  if (loadingDetail) {
    return <StudioLoader label="Blending your tastes" />;
  }

  if (detailError || !detail) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <Users size={36} className="text-zinc-500 mb-3" />
        <h2 className="text-xl font-bold text-white">Blend unavailable</h2>
        <p className="text-sm text-[#b3b3b3] mt-1 mb-5">
          {detailError || "We couldn't find this Blend."}
        </p>
        <button
          type="button"
          onClick={() => navigate("/blend")}
          className="px-5 py-2 rounded-full bg-white/10 hover:bg-white/15 text-sm font-semibold text-white cursor-pointer"
        >
          Back to Blends
        </button>
      </div>
    );
  }

  const creatorFirst = getFirstName(detail.creator?.name);
  const partnerFirst = getFirstName(detail.partner?.name);

  // Pending invite state (either creator waiting OR friend ready to join)
  if (detail.status === "pending") {
    const inviteUrl = getInviteUrl(detail.code);
    return (
      <div className="p-4 sm:p-6 md:p-8 pb-14 max-w-2xl mx-auto space-y-6 fade-up-soft">
        <button
          type="button"
          onClick={() => navigate("/blend")}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#b3b3b3] hover:text-white transition cursor-pointer"
        >
          <ArrowLeft size={14} />
          All Blends
        </button>

        <div className="relative overflow-hidden rounded-3xl p-7 sm:p-10 text-center bg-gradient-to-br from-violet-700/70 via-fuchsia-700/50 to-indigo-950/90 border border-white/15 shadow-2xl space-y-6">
          <div className="flex items-center justify-center -space-x-5">
            <AvatarCircle
              user={detail.creator}
              sizeClass="w-24 h-24"
              ringClass="ring-white/20"
            />
            <span className="w-24 h-24 rounded-full bg-black/35 border-2 border-dashed border-white/45 flex items-center justify-center text-white/80">
              {detail.isMember ? <Users size={28} /> : <AvatarCircle user={currentUser} sizeClass="w-24 h-24" ringClass="ring-white/20" />}
            </span>
          </div>

          {detail.isMember ? (
            <>
              <div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/30 text-[11px] font-bold uppercase tracking-wider text-violet-200 mb-3">
                  Waiting for friend
                </span>
                <h1 className="text-2xl sm:text-3xl font-black text-white">
                  Share your Blend invite
                </h1>
                <p className="text-sm text-white/75 mt-2">
                  Send this link to a friend. The moment they join, your taste match % and shared playlist will unlock!
                </p>
              </div>

              <div className="rounded-xl bg-black/35 border border-white/15 px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-xs sm:text-sm text-white/90 truncate font-mono">
                  {inviteUrl}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyInvite(detail.code)}
                  className="px-3.5 py-1.5 rounded-full bg-white text-black text-xs font-bold hover:scale-105 transition shrink-0 cursor-pointer"
                >
                  Copy
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => handleShareInvite(detail.code)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white/15 hover:bg-white/25 text-sm font-bold text-white transition cursor-pointer"
                >
                  <Share2 size={15} />
                  Share invite
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(detail.code)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-black/25 hover:bg-red-500/20 text-sm font-semibold text-white/80 hover:text-red-300 transition cursor-pointer"
                >
                  <Trash2 size={15} />
                  Delete
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                <h1 className="text-2xl sm:text-3xl font-black text-white">
                  {creatorFirst} invited you to Blend!
                </h1>
                <p className="text-sm text-white/75 mt-2">
                  Combine your Liked Songs &amp; recent plays to discover your taste match % and build a shared playlist.
                </p>
              </div>

              <button
                type="button"
                onClick={handleJoinBlend}
                disabled={joining}
                className="inline-flex items-center gap-2 px-7 py-3 rounded-full bg-white text-black text-sm font-extrabold hover:scale-105 active:scale-95 transition cursor-pointer disabled:opacity-60 shadow-xl"
              >
                {joining ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Sparkles size={16} />
                )}
                Join Blend
              </button>
            </>
          )}
        </div>

        <ConfirmModal
          open={Boolean(confirmDelete)}
          title="Delete this invite?"
          description="Anyone with this link won't be able to join anymore."
          confirmText="Delete"
          cancelText="Cancel"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={handleDeleteBlend}
        />
      </div>
    );
  }

  // ==================== MATCHED VIEW ====================
  return (
    <div className="pb-14 fade-up-soft">
      {/* Dramatic Match % Hero */}
      <section className="relative overflow-hidden px-4 sm:px-6 md:px-8 2xl:px-10 pt-6 pb-8 bg-gradient-to-b from-violet-700/65 via-fuchsia-800/35 to-[#121212]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 left-1/4 w-96 h-96 rounded-full bg-fuchsia-500/25 blur-3xl"
        />

        <button
          type="button"
          onClick={() => navigate("/blend")}
          className="relative z-10 inline-flex items-center gap-1.5 text-xs font-bold text-white/75 hover:text-white transition mb-6 cursor-pointer"
        >
          <ArrowLeft size={14} />
          All Blends
        </button>

        <div className="relative z-10 flex flex-col md:flex-row md:items-end gap-6 sm:gap-8">
          <div className="flex items-center -space-x-6 shrink-0">
            <AvatarCircle
              user={detail.creator}
              sizeClass="w-28 h-28 sm:w-36 sm:h-36"
              ringClass="ring-white/20"
            />
            <AvatarCircle
              user={detail.partner}
              sizeClass="w-28 h-28 sm:w-36 sm:h-36"
              ringClass="ring-white/20"
            />
          </div>

          <div className="space-y-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-fuchsia-200">
              <Sparkles size={12} />
              Spodcast Blend
            </span>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-white">
              {creatorFirst} + {partnerFirst}
            </h1>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {detail.matchScore !== null ? (
                <motion.span
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className="inline-flex items-baseline gap-1.5 px-4 py-1 rounded-full bg-white text-black font-black shadow-lg"
                >
                  <span className="text-xl sm:text-2xl tabular-nums">
                    {detail.matchScore}%
                  </span>
                  <span className="text-xs uppercase tracking-wide">
                    Taste Match
                  </span>
                </motion.span>
              ) : (
                <span className="text-xs sm:text-sm text-white/75">
                  Like a few songs on both accounts to unlock your match %!
                </span>
              )}
              <span className="text-xs sm:text-sm text-white/75 font-medium">
                {mixSongs.length} blended tracks
                {detail.sharedSongsCount > 0 &&
                  ` · ${detail.sharedSongsCount} shared`}
              </span>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="relative z-10 flex flex-wrap items-center gap-3 mt-7">
          {mixSongs.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => handlePlayAll(false)}
                className="w-13 h-13 rounded-full studio-gradient-btn flex items-center justify-center cursor-pointer shadow-xl btn-press"
                aria-label="Play Blend"
              >
                {isBlendCurrent && isPlaying ? (
                  <Pause size={22} fill="currentColor" />
                ) : (
                  <Play size={22} fill="currentColor" className="translate-x-[1px]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => handlePlayAll(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition cursor-pointer"
              >
                <Shuffle size={14} />
                Shuffle
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => handleShareInvite(detail.code)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition cursor-pointer"
          >
            <Share2 size={14} />
            Share
          </button>

          <button
            type="button"
            onClick={() => setConfirmDelete(detail.code)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-red-500/20 text-xs font-semibold text-zinc-300 hover:text-red-300 transition cursor-pointer ml-auto"
          >
            <Trash2 size={14} />
            Leave
          </button>
        </div>
      </section>

      <div className="px-4 sm:px-6 md:px-8 2xl:px-10 space-y-8 mt-2">
        {/* Vibe Breakdown */}
        {(detail.sharedArtists?.length > 0 ||
          detail.creatorUniqueArtists?.length > 0 ||
          detail.partnerUniqueArtists?.length > 0) && (
          <section className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="rounded-2xl p-4 bg-white/[0.04] border border-white/[0.07] space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-fuchsia-300">
                You both love
              </p>
              {detail.sharedArtists?.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {detail.sharedArtists.map((a) => (
                    <span
                      key={a}
                      className="px-2.5 py-1 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/25 text-xs font-semibold text-white"
                    >
                      {a}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#b3b3b3]">
                  Discovering your common artists as you like more tracks.
                </p>
              )}
            </div>

            <div className="rounded-2xl p-4 bg-white/[0.04] border border-white/[0.07] space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-violet-300">
                {creatorFirst} brings
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(detail.creatorUniqueArtists || []).map((a) => (
                  <span
                    key={a}
                    className="px-2.5 py-1 rounded-full bg-white/[0.08] text-xs font-semibold text-white/90"
                  >
                    {a}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-2xl p-4 bg-white/[0.04] border border-white/[0.07] space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                {partnerFirst} brings
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(detail.partnerUniqueArtists || []).map((a) => (
                  <span
                    key={a}
                    className="px-2.5 py-1 rounded-full bg-white/[0.08] text-xs font-semibold text-white/90"
                  >
                    {a}
                  </span>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Shared Blend Mix Tracklist */}
        <section className="space-y-2">
          <h2 className="text-xl font-bold tracking-tight text-white mb-3">
            Shared Mix
          </h2>

          {mixSongs.length === 0 ? (
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] py-12 text-center">
              <Music2 size={28} className="mx-auto text-zinc-500 mb-2" />
              <p className="text-sm font-bold text-white">No tracks to blend yet</p>
              <p className="text-xs text-[#b3b3b3] mt-1">
                Play or like a few songs to automatically fill this playlist!
              </p>
            </div>
          ) : (
            <div className="space-y-0.5">
              {mixSongs.map((song, idx) => {
                const sid = getSongId(song);
                const active = getSongId(currentSong) === sid;
                const liked = isLiked(sid);
                const ownerLabel =
                  song.addedBy === "both"
                    ? "Both"
                    : song.addedBy === "creator"
                    ? creatorFirst
                    : partnerFirst;

                return (
                  <div
                    key={sid}
                    role="button"
                    tabIndex={0}
                    onClick={() => handlePlayTrack(song)}
                    onKeyDown={(e) => e.key === "Enter" && handlePlayTrack(song)}
                    className={`group flex items-center gap-3 px-2.5 py-2 rounded-lg transition cursor-pointer ${
                      active ? "bg-white/[0.12]" : "hover:bg-white/[0.07]"
                    }`}
                  >
                    <div className="w-6 text-center shrink-0 flex items-center justify-center">
                      {active ? (
                        <Equalizer playing={isPlaying} className="h-3.5" />
                      ) : (
                        <span className="text-xs text-zinc-500 tabular-nums group-hover:hidden">
                          {idx + 1}
                        </span>
                      )}
                      {!active && (
                        <Play
                          size={14}
                          fill="currentColor"
                          className="hidden group-hover:inline-flex text-white"
                        />
                      )}
                    </div>

                    <div className="w-11 h-11 rounded overflow-hidden shrink-0 bg-[#242424]">
                      <SmartImage
                        src={getImageUrl(song.image, 1)}
                        alt={getSongTitle(song)}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-[15px] font-semibold truncate ${
                          active ? "text-violet-300" : "text-white"
                        }`}
                      >
                        {getSongTitle(song)}
                      </p>
                      <p className="text-xs text-[#b3b3b3] truncate mt-0.5">
                        {getArtistNames(song)}
                      </p>
                    </div>

                    <span
                      className={`hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                        song.addedBy === "both"
                          ? "bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-400/25"
                          : song.addedBy === "creator"
                          ? "bg-violet-500/15 text-violet-200"
                          : "bg-indigo-500/15 text-indigo-200"
                      }`}
                    >
                      {ownerLabel}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleLike(song);
                      }}
                      aria-label={liked ? "Unlike" : "Like"}
                      className={`p-2 rounded-full transition cursor-pointer ${
                        liked
                          ? "text-violet-400"
                          : "text-[#b3b3b3] opacity-70 hover:opacity-100 hover:text-white"
                      }`}
                    >
                      <Heart size={15} fill={liked ? "currentColor" : "none"} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Leave this Blend?"
        description="This removes the shared Blend for both of you."
        confirmText="Leave Blend"
        cancelText="Cancel"
        onCancel={() => setConfirmDelete(null)}
        onConfirm={handleDeleteBlend}
      />
    </div>
  );
}
