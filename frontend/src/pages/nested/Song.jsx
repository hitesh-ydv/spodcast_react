import { lazy, Suspense, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Play,
  Pause,
  Shuffle,
  Heart,
  Plus,
  Download,
  ListPlus,
  FolderPlus,
  Share2,
  MoreHorizontal,
  Copy,
  AlignLeft,
  Pin,
  PinOff,
  Disc3,
} from "lucide-react";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import TrackRow from "@/components/TrackRow";
import SmartImage from "@/components/SmartImage";
import Tooltip from "@/components/Tooltip";
import StudioLoader from "@/components/StudioLoader";
import DetailBackdrop from "@/components/DetailBackdrop";
import { useAudio } from "@/context/AudioContext";
import { useRecent } from "@/context/RecentContext";
import { useLibrary } from "@/context/LibraryContext";
import { useUserPlaylists } from "@/context/UserPlaylistsContext";
import { useQuickPicks } from "@/context/QuickPicksContext";
import { useSong } from "@/hooks/service";
import { extractDominantColor, DEFAULT_THEME } from "@/utils/extractColor";
import { formatDuration, getArtistList, getImageUrl, getSongId } from "@/utils/media";
import { copyToClipboard } from "@/utils/clipboard";
import { notify } from "@/utils/toast";

const DownloadModal = lazy(() => import("@/components/DownloadModal"));

