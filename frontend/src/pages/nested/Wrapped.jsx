import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Heart,
  ListMusic,
  Pause,
  Play,
  Share2,
  Sparkles,
  Users,
  X,
  Disc3,
  Clock3,
  Headphones,
  Search as SearchIcon,
} from "lucide-react";
import { useActivity } from "@/context/ActivityContext";
import { useRecent } from "@/context/RecentContext";
import { useLibrary } from "@/context/LibraryContext";
import { useUserPlaylists } from "@/context/UserPlaylistsContext";
import { useSettings } from "@/context/SettingsContext";
import { useAudio } from "@/context/AudioContext";
import { useCurrentUser } from "@/hooks/service";
import {
  computeWrappedStats,
  formatHourLabel,
  renderWrappedPosterBlob,
} from "@/utils/wrappedStats";
import { notify } from "@/utils/toast";

const SLIDE_DURATION_MS = 6500;

const SLIDE_GRADIENTS = [
  "radial-gradient(circle at 20% 15%, rgba(168,85,247,0.65), transparent 55%), radial-gradient(circle at 85% 85%, rgba(236,72,153,0.45), transparent 55%), linear-gradient(160deg, #16092e 0%, #09090b 100%)",
  "radial-gradient(circle at 75% 20%, rgba(56,189,248,0.45), transparent 50%), radial-gradient(circle at 20% 80%, rgba(139,92,246,0.5), transparent 55%), linear-gradient(160deg, #0b162d 0%, #09090b 100%)",
  "radial-gradient(circle at 50% 25%, rgba(236,72,153,0.55), transparent 55%), radial-gradient(circle at 20% 85%, rgba(245,158,11,0.3), transparent 50%), linear-gradient(160deg, #270b21 0%, #09090b 100%)",
  "radial-gradient(circle at 20% 30%, rgba(16,185,129,0.4), transparent 50%), radial-gradient(circle at 80% 80%, rgba(99,102,241,0.55), transparent 55%), linear-gradient(160deg, #081e1c 0%, #09090b 100%)",
  "radial-gradient(circle at 80% 18%, rgba(249,115,22,0.48), transparent 52%), radial-gradient(circle at 18% 82%, rgba(192,38,211,0.42), transparent 55%), linear-gradient(160deg, #24110b 0%, #09090b 100%)",
  "radial-gradient(circle at 50% 20%, rgba(99,102,241,0.55), transparent 55%), radial-gradient(circle at 85% 90%, rgba(20,184,166,0.35), transparent 50%), linear-gradient(160deg, #0e1230 0%, #09090b 100%)",
  "radial-gradient(circle at 15% 15%, rgba(168,85,247,0.6), transparent 55%), radial-gradient(circle at 85% 80%, rgba(236,72,153,0.48), transparent 55%), linear-gradient(160deg, #1b0a33 0%, #09090b 100%)",
];

