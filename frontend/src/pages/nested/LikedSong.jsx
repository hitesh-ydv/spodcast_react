import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Play, Pause, Shuffle, Search, Heart } from "lucide-react";
import TrackRow from "@/components/TrackRow";
import LikedCover from "@/components/LikedCover";
import StudioLoader from "@/components/StudioLoader";
import DetailBackdrop from "@/components/DetailBackdrop";
import { buildThemeFromRgb } from "@/utils/extractColor";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { getSongId } from "@/utils/media";
import { notify } from "@/utils/toast";

const LIKED_THEME = buildThemeFromRgb({ r: 109, g: 40, b: 217 });

export default function LikedSong() {
  const { likedSongs, loadingLikes, toggleLike } = useLibrary();
  const {
    playSong,
    currentSong,
    isPlaying,
    togglePlayPause,
    setPlaylistSongs,
    addToQueue,
  } = useAudio();
  const navigate = useNavigate();
  const [filter, setFilter] = useState("");

  const filteredSongs = useMemo(() => {
    if (!filter.trim()) return likedSongs;
    const q = filter.trim().toLowerCase();
    return likedSongs.filter(
      (s) =>
        (s.name || "").toLowerCase().includes(q) ||
        (String(s.artists || "")).toLowerCase().includes(q)
    );
  }, [likedSongs, filter]);

  if (loadingLikes) return <StudioLoader label="Loading liked songs" />;

  const isCurrentInLiked = likedSongs.some(
    (s) => getSongId(s) === getSongId(currentSong)
  );
  const isLikedPlaying = isCurrentInLiked && isPlaying;

  const handlePlayAll = () => {
    if (likedSongs.length === 0) return;
    setPlaylistSongs(likedSongs);
    if (isCurrentInLiked) {
      togglePlayPause();
    } else {
      playSong(getSongId(likedSongs[0]), likedSongs, true);
    }
  };

  const handleShuffle = () => {
    if (likedSongs.length === 0) return;
    const shuffled = [...likedSongs].sort(() => Math.random() - 0.5);
    setPlaylistSongs(shuffled);
    playSong(getSongId(shuffled[0]), shuffled, true);
  };

  return (
    <DetailBackdrop theme={LIKED_THEME}>
      {/* Hero */}
      <div className="flex flex-col items-center text-center sm:flex-row sm:items-end sm:text-left gap-5 sm:gap-6 px-4 sm:px-6 md:px-8 2xl:px-10 pt-6 sm:pt-8 md:pt-10 pb-6">
        <LikedCover
          className="w-40 h-40 sm:w-44 sm:h-44 md:w-52 md:h-52 xl:w-60 xl:h-60 2xl:w-64 2xl:h-64 rounded-2xl shadow-[0_18px_50px_rgba(0,0,0,0.6)] border border-white/10 shrink-0"
          iconSize={76}
        />

        <div className="space-y-2 min-w-0">
          <span className="inline-block text-xs font-bold uppercase tracking-[0.14em] text-violet-200">
            Playlist
          </span>
          <h1 className="text-3xl sm:text-4xl md:text-5xl xl:text-6xl 2xl:text-7xl font-black tracking-tight text-white leading-tight">
            Liked Songs
          </h1>
          <p className="text-sm font-medium text-zinc-300 tabular-nums">
            {likedSongs.length} {likedSongs.length === 1 ? "song" : "songs"}
          </p>
        </div>
      </div>

      <div className="relative" style={{ background: LIKED_THEME.contentScrim }}>
      {likedSongs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 px-6 text-center">
          <div className="w-16 h-16 rounded-2xl bg-violet-500/15 border border-violet-500/20 flex items-center justify-center text-violet-400 mb-4">
            <Heart size={28} />
          </div>
          <h2 className="text-xl font-bold text-white">No liked songs yet</h2>
          <p className="text-sm text-zinc-400 mt-1 mb-6 max-w-sm">
            Tap the heart icon on any track to build your personal favorites collection.
          </p>
          <button
            type="button"
            onClick={() => navigate("/search")}
            className="px-5 py-2.5 rounded-full studio-gradient-btn text-white text-sm font-semibold cursor-pointer"
          >
            Find songs
          </button>
        </div>
      ) : (
        <>
          {/* Action + Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 px-4 sm:px-6 md:px-8 2xl:px-10 pt-4 pb-5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handlePlayAll}
                aria-label={isLikedPlaying ? "Pause liked songs" : "Play liked songs"}
                className="w-13 h-13 rounded-full studio-gradient-btn text-white flex items-center justify-center hover:scale-105 active:scale-95 transition cursor-pointer"
              >
                {isLikedPlaying ? (
                  <Pause size={22} fill="currentColor" />
                ) : (
                  <Play size={22} fill="currentColor" className="translate-x-[1px]" />
                )}
              </button>

              <button
                type="button"
                onClick={handleShuffle}
                aria-label="Shuffle liked songs"
                className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center transition cursor-pointer"
              >
                <Shuffle size={18} />
              </button>
            </div>

            <div className="flex items-center gap-2 h-9 px-3 rounded-full bg-white/[0.06] border border-white/[0.06] focus-within:border-violet-500/50 w-full sm:w-64">
              <Search size={14} className="text-zinc-400 shrink-0" />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search in Liked Songs"
                className="w-full bg-transparent text-xs text-white placeholder:text-zinc-500 outline-none"
              />
            </div>
          </div>

          <div className="px-2 sm:px-4 md:px-6 2xl:px-8 space-y-1">
            {filteredSongs.map((song, idx) => {
              const sid = getSongId(song);
              const isCurrent = getSongId(currentSong) === sid;
              return (
                <TrackRow
                  key={sid}
                  song={song}
                  index={idx}
                  isCurrent={isCurrent}
                  isPlaying={isPlaying}
                  isLiked
                  onPlay={() => {
                    setPlaylistSongs(filteredSongs);
                    if (isCurrent) togglePlayPause();
                    else playSong(sid, filteredSongs, true);
                  }}
                  onToggleLike={toggleLike}
                  onAddToQueue={(s) => {
                    const added = addToQueue(s);
                    if (added) notify.success("Added to queue", { id: "queue" });
                    else notify.info("Already in queue", { id: "queue" });
                  }}
                />
              );
            })}
          </div>
        </>
      )}
      </div>
    </DetailBackdrop>
  );
}