export default function Song() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { songQuery, lyricsQuery, recommendationsQuery } = useSong(id);
  const { toggleLike, isLiked } = useLibrary();
  const { openAddToPlaylistModal } = useUserPlaylists();
  const { recordQuickPick, togglePinQuickPick, isPinned } = useQuickPicks();
  const { saveToRecent } = useRecent();
  const {
    playSong,
    currentSong,
    isPlaying,
    togglePlayPause,
    setPlaylistSongs,
    addToQueue,
  } = useAudio();

  const [theme, setTheme] = useState(DEFAULT_THEME);
  const [showMoreLyrics, setShowMoreLyrics] = useState(false);
  const [showDownload, setShowDownload] = useState(false);

  const track = songQuery.data?.[0];
  const lyrics = lyricsQuery.data || "";
  const recommendedSongs = recommendationsQuery.data || [];
  const imageUrl = getImageUrl(track?.image, 2);

  useEffect(() => {
    if (!track) return;
    setShowMoreLyrics(false);
    let active = true;
    extractDominantColor(imageUrl).then((res) => {
      if (active) setTheme(res);
    });
    return () => {
      active = false;
    };
  }, [track?.id, imageUrl]);

  if (songQuery.isLoading) return <StudioLoader label="Loading track" />;

  if (songQuery.error || !track) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <h2 className="text-xl font-bold text-white">Song unavailable</h2>
        <p className="text-sm text-[#b3b3b3] mt-1 mb-5">
          {songQuery.error?.message || "We couldn't find this track."}
        </p>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="px-5 py-2 rounded-full bg-white/10 hover:bg-white/15 text-sm font-semibold text-white cursor-pointer"
        >
          Go back
        </button>
      </div>
    );
  }

  const artists = getArtistList(track);
  const primaryArtist = artists[0];
  const liked = isLiked(track.id);
  const pinned = isPinned("song", track.id);
  const isCurrent = getSongId(currentSong) === String(track.id);
  const isCurrentPlaying = isCurrent && isPlaying;
  const fullQueue =
    recommendedSongs.length > 0 ? [track, ...recommendedSongs] : [track];

  const lines = lyrics
    ? lyrics
        .split(/<br\s*\/?>|\n/i)
        .map((l) => l.trim())
        .filter(Boolean)
    : [];
  const MAX_LINES = 12;
  const displayedLines = showMoreLyrics ? lines : lines.slice(0, MAX_LINES);

  const rememberTrack = () => {
    const payload = {
      id: track.id,
      type: "song",
      name: track.name,
      image: imageUrl,
      artists,
    };
    saveToRecent(payload);
    recordQuickPick(payload);
  };

  const handlePlayAll = () => {
    setPlaylistSongs(fullQueue);
    rememberTrack();
    if (isCurrent) togglePlayPause();
    else playSong(track.id, fullQueue, true);
  };

  const handleShufflePlay = () => {
    const pool = recommendedSongs.length > 0 ? recommendedSongs : [track];
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    setPlaylistSongs(shuffled);
    rememberTrack();
    playSong(getSongId(shuffled[0]), shuffled, true);
  };

  const handleCopyLyrics = async () => {
    const ok = await copyToClipboard(lines.join("\n"));
    if (ok) notify.success("Lyrics copied", { id: "lyrics" });
    else notify.error("Couldn't copy lyrics", { id: "lyrics" });
  };

  const handleShare = async () => {
    const ok = await copyToClipboard(window.location.href);
    if (ok) notify.success("Song link copied", { id: "share" });
    else notify.error("Couldn't copy link", { id: "share" });
  };

  const handleDownload = ({ fileName, quality }) => {
    const url =
      track.downloadUrl?.[quality]?.url ||
      track.downloadUrl?.[quality - 1]?.url ||
      track.downloadUrl?.[track.downloadUrl.length - 1]?.url;
    if (!url) {
      notify.error("Download link unavailable", { id: "download" });
      return;
    }
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileName || track.name}.m4a`;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setShowDownload(false);
    notify.success("Download started", { id: "download" });
  };

  return (
    <DetailBackdrop theme={theme}>
      {/* Hero — matches Album & Playlist proportions */}
      <div className="flex flex-col items-center text-center sm:flex-row sm:items-end sm:text-left gap-5 sm:gap-6 px-4 sm:px-6 md:px-8 2xl:px-10 pt-6 sm:pt-8 md:pt-10 pb-6">
        <SmartImage
          src={imageUrl}
          alt={track.name}
          eager
          className="w-40 h-40 sm:w-44 sm:h-44 md:w-52 md:h-52 xl:w-60 xl:h-60 2xl:w-64 2xl:h-64 rounded-2xl object-cover shadow-[0_18px_50px_rgba(0,0,0,0.65)] border border-white/10 shrink-0"
        />

        <div className="min-w-0 space-y-2">
          <span className="inline-block text-xs font-bold uppercase tracking-[0.14em] text-zinc-200/80">
            Song
          </span>
          <h1 className="text-2xl sm:text-4xl md:text-5xl xl:text-6xl 2xl:text-7xl font-black tracking-tight text-white line-clamp-2 leading-tight">
            {track.name}
          </h1>
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs font-semibold text-zinc-300 pt-1">
            {primaryArtist && (
              <button
                type="button"
                onClick={() =>
                  primaryArtist.id && navigate(`/artist/${primaryArtist.id}`)
                }
                className="flex items-center gap-1.5 hover:underline text-white cursor-pointer"
              >
                <SmartImage
                  src={getImageUrl(primaryArtist.image, 0)}
                  alt={primaryArtist.name}
                  className="w-5 h-5 rounded-full object-cover"
                />
                {primaryArtist.name}
              </button>
            )}
            {track.album?.name && (
              <>
                <span className="text-zinc-500">•</span>
                <button
                  type="button"
                  onClick={() =>
                    track.album?.id && navigate(`/album/${track.album.id}`)
                  }
                  className="hover:underline cursor-pointer"
                >
                  {track.album.name}
                </button>
              </>
            )}
            {track.year && (
              <>
                <span className="text-zinc-500">•</span>
                <span className="tabular-nums">{track.year}</span>
              </>
            )}
            {track.duration && (
              <>
                <span className="text-zinc-500">•</span>
                <span className="tabular-nums">
                  {formatDuration(track.duration)}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Seamless tinted content wash */}
      <div className="relative" style={{ background: theme.contentScrim }}>
        {/* Action Bar — identical rhythm to Album & Playlist */}
        <div className="flex flex-wrap items-center gap-3 px-4 sm:px-6 md:px-8 2xl:px-10 pt-5 pb-5">
          <button
            type="button"
            onClick={handlePlayAll}
            aria-label={isCurrentPlaying ? "Pause song" : "Play song"}
            className="w-13 h-13 rounded-full studio-gradient-btn btn-press text-white flex items-center justify-center hover:scale-105 transition cursor-pointer"
          >
            {isCurrentPlaying ? (
              <Pause size={22} fill="currentColor" />
            ) : (
              <Play size={22} fill="currentColor" className="translate-x-[1px]" />
            )}
          </button>

          <Tooltip content="Shuffle similar">
            <button
              type="button"
              onClick={handleShufflePlay}
              aria-label="Shuffle similar"
              className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center transition cursor-pointer btn-press"
            >
              <Shuffle size={18} />
            </button>
          </Tooltip>

          <Tooltip content={liked ? "Remove from Liked Songs" : "Save to Liked Songs"}>
            <button
              type="button"
              onClick={() => toggleLike(track)}
              aria-label={liked ? "Unlike song" : "Like song"}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer btn-press border ${
                liked
                  ? "bg-violet-500/20 border-violet-500/40 text-violet-300 heart-pop"
                  : "bg-white/[0.06] border-white/[0.08] text-zinc-200 hover:bg-white/[0.12]"
              }`}
            >
              {liked ? <Heart size={18} fill="currentColor" /> : <Plus size={18} />}
            </button>
          </Tooltip>

          <Tooltip content="Download">
            <button
              type="button"
              onClick={() => setShowDownload(true)}
              aria-label="Download song"
              className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center transition cursor-pointer btn-press"
            >
              <Download size={17} />
            </button>
          </Tooltip>

          <Menu as="div" className="relative">
            <MenuButton
              aria-label="More options"
              className="w-10 h-10 rounded-full hover:bg-white/[0.08] text-zinc-300 flex items-center justify-center transition cursor-pointer"
            >
              <MoreHorizontal size={20} />
            </MenuButton>
            <MenuItems
              anchor="bottom start"
              className="z-50 mt-1.5 w-52 rounded-md border border-white/10 bg-[#282828] p-1 text-xs font-medium text-zinc-100 shadow-2xl focus:outline-none"
            >
              <MenuItem>
                <button
                  type="button"
                  onClick={() => openAddToPlaylistModal(track)}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded data-[focus]:bg-white/10 cursor-pointer"
                >
                  <FolderPlus size={14} />
                  Add to Playlist
                </button>
              </MenuItem>
              <MenuItem>
                <button
                  type="button"
                  onClick={() => {
                    const added = addToQueue(track);
                    if (added) notify.success("Added to queue", { id: "queue" });
                    else notify.info("Already in queue", { id: "queue" });
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded data-[focus]:bg-white/10 cursor-pointer"
                >
                  <ListPlus size={14} />
                  Add to Queue
                </button>
              </MenuItem>
              <MenuItem>
                <button
                  type="button"
                  onClick={() =>
                    togglePinQuickPick({
                      id: track.id,
                      type: "song",
                      name: track.name,
                      image: imageUrl,
                      artists,
                    })
                  }
                  className="w-full flex items-center gap-2 px-3 py-2 rounded data-[focus]:bg-white/10 cursor-pointer"
                >
                  {pinned ? <PinOff size={14} /> : <Pin size={14} />}
                  {pinned ? "Unpin from Quick Picks" : "Pin to Quick Picks"}
                </button>
              </MenuItem>
              {track.album?.id && (
                <MenuItem>
                  <button
                    type="button"
                    onClick={() => navigate(`/album/${track.album.id}`)}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded data-[focus]:bg-white/10 cursor-pointer"
                  >
                    <Disc3 size={14} />
                    Go to Album
                  </button>
                </MenuItem>
              )}
              <MenuItem>
                <button
                  type="button"
                  onClick={handleShare}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded data-[focus]:bg-white/10 cursor-pointer"
                >
                  <Share2 size={14} />
                  Copy Link
                </button>
              </MenuItem>
            </MenuItems>
          </Menu>
        </div>

        {/* Lyrics */}
        {lines.length > 0 && (
          <section className="px-4 sm:px-6 md:px-8 2xl:px-10 mt-2 max-w-3xl 2xl:max-w-4xl">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                <AlignLeft size={18} className="text-violet-400" />
                Lyrics
              </h2>
              <button
                type="button"
                onClick={handleCopyLyrics}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white transition cursor-pointer btn-press"
              >
                <Copy size={12} />
                Copy
              </button>
            </div>

            <div
              data-selectable="true"
              className="space-y-1.5 text-base md:text-lg font-medium text-zinc-200/90 leading-relaxed"
            >
              {displayedLines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>

            {lines.length > MAX_LINES && (
              <button
                type="button"
                onClick={() => setShowMoreLyrics((s) => !s)}
                className="mt-4 text-xs font-bold text-[#b3b3b3] hover:text-white transition cursor-pointer"
              >
                {showMoreLyrics ? "Show less" : `Show more (${lines.length} lines)`}
              </button>
            )}
          </section>
        )}

        {/* Artist Credits Row */}
        {artists.length > 0 && (
          <section className="px-4 sm:px-6 md:px-8 2xl:px-10 mt-8">
            <div className="flex flex-wrap gap-3">
              {artists.map((artist) => (
                <button
                  key={artist.id || artist.name}
                  type="button"
                  onClick={() => artist.id && navigate(`/artist/${artist.id}`)}
                  className="flex items-center gap-3 pr-5 p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] transition cursor-pointer text-left"
                >
                  <SmartImage
                    src={getImageUrl(artist.image, 1)}
                    alt={artist.name}
                    className="w-11 h-11 rounded-full object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#b3b3b3]">
                      {artist.type || "Artist"}
                    </p>
                    <p className="text-sm font-bold text-white truncate">
                      {artist.name}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Recommended Tracks */}
        {recommendedSongs.length > 0 && (
          <section className="mt-10 px-2 sm:px-4 md:px-6 2xl:px-8 space-y-0.5">
            <h2 className="text-xl font-bold tracking-tight text-white px-2 mb-2">
              Recommended
            </h2>
            {recommendedSongs.map((rec, idx) => {
              const sid = getSongId(rec);
              const isRecCurrent = getSongId(currentSong) === sid;
              return (
                <TrackRow
                  key={sid}
                  song={rec}
                  index={idx}
                  showAlbum
                  isCurrent={isRecCurrent}
                  isPlaying={isPlaying}
                  isLiked={isLiked(sid)}
                  onPlay={() => {
                    setPlaylistSongs(recommendedSongs);
                    if (isRecCurrent) togglePlayPause();
                    else playSong(sid, recommendedSongs, true);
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
          </section>
        )}

        {showDownload && (
          <Suspense fallback={null}>
            <DownloadModal
              open={showDownload}
              onClose={() => setShowDownload(false)}
              song={track}
              onDownload={handleDownload}
            />
          </Suspense>
        )}
      </div>
    </DetailBackdrop>
  );
}
