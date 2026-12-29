import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Play,
  Pause,
  Shuffle,
  Search,
  Pencil,
  Trash2,
  Share2,
  Clock,
  Music2,
  ArrowUp,
  ArrowDown,
  X,
} from "lucide-react";
import PlaylistMosaicCover from "@/components/PlaylistMosaicCover";
import TrackRow from "@/components/TrackRow";
import StudioLoader from "@/components/StudioLoader";
import DetailBackdrop from "@/components/DetailBackdrop";
import ConfirmModal from "@/components/ConfirmModal";
import Tooltip from "@/components/Tooltip";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { useUserPlaylists } from "@/context/UserPlaylistsContext";
import { extractDominantColor, DEFAULT_THEME } from "@/utils/extractColor";
import { formatDuration, getArtistNames, getSongId } from "@/utils/media";
import { copyToClipboard } from "@/utils/clipboard";
import { notify } from "@/utils/toast";

export default function UserPlaylist() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    playlists,
    fetchPlaylistDetail,
    removeSongFromPlaylist,
    reorderPlaylistSongs,
    deletePlaylist,
    openEditPlaylistModal,
  } = useUserPlaylists();
  const {
    playSong,
    currentSong,
    isPlaying,
    togglePlayPause,
    setPlaylistSongs,
    setActiveCollectionKey,
    addToQueue,
  } = useAudio();
  const { isLiked, toggleLike } = useLibrary();

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [theme, setTheme] = useState(DEFAULT_THEME);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchPlaylistDetail(id);
      setDetail(data);
    } catch (err) {
      setError(err?.message || "Playlist unavailable");
      setDetail(null);
    } finally {
      setLoading(false);
    }
  }, [fetchPlaylistDetail, id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  // Keep title/description/cover live when edited via modal or when a song is added from RightSidebar/TrackRow
  const summary = useMemo(
    () => playlists.find((p) => p.id === id) || null,
    [playlists, id]
  );

  useEffect(() => {
    if (!summary || !detail) return;
    if (
      summary.name !== detail.name ||
      summary.description !== detail.description
    ) {
      setDetail((prev) =>
        prev
          ? { ...prev, name: summary.name, description: summary.description }
          : prev
      );
    } else if (
      summary.songCount !== detail.songs.length &&
      summary.updatedAt > (detail.updatedAt || 0)
    ) {
      fetchPlaylistDetail(id)
        .then((fresh) => fresh && setDetail(fresh))
        .catch(() => {});
    }
  }, [summary, detail, fetchPlaylistDetail, id]);

  const coverImage = detail?.coverImages?.[0] || "";
  useEffect(() => {
    if (!coverImage) {
      setTheme(DEFAULT_THEME);
      return;
    }
    let active = true;
    extractDominantColor(coverImage).then((res) => {
      if (active) setTheme(res);
    });
    return () => {
      active = false;
    };
  }, [coverImage]);

  const songs = detail?.songs || [];
  const filteredSongs = useMemo(() => {
    if (!filter.trim()) return songs;
    const q = filter.trim().toLowerCase();
    return songs.filter(
      (s) =>
        (s.name || "").toLowerCase().includes(q) ||
        getArtistNames(s).toLowerCase().includes(q)
    );
  }, [songs, filter]);

  const totalSeconds = useMemo(
    () => songs.reduce((sum, s) => sum + (Number(s.duration) || 0), 0),
    [songs]
  );

  if (loading) return <StudioLoader label="Loading playlist" />;

  if (error || !detail) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <h2 className="text-xl font-bold text-white">Playlist unavailable</h2>
        <p className="text-sm text-zinc-400 mt-1 mb-5">
          {error || "This playlist may have been deleted."}
        </p>
        <button
          type="button"
          onClick={() => navigate("/library")}
          className="px-5 py-2 rounded-full bg-white/10 hover:bg-white/15 text-sm font-semibold text-white cursor-pointer"
        >
          Back to Library
        </button>
      </div>
    );
  }

  const collectionKey = `my-playlist:${detail.id}`;
  const isCurrentInList = songs.some(
    (s) => getSongId(s) === getSongId(currentSong)
  );
  const isListPlaying = isCurrentInList && isPlaying;

  const handlePlayAll = () => {
    if (songs.length === 0) return;
    setPlaylistSongs(songs);
    setActiveCollectionKey(collectionKey);
    if (isCurrentInList) togglePlayPause();
    else playSong(getSongId(songs[0]), songs, true);
  };

  const handleShufflePlay = () => {
    if (songs.length === 0) return;
    const shuffled = [...songs].sort(() => Math.random() - 0.5);
    setPlaylistSongs(shuffled);
    setActiveCollectionKey(collectionKey);
    playSong(getSongId(shuffled[0]), shuffled, true);
  };

  const handleRemoveSong = async (songId) => {
    const previousSongs = songs;
    setDetail((prev) =>
      prev
        ? {
            ...prev,
            songs: prev.songs.filter((s) => getSongId(s) !== songId),
            songCount: Math.max(0, prev.songs.length - 1),
          }
        : prev
    );
    const ok = await removeSongFromPlaylist(detail.id, songId);
    if (!ok) {
      setDetail((prev) =>
        prev ? { ...prev, songs: previousSongs, songCount: previousSongs.length } : prev
      );
    }
  };

  const handleMoveSong = async (idx, delta) => {
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= songs.length) return;
    const previous = songs;
    const next = [...songs];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);

    const nextCovers = next
      .map((s) => s.image)
      .filter(Boolean)
      .slice(0, 4);
    setDetail((prev) =>
      prev ? { ...prev, songs: next, coverImages: nextCovers } : prev
    );

    const ok = await reorderPlaylistSongs(
      detail.id,
      next.map((s) => getSongId(s))
    );
    if (!ok) {
      setDetail((prev) => (prev ? { ...prev, songs: previous } : prev));
    }
  };

  const handleConfirmDelete = async () => {
    setConfirmDelete(false);
    const ok = await deletePlaylist(detail.id);
    if (ok) navigate("/library", { replace: true });
  };

  const handleCopyLink = async () => {
    const ok = await copyToClipboard(window.location.href);
    if (ok) notify.success("Playlist link copied", { id: "share" });
    else notify.error("Couldn't copy link", { id: "share" });
  };

  return (
    <DetailBackdrop theme={theme}>
      {/* Hero */}
      <div className="flex flex-col items-center text-center sm:flex-row sm:items-end sm:text-left gap-5 sm:gap-6 px-4 sm:px-6 md:px-8 2xl:px-10 pt-6 sm:pt-8 md:pt-10 pb-6">
        <PlaylistMosaicCover
          images={detail.coverImages}
          title={detail.name}
          className="w-40 h-40 sm:w-44 sm:h-44 md:w-52 md:h-52 xl:w-60 xl:h-60 2xl:w-64 2xl:h-64 rounded-2xl shadow-[0_18px_50px_rgba(0,0,0,0.65)] border border-white/10"
          iconSize={64}
        />

        <div className="min-w-0 space-y-2">
          <span className="inline-block text-xs font-bold uppercase tracking-[0.14em] text-violet-200">
            Custom Playlist
          </span>
          <h1 className="text-2xl sm:text-4xl md:text-5xl xl:text-6xl 2xl:text-7xl font-black tracking-tight text-white line-clamp-2 leading-tight">
            {detail.name}
          </h1>
          {detail.description && (
            <p className="text-sm text-zinc-300/85 line-clamp-2 max-w-2xl">
              {detail.description}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs font-semibold text-zinc-300 pt-1 tabular-nums">
            <span>
              {songs.length} {songs.length === 1 ? "song" : "songs"}
            </span>
            {totalSeconds > 0 && (
              <>
                <span className="text-zinc-500">•</span>
                <span>{formatDuration(totalSeconds)}</span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="relative" style={{ background: theme.contentScrim }}>
        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-4 sm:px-6 md:px-8 2xl:px-10 pt-5 pb-5">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              disabled={songs.length === 0}
              onClick={handlePlayAll}
              aria-label={isListPlaying ? "Pause playlist" : "Play playlist"}
              className="w-12 h-12 sm:w-13 sm:h-13 rounded-full studio-gradient-btn text-white flex items-center justify-center hover:scale-105 active:scale-95 disabled:opacity-40 disabled:hover:scale-100 transition cursor-pointer"
            >
              {isListPlaying ? (
                <Pause size={22} fill="currentColor" />
              ) : (
                <Play size={22} fill="currentColor" className="translate-x-[1px]" />
              )}
            </button>

            <Tooltip content="Shuffle play">
              <button
                type="button"
                disabled={songs.length === 0}
                onClick={handleShufflePlay}
                aria-label="Shuffle play"
                className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 disabled:opacity-40 flex items-center justify-center transition cursor-pointer"
              >
                <Shuffle size={18} />
              </button>
            </Tooltip>

            <Tooltip content="Edit playlist">
              <button
                type="button"
                onClick={() => openEditPlaylistModal(detail)}
                aria-label="Edit playlist"
                className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center transition cursor-pointer"
              >
                <Pencil size={16} />
              </button>
            </Tooltip>

            <Tooltip content="Copy link">
              <button
                type="button"
                onClick={handleCopyLink}
                aria-label="Copy link"
                className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center transition cursor-pointer"
              >
                <Share2 size={16} />
              </button>
            </Tooltip>

            <Tooltip content="Delete playlist">
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete playlist"
                className="w-10 h-10 rounded-full bg-red-500/10 hover:bg-red-500/20 text-red-300 flex items-center justify-center transition cursor-pointer"
              >
                <Trash2 size={16} />
              </button>
            </Tooltip>
          </div>

          {songs.length > 0 && (
            <div className="flex items-center gap-2 h-9 px-3 rounded-full bg-white/[0.06] border border-white/[0.06] focus-within:border-violet-500/50 w-full sm:w-64">
              <Search size={14} className="text-zinc-400 shrink-0" />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search in playlist"
                className="w-full bg-transparent text-xs text-white placeholder:text-zinc-500 outline-none"
              />
              {filter && (
                <button
                  type="button"
                  onClick={() => setFilter("")}
                  aria-label="Clear filter"
                  className="text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Content */}
        {songs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
            <div className="w-16 h-16 rounded-2xl bg-violet-500/15 border border-violet-500/20 flex items-center justify-center text-violet-400 mb-4">
              <Music2 size={28} />
            </div>
            <h2 className="text-xl font-bold text-white">This playlist is empty</h2>
            <p className="text-sm text-zinc-400 mt-1 mb-6 max-w-sm">
              Tap the "+" playlist icon on any song across Search, Home, or Albums to add tracks here.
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
          <div className="px-2 sm:px-4 md:px-6 2xl:px-8 space-y-1 pb-12">
            <div className="flex items-center gap-2.5 sm:gap-3.5 px-2 sm:px-3 py-2 mb-1 border-b border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-[#b3b3b3]">
              <span className="w-6 text-center">#</span>
              <span className="flex-1">Title</span>
              <span className="hidden lg:block w-44 xl:w-56 2xl:w-64">Album</span>
              <span className="hidden sm:flex w-10 justify-end">
                <Clock size={14} />
              </span>
            </div>

            {filteredSongs.map((song, idx) => {
              const sid = getSongId(song);
              const isCurrent = getSongId(currentSong) === sid;
              const isFiltering = Boolean(filter.trim());

              return (
                <div key={sid} className="flex items-center gap-1 group/item">
                  <div className="flex-1 min-w-0">
                    <TrackRow
                      song={song}
                      index={idx}
                      showAlbum
                      isCurrent={isCurrent}
                      isPlaying={isPlaying}
                      isLiked={isLiked(sid)}
                      onPlay={() => {
                        setPlaylistSongs(filteredSongs);
                        setActiveCollectionKey(collectionKey);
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
                  </div>

                  {/* Reorder & Remove Controls */}
                  <div className="flex items-center gap-0.5 shrink-0 pr-1">
                    {!isFiltering && songs.length > 1 && (
                      <div className="hidden sm:flex flex-col">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveSong(idx, -1)}
                          aria-label="Move up"
                          className="p-0.5 text-zinc-500 hover:text-white disabled:opacity-20 cursor-pointer"
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === songs.length - 1}
                          onClick={() => handleMoveSong(idx, 1)}
                          aria-label="Move down"
                          className="p-0.5 text-zinc-500 hover:text-white disabled:opacity-20 cursor-pointer"
                        >
                          <ArrowDown size={12} />
                        </button>
                      </div>
                    )}
                    <Tooltip content="Remove from playlist">
                      <button
                        type="button"
                        onClick={() => handleRemoveSong(sid)}
                        aria-label={`Remove ${song.name}`}
                        className="p-2 rounded-full text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition cursor-pointer"
                      >
                        <Trash2 size={15} />
                      </button>
                    </Tooltip>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        open={confirmDelete}
        title={`Delete "${detail.name}"?`}
        description="This permanently removes this custom playlist and its track order."
        confirmText="Delete playlist"
        cancelText="Cancel"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={handleConfirmDelete}
      />
    </DetailBackdrop>
  );
}