export default function Wrapped() {
  const navigate = useNavigate();
  const { data: user } = useCurrentUser();
  const { activity } = useActivity();
  const { recentPlayed } = useRecent();
  const { likedSongs, library } = useLibrary();
  const { playlists: customPlaylists } = useUserPlaylists();
  const { recentSearches } = useSettings();
  const {
    playSong,
    slowedReverbEnabled,
    crossfadeSec,
    eqEnabled,
    eqPreset,
    visualizerEnabled,
  } = useAudio();

  const stats = useMemo(
    () =>
      computeWrappedStats({
        activity,
        recentPlayed,
        likedSongs,
        library,
        customPlaylists,
        recentSearches,
        audioPrefs: {
          slowedReverbEnabled,
          crossfadeSec,
          eqEnabled,
          eqPreset,
          visualizerEnabled,
        },
      }),
    [
      activity,
      recentPlayed,
      likedSongs,
      library,
      customPlaylists,
      recentSearches,
      slowedReverbEnabled,
      crossfadeSec,
      eqEnabled,
      eqPreset,
      visualizerEnabled,
    ]
  );

  const totalSlides = 7;
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const [exporting, setExporting] = useState(false);

  const goNext = () => {
    setDirection(1);
    setIndex((prev) => (prev < totalSlides - 1 ? prev + 1 : prev));
  };

  const goPrev = () => {
    setDirection(-1);
    setIndex((prev) => (prev > 0 ? prev - 1 : 0));
  };

  const jumpTo = (target) => {
    setDirection(target >= index ? 1 : -1);
    setIndex(target);
  };

  // Auto-advance slides until the final Summary card
  useEffect(() => {
    if (!stats.hasEnoughData || !isAutoPlaying || index >= totalSlides - 1) {
      return;
    }
    const timer = setTimeout(() => {
      setDirection(1);
      setIndex((prev) => Math.min(totalSlides - 1, prev + 1));
    }, SLIDE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [stats.hasEnoughData, isAutoPlaying, index]);

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "ArrowRight") goNext();
      else if (e.key === "ArrowLeft") goPrev();
      else if (e.key === " ") {
        e.preventDefault();
        setIsAutoPlaying((p) => !p);
      } else if (e.key === "Escape") {
        navigate(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  const handleDownloadPoster = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const blob = await renderWrappedPosterBlob(stats, user);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `spodcast-wrapped-${stats.year}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify.success("Wrapped poster downloaded!", { id: "wrapped-dl" });
    } catch {
      notify.error("Couldn't generate poster image", { id: "wrapped-dl" });
    } finally {
      setExporting(false);
    }
  };

  const handleSharePoster = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const blob = await renderWrappedPosterBlob(stats, user);
      const file = new File([blob], `spodcast-wrapped-${stats.year}.png`, {
        type: "image/png",
      });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `My Spodcast Wrapped ${stats.year}`,
          text: `#1 Song: ${stats.topSong?.title || "Music"} · ${stats.totalTrackedPlays} plays on Spodcast!`,
          files: [file],
        });
        return;
      }
      // Fallback: download PNG
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `spodcast-wrapped-${stats.year}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify.success("Poster saved! Ready to share.", { id: "wrapped-share" });
    } catch (err) {
      if (err?.name !== "AbortError") {
        notify.error("Couldn't share Wrapped right now", { id: "wrapped-share" });
      }
    } finally {
      setExporting(false);
    }
  };

  if (!stats.hasEnoughData) {
    return (
      <div
        className="min-h-full flex items-center justify-center p-6"
        style={{ background: SLIDE_GRADIENTS[0] }}
      >
        <div className="max-w-md w-full rounded-3xl bg-white/[0.06] backdrop-blur-xl border border-white/10 p-8 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl studio-gradient-btn mx-auto flex items-center justify-center shadow-xl">
            <Sparkles size={28} className="text-white" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-black text-white">
              Your {stats.year} Wrapped is warming up
            </h1>
            <p className="text-sm text-zinc-300 leading-relaxed">
              Play and like a few songs first so Spodcast can build your personalized top tracks, artists, and peak listening vibe.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => navigate("/")}
              className="px-5 py-2.5 rounded-full studio-gradient-btn text-sm font-bold text-white cursor-pointer btn-press"
            >
              Explore Home
            </button>
            <button
              type="button"
              onClick={() => navigate("/search")}
              className="px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/15 text-sm font-semibold text-white cursor-pointer"
            >
              Search Songs
            </button>
          </div>
        </div>
      </div>
    );
  }

  const maxHourVal = Math.max(1, ...stats.hourlyBuckets);

  return (
    <div
      className="min-h-full flex flex-col items-center justify-center px-3 sm:px-6 py-4 sm:py-6 transition-all duration-700"
      style={{ background: SLIDE_GRADIENTS[index] }}
    >
      {/* Desktop arrow wrappers */}
      <div className="relative w-full max-w-[460px] flex flex-col gap-3">
        {/* Progress & Controls Bar */}
        <div className="flex items-center gap-1.5 px-1">
          {Array.from({ length: totalSlides }).map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => jumpTo(i)}
              aria-label={`Go to slide ${i + 1}`}
              className="flex-1 h-1.5 rounded-full bg-white/20 overflow-hidden cursor-pointer"
            >
              <motion.div
                className="h-full bg-white rounded-full"
                initial={{
                  width:
                    i < index
                      ? "100%"
                      : i === index && (!isAutoPlaying || index === totalSlides - 1)
                      ? "100%"
                      : "0%",
                }}
                animate={{
                  width: i <= index ? "100%" : "0%",
                }}
                transition={{
                  duration:
                    i === index && isAutoPlaying && index < totalSlides - 1
                      ? SLIDE_DURATION_MS / 1000
                      : 0.25,
                  ease: "linear",
                }}
                key={i === index ? `${index}-${isAutoPlaying}` : `static-${i}`}
              />
            </button>
          ))}
        </div>

        {/* Header Row */}
        <div className="flex items-center justify-between px-1 text-white">
          <div className="flex items-center gap-2">
            <Sparkles size={15} className="text-violet-300" />
            <span className="text-xs font-bold uppercase tracking-[0.18em] text-white/80">
              Wrapped {stats.year}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {index < totalSlides - 1 && (
              <button
                type="button"
                onClick={() => setIsAutoPlaying((p) => !p)}
                aria-label={isAutoPlaying ? "Pause story" : "Auto-play story"}
                className="w-8 h-8 rounded-full bg-black/30 hover:bg-black/50 border border-white/10 flex items-center justify-center cursor-pointer transition"
              >
                {isAutoPlaying ? <Pause size={14} /> : <Play size={14} className="translate-x-[1px]" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate(-1)}
              aria-label="Close Wrapped"
              className="w-8 h-8 rounded-full bg-black/30 hover:bg-black/50 border border-white/10 flex items-center justify-center cursor-pointer transition"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Story Card Stage */}
        <div className="relative rounded-3xl overflow-hidden border border-white/15 bg-black/25 backdrop-blur-xl shadow-[0_28px_80px_rgba(0,0,0,0.55)] min-h-[520px] sm:min-h-[580px] flex flex-col">
          {/* Previous / Next Desktop Floating Chevrons */}
          {index > 0 && (
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous slide"
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/45 hover:bg-black/70 border border-white/15 items-center justify-center text-white cursor-pointer transition"
            >
              <ChevronLeft size={18} />
            </button>
          )}
          {index < totalSlides - 1 && (
            <button
              type="button"
              onClick={goNext}
              aria-label="Next slide"
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/45 hover:bg-black/70 border border-white/15 items-center justify-center text-white cursor-pointer transition"
            >
              <ChevronRight size={18} />
            </button>
          )}

          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={index}
              custom={direction}
              initial={{ opacity: 0, x: direction * 38, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: direction * -38, scale: 0.98 }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
              className="flex-1 flex flex-col justify-between p-6 sm:p-7"
            >
              {/* SLIDE 0: COVER */}
              {index === 0 && (
                <div className="flex-1 flex flex-col items-center justify-center text-center gap-6 py-4">
                  <div className="relative">
                    <div className="absolute -inset-4 rounded-full bg-violet-500/40 blur-2xl" />
                    {user?.avatar ? (
                      <img
                        src={user.avatar}
                        alt={user.name || "User"}
                        className="relative w-24 h-24 rounded-full object-cover border-2 border-white/30 shadow-2xl"
                      />
                    ) : (
                      <div className="relative w-24 h-24 rounded-full studio-gradient-btn flex items-center justify-center text-4xl font-black text-white shadow-2xl border-2 border-white/25">
                        {user?.name?.charAt(0)?.toUpperCase() || "S"}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold uppercase tracking-wider text-violet-200">
                      <Sparkles size={12} />
                      {stats.vibe.badge}
                    </span>
                    <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white leading-tight">
                      {user?.name ? `${user.name.split(" ")[0]}'s` : "Your"}{" "}
                      <span className="text-transparent bg-clip-text bg-gradient-to-r from-violet-300 via-fuchsia-300 to-pink-300">
                        {stats.year}
                      </span>{" "}
                      Wrapped
                    </h1>
                    <p className="text-sm text-zinc-200/80 max-w-xs mx-auto leading-relaxed">
                      Built directly from your synced plays, liked songs, artists, and listening clock.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={goNext}
                    className="px-7 py-3 rounded-full bg-white text-black font-bold text-sm hover:scale-105 active:scale-95 transition cursor-pointer shadow-xl"
                  >
                    See Your Recap →
                  </button>
                </div>
              )}

              {/* SLIDE 1: LISTENING SNAPSHOT */}
              {index === 1 && (
                <div className="flex-1 flex flex-col justify-center gap-6">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-300">
                      The Big Picture
                    </p>
                    <h2 className="text-3xl font-black text-white mt-1.5 leading-tight">
                      You kept the music moving.
                    </h2>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-4 rounded-2xl bg-white/[0.08] border border-white/10">
                      <Headphones size={18} className="text-sky-300 mb-2" />
                      <p className="text-3xl font-black text-white tabular-nums">
                        {stats.totalTrackedPlays}
                      </p>
                      <p className="text-xs font-medium text-zinc-300 mt-0.5">
                        Tracked plays
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-white/[0.08] border border-white/10">
                      <Clock3 size={18} className="text-violet-300 mb-2" />
                      <p className="text-3xl font-black text-white tabular-nums">
                        ~{stats.estimatedMinutes}
                      </p>
                      <p className="text-xs font-medium text-zinc-300 mt-0.5">
                        Est. minutes
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-white/[0.08] border border-white/10">
                      <Heart size={18} className="text-pink-300 mb-2" />
                      <p className="text-3xl font-black text-white tabular-nums">
                        {stats.librarySummary.likedCount}
                      </p>
                      <p className="text-xs font-medium text-zinc-300 mt-0.5">
                        Liked songs
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-white/[0.08] border border-white/10">
                      <ListMusic size={18} className="text-emerald-300 mb-2" />
                      <p className="text-3xl font-black text-white tabular-nums">
                        {stats.librarySummary.totalPlaylists}
                      </p>
                      <p className="text-xs font-medium text-zinc-300 mt-0.5">
                        Playlists
                      </p>
                    </div>
                  </div>

                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Estimated minutes are approximated from your tracked song plays (~3.5 min/song) stored in Spodcast.
                  </p>
                </div>
              )}

              {/* SLIDE 2: #1 SONG */}
              {index === 2 && (
                <div className="flex-1 flex flex-col items-center justify-center text-center gap-5">
                  <span className="text-xs font-bold uppercase tracking-[0.2em] text-pink-300">
                    Your #1 Obsession
                  </span>

                  {stats.topSong?.image ? (
                    <div className="relative">
                      <div className="absolute -inset-4 rounded-3xl bg-pink-500/35 blur-2xl" />
                      <img
                        src={stats.topSong.image}
                        alt={stats.topSong.title}
                        className="relative w-48 h-48 sm:w-56 sm:h-56 rounded-2xl object-cover shadow-2xl border border-white/15"
                      />
                    </div>
                  ) : (
                    <div className="w-48 h-48 rounded-2xl studio-gradient-btn flex items-center justify-center">
                      <Disc3 size={64} className="text-white/90" />
                    </div>
                  )}

                  <div className="space-y-1 max-w-xs">
                    <h2 className="text-2xl sm:text-3xl font-black text-white line-clamp-2 leading-tight">
                      {stats.topSong?.title}
                    </h2>
                    {stats.topSong?.artists && (
                      <p className="text-sm text-zinc-200/80 font-medium line-clamp-1">
                        {stats.topSong.artists}
                      </p>
                    )}
                    <p className="text-xs font-bold text-pink-200 pt-1">
                      {stats.topSong?.hasExactCount
                        ? `Played ${stats.topSong.playCount} time${stats.topSong.playCount === 1 ? "" : "s"}`
                        : "Featured in your library"}
                    </p>
                  </div>

                  {stats.topSong?.id && (
                    <button
                      type="button"
                      onClick={() => playSong(stats.topSong.id)}
                      className="px-6 py-2.5 rounded-full bg-white text-black font-bold text-sm flex items-center gap-2 hover:scale-105 active:scale-95 transition cursor-pointer shadow-lg"
                    >
                      <Play size={16} fill="currentColor" />
                      Play Again
                    </button>
                  )}
                </div>
              )}

              {/* SLIDE 3: TOP 5 SONGS */}
              {index === 3 && (
                <div className="flex-1 flex flex-col justify-center gap-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">
                      On Heavy Rotation
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-black text-white mt-1">
                      Your Top Songs
                    </h2>
                  </div>

                  <div className="space-y-2.5">
                    {stats.topSongs.map((song, idx) => (
                      <button
                        key={song.id}
                        type="button"
                        onClick={() => playSong(song.id)}
                        className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.08] text-left transition cursor-pointer group"
                      >
                        <span className="w-6 text-center text-base font-black text-emerald-300 tabular-nums shrink-0">
                          {idx + 1}
                        </span>
                        {song.image ? (
                          <img
                            src={song.image}
                            alt={song.title}
                            className="w-12 h-12 rounded-lg object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                            <Disc3 size={20} className="text-white/70" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-white truncate">
                            {song.title}
                          </p>
                          <p className="text-xs text-zinc-300 truncate mt-0.5">
                            {song.artists || `${song.playCount} plays`}
                          </p>
                        </div>
                        {song.hasExactCount && (
                          <span className="text-[11px] font-bold text-emerald-200 bg-emerald-500/20 px-2 py-0.5 rounded-full tabular-nums shrink-0">
                            {song.playCount}×
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* SLIDE 4: TOP ARTISTS */}
              {index === 4 && (
                <div className="flex-1 flex flex-col justify-center gap-5">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-300">
                      Your Soundtrack Crew
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-black text-white mt-1">
                      Top Artists
                    </h2>
                  </div>

                  {stats.topArtists.length > 0 ? (
                    <div className="space-y-2.5">
                      {stats.topArtists.map((artist, idx) => (
                        <div
                          key={artist.name}
                          onClick={() => artist.id && navigate(`/artist/${artist.id}`)}
                          className={`flex items-center gap-3 p-3 rounded-xl bg-white/[0.07] border border-white/[0.08] ${
                            artist.id ? "cursor-pointer hover:bg-white/[0.13] transition" : ""
                          }`}
                        >
                          <span className="w-6 text-center text-base font-black text-orange-300 tabular-nums shrink-0">
                            {idx + 1}
                          </span>
                          {artist.image ? (
                            <img
                              src={artist.image}
                              alt={artist.name}
                              className="w-11 h-11 rounded-full object-cover shrink-0 border border-white/15"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-orange-500 to-fuchsia-600 flex items-center justify-center font-black text-white shrink-0">
                              {artist.name.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <span className="text-sm sm:text-base font-bold text-white truncate flex-1">
                            {artist.name}
                          </span>
                          {idx === 0 && (
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-orange-400/20 text-orange-200 border border-orange-300/30">
                              #1 Fan
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-6 text-center space-y-2">
                      <Users size={28} className="text-orange-300 mx-auto" />
                      <p className="text-sm font-semibold text-white">
                        Follow artists & like more songs
                      </p>
                      <p className="text-xs text-zinc-300">
                        Your top artist rankings appear automatically from your activity and likes.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* SLIDE 5: PEAK LISTENING VIBE & SEARCHES */}
              {index === 5 && (
                <div className="flex-1 flex flex-col justify-center gap-5">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-indigo-300">
                      Your Listening Clock
                    </p>
                    <h2 className="text-3xl font-black text-white mt-1 leading-tight">
                      {stats.vibe.title}
                    </h2>
                    <p className="text-sm text-zinc-300 mt-1 leading-relaxed">
                      {stats.vibe.subtitle}
                    </p>
                  </div>

                  {/* 24-hour histogram */}
                  <div className="rounded-2xl bg-white/[0.07] border border-white/10 p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs text-zinc-300">
                      <span>Peak hour</span>
                      <span className="font-bold text-indigo-200">
                        {formatHourLabel(stats.peakHour)}
                      </span>
                    </div>
                    <div className="flex items-end gap-[3px] h-24">
                      {stats.hourlyBuckets.map((val, hour) => {
                        const pct = Math.max(8, Math.round((val / maxHourVal) * 100));
                        const isPeak = stats.peakHour === hour && val > 0;
                        return (
                          <div
                            key={hour}
                            title={`${formatHourLabel(hour)}: ${val}`}
                            className={`flex-1 rounded-t-sm transition-all ${
                              isPeak
                                ? "bg-gradient-to-t from-violet-500 to-pink-300"
                                : val > 0
                                ? "bg-indigo-300/60"
                                : "bg-white/10"
                            }`}
                            style={{ height: `${pct}%` }}
                          />
                        );
                      })}
                    </div>
                    <div className="flex justify-between text-[10px] text-zinc-400 font-medium">
                      <span>12 AM</span>
                      <span>6 AM</span>
                      <span>12 PM</span>
                      <span>6 PM</span>
                      <span>11 PM</span>
                    </div>
                  </div>

                  {/* Audio Signature */}
                  <div className="rounded-xl bg-white/[0.06] border border-white/10 p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] uppercase tracking-wider font-bold text-violet-300">
                        Sound Signature
                      </p>
                      <p className="text-sm font-bold text-white mt-0.5">
                        {stats.audioPersonality.label}
                      </p>
                      <p className="text-xs text-zinc-300">
                        {stats.audioPersonality.detail}
                      </p>
                    </div>
                  </div>

                  {stats.topSearches.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] uppercase tracking-wider font-bold text-zinc-400 flex items-center gap-1.5">
                        <SearchIcon size={12} /> Recent Curiosity
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {stats.topSearches.map((term) => (
                          <span
                            key={term}
                            className="px-3 py-1 rounded-full bg-white/10 border border-white/10 text-xs font-medium text-white"
                          >
                            {term}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* SLIDE 6: FINAL SUMMARY + EXPORT POSTER */}
              {index === 6 && (
                <div className="flex-1 flex flex-col justify-between gap-5">
                  <div className="text-center space-y-1">
                    <span className="text-xs font-bold uppercase tracking-[0.2em] text-violet-300">
                      Share Your Vibe
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-black text-white">
                      Your {stats.year} Summary
                    </h2>
                  </div>

                  {/* Mini visual poster preview */}
                  <div className="rounded-2xl bg-gradient-to-br from-[#2b1055] via-[#1b0f3a] to-[#0f172a] border border-white/15 p-5 space-y-4 shadow-2xl">
                    <div className="flex items-center gap-3.5">
                      {stats.topSong?.image ? (
                        <img
                          src={stats.topSong.image}
                          alt={stats.topSong.title}
                          className="w-16 h-16 rounded-xl object-cover shadow-lg border border-white/15 shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-xl studio-gradient-btn flex items-center justify-center shrink-0">
                          <Disc3 size={28} className="text-white" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-violet-300">
                          #1 Song
                        </p>
                        <p className="text-base font-black text-white truncate">
                          {stats.topSong?.title}
                        </p>
                        <p className="text-xs text-zinc-300 truncate">
                          {stats.topSong?.artists || stats.vibe.title}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl bg-white/[0.08] py-2.5 px-1">
                        <p className="text-lg font-black text-white tabular-nums">
                          {stats.totalTrackedPlays}
                        </p>
                        <p className="text-[10px] text-zinc-300 font-medium">Plays</p>
                      </div>
                      <div className="rounded-xl bg-white/[0.08] py-2.5 px-1">
                        <p className="text-lg font-black text-pink-300 tabular-nums">
                          ~{stats.estimatedMinutes}m
                        </p>
                        <p className="text-[10px] text-zinc-300 font-medium">Est. Time</p>
                      </div>
                      <div className="rounded-xl bg-white/[0.08] py-2.5 px-1">
                        <p className="text-lg font-black text-violet-300 tabular-nums">
                          {stats.librarySummary.likedCount}
                        </p>
                        <p className="text-[10px] text-zinc-300 font-medium">Liked</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-200 border-t border-white/10 pt-3">
                      <span>{stats.vibe.title}</span>
                      <span className="text-violet-300">spodcast.me</span>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={handleDownloadPoster}
                        className="py-3 rounded-full studio-gradient-btn text-xs sm:text-sm font-bold text-white flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 btn-press"
                      >
                        <Download size={15} />
                        {exporting ? "Creating..." : "Download PNG"}
                      </button>
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={handleSharePoster}
                        className="py-3 rounded-full bg-white/12 hover:bg-white/20 text-xs sm:text-sm font-bold text-white flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        <Share2 size={15} />
                        Share
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => jumpTo(0)}
                      className="w-full py-2 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
                    >
                      Replay Wrapped
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Bottom Prev / Next mobile-friendly navigation bar */}
        <div className="flex items-center justify-between gap-3 px-1">
          <button
            type="button"
            disabled={index === 0}
            onClick={goPrev}
            className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 disabled:opacity-35 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed transition"
          >
            <ChevronLeft size={14} />
            Back
          </button>
          <span className="text-[11px] font-semibold text-white/65 tabular-nums">
            {index + 1} / {totalSlides}
          </span>
          <button
            type="button"
            disabled={index === totalSlides - 1}
            onClick={goNext}
            className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 disabled:opacity-35 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed transition"
          >
            Next
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
