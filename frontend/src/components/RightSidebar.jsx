import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence, Reorder, useDragControls } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import {
  CirclePlus,
  CheckCircle2,
  X,
  ListMusic,
  Disc3,
  Trash2,
  MoreHorizontal,
  Share2,
  ExternalLink,
  Play,
  Pause,
  Pin,
  PinOff,
  ArrowLeft,
  FolderPlus,
  Maximize2,
  GripVertical,
} from "lucide-react";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { useAudio } from "@/context/AudioContext";
import { useLyricsSync } from "@/hooks/useLyricsSync";
import { fetchSongLyrics, parseLrc, splitPlainLyrics } from "@/utils/lyrics";
import SyncedLyricsModal from "./SyncedLyricsModal";
import { useLibrary } from "@/context/LibraryContext";
import { useQuickPicks } from "@/context/QuickPicksContext";
import { useSettings } from "@/context/SettingsContext";
import { useUserPlaylists } from "@/context/UserPlaylistsContext";
import SmartImage from "./SmartImage";
import Equalizer from "./Equalizer";
import { extractDominantColor, DEFAULT_THEME } from "@/utils/extractColor";
import {
  formatDuration,
  getArtistList,
  getImageUrl,
  getSongId,
  getSongTitle,
} from "@/utils/media";
import { copyToClipboard } from "@/utils/clipboard";
import { notify } from "@/utils/toast";

const DEFAULT_TOP_BG =
  "linear-gradient(180deg, rgba(64, 64, 64, 0.35) 0%, #121212 360px)";

function getLyricsCardColor(rgb) {
  const [r, g, b] = Array.isArray(rgb) ? rgb : [90, 48, 22];
  // Scale down luminance while preserving hue so white lyric text always pops crisply
  const maxC = Math.max(r, g, b, 1);
  const scale = maxC > 135 ? 120 / maxC : 0.62;
  const dr = Math.max(24, Math.min(132, Math.round(r * scale)));
  const dg = Math.max(20, Math.min(118, Math.round(g * scale)));
  const db = Math.max(18, Math.min(132, Math.round(b * scale)));
  return `rgb(${dr}, ${dg}, ${db})`;
}

function QueueReorderRow({ song, onPlay, onRemove }) {
  const dragControls = useDragControls();
  const sid = getSongId(song);

  return (
    <Reorder.Item
      value={song}
      id={sid}
      dragListener={false}
      dragControls={dragControls}
      whileDrag={{
        scale: 1.025,
        zIndex: 30,
        backgroundColor: "rgba(38, 38, 44, 0.96)",
        boxShadow: "0 14px 36px rgba(0,0,0,0.65), 0 0 0 1px rgba(167,139,250,0.45)",
      }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      onClick={onPlay}
      className="relative group flex items-center gap-2 p-2 rounded-md hover:bg-white/[0.08] cursor-pointer select-none transition-colors"
    >
      <button
        type="button"
        aria-label="Drag to reorder"
        title="Drag to reorder"
        onPointerDown={(e) => {
          e.stopPropagation();
          dragControls.start(e);
        }}
        onClick={(e) => e.stopPropagation()}
        className="p-0.5 -ml-0.5 text-[#6a6a6a] hover:text-white opacity-45 sm:opacity-0 sm:group-hover:opacity-100 cursor-grab active:cursor-grabbing touch-none shrink-0 transition-opacity"
      >
        <GripVertical size={15} />
      </button>

      <div className="relative w-11 h-11 rounded-[4px] overflow-hidden shrink-0">
        <SmartImage
          src={getImageUrl(song.image, 1)}
          alt={getSongTitle(song)}
          className="w-full h-full object-cover pointer-events-none"
        />
        <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
          <Play
            size={15}
            fill="white"
            className="text-white translate-x-[1px]"
          />
        </div>
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-[15px] font-medium leading-[1.25] text-white truncate">
          {getSongTitle(song)}
        </p>
        <p className="text-[13px] text-[#b3b3b3] leading-[1.25] truncate mt-0.5">
          {getArtistList(song)
            .map((a) => a.name)
            .join(", ") || "Unknown Artist"}
        </p>
      </div>

      <button
        type="button"
        aria-label="Remove from queue"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        className="p-1.5 rounded-full text-[#b3b3b3] hover:text-red-400 opacity-0 group-hover:opacity-100 transition cursor-pointer shrink-0"
      >
        <Trash2 size={14} />
      </button>
    </Reorder.Item>
  );
}

export default function RightSidebar({ isDrawer = false, onClose } = {}) {
  const {
    currentSong,
    isPlaying,
    canvasUrl,
    playlistSongs,
    setPlaylistSongs,
    playSong,
    togglePlayPause,
    removeFromQueue,
    clearQueue,
    rightPanelTab,
    setRightPanelTab,
    rightPanelOpen,
    rightDrawerOpen,
    setRightPanelOpen,
  } = useAudio();
  const { toggleLike, isLiked, toggleArtist, isArtistSaved } = useLibrary();
  const { togglePinQuickPick, isPinned } = useQuickPicks();
  const { openAddToPlaylistModal } = useUserPlaylists();
  const { settings } = useSettings();

  const navigate = useNavigate();
  const videoRef = useRef(null);
  const scrollRef = useRef(null);
  const [scrolled, setScrolled] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [lyricsModalOpen, setLyricsModalOpen] = useState(false);
  const [dominantRgb, setDominantRgb] = useState(DEFAULT_THEME.rgb);
  const [ambientLayer, setAmbientLayer] = useState({
    previous: DEFAULT_TOP_BG,
    current: DEFAULT_TOP_BG,
    showCurrent: true,
    key: 0,
  });

  const songId = currentSong?.id;
  const songImage = getImageUrl(currentSong?.image, 2);
  const hasCanvasUrl = Boolean(canvasUrl && settings.showCanvas && currentSong);
  // Only morph into Canvas mode once the first video frame is ready (zero black flash!)
  const hasCanvas = hasCanvasUrl && videoReady;

  // Reset video readiness whenever track or canvas URL changes
  useEffect(() => {
    setVideoReady(false);
  }, [songId, canvasUrl, settings.showCanvas]);

  // Share the exact React Query cache key ["lyrics", id] with Song.jsx (zero duplicate API calls)
  const lyricsQuery = useQuery({
    queryKey: ["lyrics", songId],
    queryFn: ({ signal }) => fetchSongLyrics(songId, currentSong, signal),
    enabled: Boolean(
      songId &&
        rightPanelTab === "now-playing" &&
        (isDrawer || rightPanelOpen || rightDrawerOpen)
    ),
    staleTime: Infinity,
    retry: 0,
  });

  const syncedLines = useMemo(
    () => parseLrc(lyricsQuery.data?.syncedLyrics),
    [lyricsQuery.data?.syncedLyrics]
  );

  const { activeIndex, hasSynced } = useLyricsSync({
    songId,
    syncedLines,
  });

  const previewItems = useMemo(() => {
    if (hasSynced) {
      if (activeIndex < 0) {
        return syncedLines.slice(0, 3).map((line, idx) => ({
          key: `${line.time}-${idx}`,
          text: line.text,
          isActive: false,
          isPast: false,
        }));
      }
      // Show previous line softly above, active line bright, next line below (Spotify rhythm)
      const start = Math.max(0, Math.min(activeIndex - 1, syncedLines.length - 3));
      const slice = syncedLines.slice(start, start + 3);
      return slice.map((line, idx) => ({
        key: `${line.time}-${start + idx}`,
        text: line.text,
        isActive: start + idx === activeIndex,
        isPast: start + idx < activeIndex,
      }));
    }

    const plain = splitPlainLyrics(lyricsQuery.data?.lyrics).slice(0, 3);
    return plain.map((text, idx) => ({
      key: `plain-${idx}`,
      text,
      isActive: idx === 0,
      isPast: false,
    }));
  }, [hasSynced, activeIndex, syncedLines, lyricsQuery.data?.lyrics]);

  const lyricsCardBg = useMemo(
    () => getLyricsCardColor(dominantRgb),
    [dominantRgb]
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (isPlaying) video.play().catch(() => {});
    else video.pause();
  }, [isPlaying, canvasUrl, hasCanvas]);

  // Extract dominant color for both ambient top wash and Spotify-style Lyrics preview card
  useEffect(() => {
    const apply = (nextBg) => {
      setAmbientLayer((prev) => {
        if (prev.current === nextBg) return prev;
        return {
          previous: prev.current,
          current: nextBg,
          showCurrent: false,
          key: prev.key + 1,
        };
      });
    };

    if (!currentSong) {
      setDominantRgb(DEFAULT_THEME.rgb);
      apply("linear-gradient(180deg, #121212 0%, #121212 100%)");
      return;
    }

    let active = true;
    extractDominantColor(songImage).then((theme) => {
      if (!active) return;
      setDominantRgb(theme.rgb);
      if (settings.ambientColors) {
        const [r, g, b] = theme.rgb;
        apply(
          `linear-gradient(180deg, rgba(${r}, ${g}, ${b}, 0.52) 0px, rgba(${r}, ${g}, ${b}, 0.16) 240px, #121212 400px)`
        );
      } else {
        apply("linear-gradient(180deg, #121212 0%, #121212 100%)");
      }
    });
    return () => {
      active = false;
    };
  }, [songId, songImage, settings.ambientColors]);

  useEffect(() => {
    if (ambientLayer.showCurrent) return;
    const raf = requestAnimationFrame(() => {
      setAmbientLayer((prev) => ({ ...prev, showCurrent: true }));
    });
    return () => cancelAnimationFrame(raf);
  }, [ambientLayer.key]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => setScrolled(el.scrollTop > (hasCanvas ? 120 : 12));
    onScroll();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [rightPanelTab, hasCanvas, songId]);

  const liked = currentSong ? isLiked(currentSong.id) : false;
  const pinned = currentSong ? isPinned("song", currentSong.id) : false;
  const artists = getArtistList(currentSong);
  const primaryArtist = currentSong?.artists?.primary?.[0];
  const artistSaved = primaryArtist ? isArtistSaved(primaryArtist.id) : false;

  const currentIdx = currentSong
    ? playlistSongs.findIndex((s) => getSongId(s) === getSongId(currentSong))
    : -1;
  const nextSong = currentIdx >= 0 ? playlistSongs[currentIdx + 1] : null;
  const upcomingSongs =
    currentIdx >= 0
      ? playlistSongs.slice(currentIdx + 1)
      : playlistSongs.filter((s) => getSongId(s) !== getSongId(currentSong));

  const headerContextTitle =
    currentSong?.name || currentSong?.album?.name || "Now Playing";

  const handleCopySongLink = async () => {
    if (!currentSong?.id) return;
    const ok = await copyToClipboard(
      `${window.location.origin}/song/${currentSong.id}`
    );
    if (ok) notify.success("Link copied to clipboard", { id: "share" });
    else notify.error("Couldn't copy link", { id: "share" });
  };

  const renderTrackInfoRow = () => (
    <AnimatePresence mode="wait">
      <motion.div
        key={currentSong.id}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.18 }}
        className="flex items-center justify-between gap-3"
      >
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => navigate(`/song/${currentSong.id}`)}
            className="text-[24px] font-extrabold tracking-tight text-white truncate block max-w-full hover:underline cursor-pointer text-left leading-[1.18]"
          >
            {getSongTitle(currentSong)}
          </button>
          <p className="text-[14px] text-[#b3b3b3] truncate mt-1 font-medium">
            {artists.map((a, i) => (
              <span key={a?.id || `${a?.name}-${i}`}>
                <button
                  type="button"
                  onClick={() => a?.id && navigate(`/artist/${a.id}`)}
                  className="hover:underline hover:text-white cursor-pointer inline"
                >
                  {a?.name}
                </button>
                {i < artists.length - 1 && ", "}
              </span>
            ))}
          </p>
        </div>

        <button
          type="button"
          onClick={() => toggleLike(currentSong)}
          aria-label={liked ? "Remove from Liked Songs" : "Add to Liked Songs"}
          className={`p-1 rounded-full transition cursor-pointer btn-press shrink-0 ${
            liked
              ? "text-violet-400 heart-pop"
              : "text-[#d4d4d8] hover:text-white hover:scale-105"
          }`}
        >
          {liked ? (
            <CheckCircle2 size={24} className="fill-violet-500 text-black" />
          ) : (
            <CirclePlus size={24} strokeWidth={1.9} />
          )}
        </button>
      </motion.div>
    </AnimatePresence>
  );

  const renderLyricsPreviewCard = () => {
    if (previewItems.length === 0) return null;
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => setLyricsModalOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setLyricsModalOpen(true);
          }
        }}
        style={{ backgroundColor: lyricsCardBg }}
        className="group relative rounded-[12px] p-4 pb-6 overflow-hidden cursor-pointer transition-all duration-300 hover:brightness-110 shadow-[0_10px_28px_rgba(0,0,0,0.38)]"
      >
        <div className="flex items-center justify-between mb-3.5">
          <span className="text-[15px] font-bold text-white tracking-tight">
            Lyrics
          </span>
          <div className="flex items-center gap-1.5">
            {hasSynced && (
              <span className="px-2 py-0.5 rounded-full bg-black/25 text-[10px] font-semibold text-white/90 uppercase tracking-wider">
                Synced
              </span>
            )}
            <span className="w-6 h-6 rounded-full bg-black/25 flex items-center justify-center text-white/80 opacity-80 group-hover:opacity-100 group-hover:scale-105 transition">
              <Maximize2 size={11} />
            </span>
          </div>
        </div>

        <div className="relative min-h-[122px] space-y-2">
          <AnimatePresence mode="popLayout" initial={false}>
            {previewItems.map((item, i) => (
              <motion.p
                key={item.key}
                layout="position"
                initial={{ opacity: 0, y: 18, filter: "blur(3px)" }}
                animate={{
                  opacity: hasSynced
                    ? item.isActive
                      ? 1
                      : item.isPast
                      ? 0.42
                      : 0.65
                    : i === 0
                    ? 1
                    : i === 1
                    ? 0.9
                    : 0.45,
                  y: 0,
                  scale: 1,
                  filter: hasSynced && !item.isActive ? "blur(0.4px)" : "blur(0px)",
                }}
                exit={{ opacity: 0, y: -16, filter: "blur(3px)" }}
                transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1] }}
                className={`text-[19px] leading-[1.3] tracking-tight line-clamp-2 ${
                  hasSynced && item.isActive
                    ? "font-black text-white drop-shadow-[0_2px_14px_rgba(255,255,255,0.22)]"
                    : "font-extrabold text-white"
                }`}
              >
                {item.text}
              </motion.p>
            ))}
          </AnimatePresence>
        </div>

        {/* Soft bottom fade to echo Spotify's peeking lyrics preview */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-9"
          style={{
            background: `linear-gradient(180deg, transparent 0%, ${lyricsCardBg} 100%)`,
          }}
        />
      </div>
    );
  };

  const renderHeader = (isOverlay = false) => (
    <div
      className={`flex items-center justify-between gap-2 px-4 h-14 shrink-0 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isOverlay
          ? `absolute inset-x-0 top-0 z-30 ${
              scrolled
                ? "bg-[#121212]/95 backdrop-blur-md"
                : "bg-gradient-to-b from-black/70 via-black/30 to-transparent"
            }`
          : `relative z-20 ${
              scrolled ? "bg-[#121212]/95 backdrop-blur-md" : "bg-transparent"
            }`
      }`}
    >
      {rightPanelTab === "queue" ? (
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setRightPanelTab("now-playing")}
            aria-label="Back to Now Playing"
            className="w-8 h-8 -ml-1.5 rounded-full flex items-center justify-center text-[#b3b3b3] hover:text-white hover:bg-white/[0.08] transition cursor-pointer btn-press"
          >
            <ArrowLeft size={17} />
          </button>
          <h2 className="text-[15px] font-bold text-white truncate">Queue</h2>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            if (currentSong?.album?.id) navigate(`/album/${currentSong.album.id}`);
            else if (currentSong?.id) navigate(`/song/${currentSong.id}`);
          }}
          className="text-[15px] font-bold text-white truncate hover:underline cursor-pointer text-left min-w-0 drop-shadow-[0_1px_6px_rgba(0,0,0,0.65)]"
        >
          {headerContextTitle}
        </button>
      )}

      <div className="flex items-center gap-0.5 shrink-0">
        {rightPanelTab === "now-playing" && currentSong && (
          <Menu as="div" className="relative">
            <MenuButton
              aria-label="More options"
              className="w-8 h-8 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <MoreHorizontal size={18} />
            </MenuButton>
            <MenuItems
              anchor="bottom end"
              className="z-[100] mt-1 w-52 rounded-[6px] border border-white/10 bg-[#282828] p-1 text-xs font-medium text-zinc-100 shadow-[0_16px_40px_rgba(0,0,0,0.65)] focus:outline-none"
            >
              <MenuItem>
                <button
                  type="button"
                  onClick={() => navigate(`/song/${currentSong.id}`)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[4px] data-[focus]:bg-white/10 cursor-pointer"
                >
                  <ExternalLink size={14} className="text-[#b3b3b3]" />
                  Go to Song & Lyrics
                </button>
              </MenuItem>
              {currentSong.album?.id && (
                <MenuItem>
                  <button
                    type="button"
                    onClick={() => navigate(`/album/${currentSong.album.id}`)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[4px] data-[focus]:bg-white/10 cursor-pointer"
                  >
                    <Disc3 size={14} className="text-[#b3b3b3]" />
                    Go to Album
                  </button>
                </MenuItem>
              )}
              <MenuItem>
                <button
                  type="button"
                  onClick={() => openAddToPlaylistModal(currentSong)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[4px] data-[focus]:bg-white/10 cursor-pointer"
                >
                  <FolderPlus size={14} className="text-[#b3b3b3]" />
                  Add to Playlist
                </button>
              </MenuItem>
              <MenuItem>
                <button
                  type="button"
                  onClick={() =>
                    togglePinQuickPick({
                      id: currentSong.id,
                      type: "song",
                      name: currentSong.name,
                      image: songImage,
                      artists,
                    })
                  }
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[4px] data-[focus]:bg-white/10 cursor-pointer"
                >
                  {pinned ? (
                    <PinOff size={14} className="text-[#b3b3b3]" />
                  ) : (
                    <Pin size={14} className="text-[#b3b3b3]" />
                  )}
                  {pinned ? "Unpin from Quick Picks" : "Pin to Quick Picks"}
                </button>
              </MenuItem>
              <MenuItem>
                <button
                  type="button"
                  onClick={handleCopySongLink}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[4px] data-[focus]:bg-white/10 cursor-pointer"
                >
                  <Share2 size={14} className="text-[#b3b3b3]" />
                  Copy Link
                </button>
              </MenuItem>
            </MenuItems>
          </Menu>
        )}

        <button
          type="button"
          onClick={() => (isDrawer && onClose ? onClose() : setRightPanelOpen(false))}
          aria-label="Close Now Playing view"
          className="w-8 h-8 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 transition cursor-pointer btn-press"
        >
          <X size={17} />
        </button>
      </div>
    </div>
  );

  return (
    <aside
      className={`studio-panel relative shrink-0 flex flex-col h-full overflow-hidden bg-[#121212] ${
        isDrawer
          ? "w-full rounded-none"
          : "panel-enter-right w-[292px] xl:w-[348px] 2xl:w-[380px] min-[1920px]:w-[420px]"
      }`}
    >
      {/* Hidden/preloading Canvas video sits off-flow until its first frame buffers, then fades in smoothly */}
      {hasCanvasUrl && rightPanelTab === "now-playing" && !videoReady && (
        <video
          src={canvasUrl}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          onLoadedData={() => setVideoReady(true)}
          onCanPlay={() => setVideoReady(true)}
          aria-hidden="true"
          className="pointer-events-none absolute w-px h-px opacity-0 -left-full"
        />
      )}

      {/* Smooth ambient wash for non-Canvas mode & Queue header */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] transition-opacity duration-700 ease-out"
        style={{
          background: ambientLayer.previous,
          opacity: hasCanvas && rightPanelTab === "now-playing" ? 0 : 1,
        }}
      />
      <div
        key={ambientLayer.key}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] transition-opacity duration-700 ease-out"
        style={{
          background: ambientLayer.current,
          opacity:
            hasCanvas && rightPanelTab === "now-playing"
              ? 0
              : ambientLayer.showCurrent
              ? 1
              : 0,
        }}
      />

      {/* Header floats over full-bleed Canvas OR sits cleanly above square artwork */}
      {renderHeader(hasCanvas && rightPanelTab === "now-playing")}

      {rightPanelTab === "now-playing" ? (
        <div
          ref={scrollRef}
          className="relative z-10 flex-1 overflow-y-auto studio-scroll pb-5"
        >
          {currentSong ? (
            <>
              {/* Animated Hero Container — smoothly morphs between Square Artwork & Full-Bleed Canvas */}
              <motion.div
                layout="position"
                transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
                className="relative w-full"
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  {hasCanvas ? (
                    <motion.div
                      key={`canvas-${songId}-${canvasUrl}`}
                      initial={{ opacity: 0, scale: 1.04 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1] }}
                      className="relative w-full h-[clamp(400px,68vh,620px)] overflow-hidden bg-black"
                    >
                      <video
                        ref={videoRef}
                        src={canvasUrl}
                        autoPlay
                        loop
                        muted
                        playsInline
                        onClick={() => navigate(`/song/${currentSong.id}`)}
                        className="absolute inset-0 w-full h-full object-cover cursor-pointer"
                      />

                      {/* Subtle top vignette for header legibility + seamless bottom fade into #121212 */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/65 via-black/25 to-transparent"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-52 bg-gradient-to-t from-[#121212] via-[#121212]/72 via-35% to-transparent"
                      />

                      {/* Track Title, Artists & (+) Like button nestled cleanly at the base of the Canvas */}
                      <motion.div
                        initial={{ opacity: 0, y: 14 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.42, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute inset-x-0 bottom-0 z-10 px-4 pb-4 pt-10"
                      >
                        {renderTrackInfoRow()}
                      </motion.div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key={`cover-${songId}`}
                      initial={{ opacity: 0, scale: 0.95, y: 10 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96, y: -8 }}
                      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                      className="px-4 pt-1 space-y-4"
                    >
                      <div
                        onClick={() => navigate(`/song/${currentSong.id}`)}
                        className="relative aspect-square w-full rounded-[10px] overflow-hidden bg-[#242424] shadow-[0_12px_32px_rgba(0,0,0,0.52)] cursor-pointer"
                      >
                        <SmartImage
                          src={songImage}
                          alt={getSongTitle(currentSong)}
                          eager
                          className="w-full h-full object-cover"
                        />
                      </div>

                      {renderTrackInfoRow()}
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>

              {/* Cards Stack Below Hero — glides smoothly when hero height changes */}
              <motion.div
                layout="position"
                transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
                className="px-4 pt-3.5 space-y-4"
              >
                {/* Spotify-Style Tinted Lyrics Preview Card */}
                {renderLyricsPreviewCard()}

                {/* Iconic Spotify "About the artist" Card */}
                {primaryArtist && (
                  <div className="rounded-[10px] bg-[#242424] overflow-hidden">
                    <button
                      type="button"
                      onClick={() =>
                        primaryArtist.id && navigate(`/artist/${primaryArtist.id}`)
                      }
                      className="relative h-44 w-full block overflow-hidden cursor-pointer"
                    >
                      <SmartImage
                        src={getImageUrl(primaryArtist.image, 2)}
                        alt={primaryArtist.name}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/25" />
                      <span className="absolute top-3.5 left-4 text-[14px] font-bold text-white drop-shadow">
                        About the artist
                      </span>
                    </button>

                    <div className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() =>
                            primaryArtist.id &&
                            navigate(`/artist/${primaryArtist.id}`)
                          }
                          className="text-[15px] font-bold text-white hover:underline truncate block max-w-full cursor-pointer text-left"
                        >
                          {primaryArtist.name}
                        </button>
                        <p className="text-xs text-[#b3b3b3] mt-0.5 capitalize">
                          {primaryArtist.type || "Artist"}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleArtist(primaryArtist)}
                        className={`px-4 h-8 rounded-full text-xs font-bold transition cursor-pointer shrink-0 btn-press border ${
                          artistSaved
                            ? "bg-white text-black border-white hover:bg-zinc-200"
                            : "bg-transparent text-white border-[#727272] hover:border-white hover:scale-[1.03]"
                        }`}
                      >
                        {artistSaved ? "Following" : "Follow"}
                      </button>
                    </div>
                  </div>
                )}

                {/* Iconic Spotify "Credits" Card */}
                <div className="rounded-[10px] bg-[#242424] p-4 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[15px] font-bold text-white">
                      Credits
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate(`/song/${currentSong.id}`)}
                      className="text-xs font-bold text-[#b3b3b3] hover:text-white hover:underline cursor-pointer"
                    >
                      Show all
                    </button>
                  </div>

                  {artists.slice(0, 2).map((artist, idx) => {
                    const isSaved = artist?.id ? isArtistSaved(artist.id) : false;
                    return (
                      <div
                        key={artist?.id || `${artist?.name}-${idx}`}
                        className="flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              artist?.id && navigate(`/artist/${artist.id}`)
                            }
                            className="text-[14px] font-semibold text-white hover:underline truncate block max-w-full cursor-pointer text-left"
                          >
                            {artist?.name}
                          </button>
                          <p className="text-xs text-[#b3b3b3]">
                            {idx === 0 ? "Main Artist" : "Featured Artist"}
                          </p>
                        </div>

                        {artist?.id && (
                          <button
                            type="button"
                            onClick={() => toggleArtist(artist)}
                            className={`px-3.5 h-7 rounded-full text-xs font-bold transition cursor-pointer shrink-0 btn-press border ${
                              isSaved
                                ? "bg-white text-black border-white hover:bg-zinc-200"
                                : "bg-transparent text-white border-[#727272] hover:border-white"
                            }`}
                          >
                            {isSaved ? "Following" : "Follow"}
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {currentSong.album?.name && (
                    <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() =>
                            currentSong.album?.id &&
                            navigate(`/album/${currentSong.album.id}`)
                          }
                          className="text-[13px] font-semibold text-white hover:underline truncate block max-w-full cursor-pointer text-left"
                        >
                          {currentSong.album.name}
                        </button>
                        <p className="text-xs text-[#b3b3b3] tabular-nums">
                          Album
                          {currentSong.year ? ` • ${currentSong.year}` : ""}
                          {currentSong.duration
                            ? ` • ${formatDuration(currentSong.duration)}`
                            : ""}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Iconic Spotify "Next in queue" Card */}
                {nextSong && (
                  <div className="rounded-[10px] bg-[#242424] p-4">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-[15px] font-bold text-white">
                        Next in queue
                      </span>
                      <button
                        type="button"
                        onClick={() => setRightPanelTab("queue")}
                        className="text-xs font-bold text-[#b3b3b3] hover:text-white hover:underline cursor-pointer"
                      >
                        Open queue
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => playSong(getSongId(nextSong), playlistSongs)}
                      className="group w-full flex items-center gap-3 p-1.5 -mx-1.5 rounded-md hover:bg-white/[0.08] transition cursor-pointer text-left"
                    >
                      <div className="relative w-12 h-12 rounded-[4px] overflow-hidden shrink-0">
                        <SmartImage
                          src={getImageUrl(nextSong.image, 1)}
                          alt={getSongTitle(nextSong)}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Play
                            size={16}
                            fill="white"
                            className="text-white translate-x-[1px]"
                          />
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-medium leading-[1.25] text-white truncate">
                          {getSongTitle(nextSong)}
                        </p>
                        <p className="text-[13px] text-[#b3b3b3] leading-[1.25] truncate mt-0.5">
                          {getArtistList(nextSong)
                            .map((a) => a.name)
                            .join(", ") || "Unknown Artist"}
                        </p>
                      </div>
                    </button>
                  </div>
                )}
              </motion.div>
            </>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
              <div className="w-14 h-14 rounded-full bg-[#242424] flex items-center justify-center text-[#b3b3b3] mb-3">
                <Disc3 size={24} />
              </div>
              <p className="text-sm font-bold text-white">Nothing playing</p>
              <p className="text-xs text-[#b3b3b3] mt-1">
                Play any track to see details and queue here.
              </p>
            </div>
          )}
        </div>
      ) : (
        /* Spotify Queue View */
        <div
          ref={scrollRef}
          className="relative z-10 flex-1 overflow-y-auto studio-scroll px-3 pb-5 space-y-6"
        >
          {currentSong && (
            <section>
              <p className="text-[14px] font-bold text-white px-2 mb-2">
                Now playing
              </p>
              <div
                onClick={() => togglePlayPause()}
                className="group flex items-center gap-3 p-2 rounded-md hover:bg-white/[0.08] cursor-pointer transition"
              >
                <div className="relative w-12 h-12 rounded-[4px] overflow-hidden shrink-0">
                  <SmartImage
                    src={songImage}
                    alt={getSongTitle(currentSong)}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                    <span className="group-hover:hidden">
                      <Equalizer playing={isPlaying} className="h-3.5" />
                    </span>
                    <span className="hidden group-hover:inline-flex">
                      {isPlaying ? (
                        <Pause size={15} fill="white" className="text-white" />
                      ) : (
                        <Play
                          size={15}
                          fill="white"
                          className="text-white translate-x-[1px]"
                        />
                      )}
                    </span>
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[15px] font-medium leading-[1.25] text-violet-300 truncate">
                    {getSongTitle(currentSong)}
                  </p>
                  <p className="text-[13px] text-[#b3b3b3] leading-[1.25] truncate mt-0.5">
                    {artists.map((a) => a.name).join(", ") || "Unknown Artist"}
                  </p>
                </div>
              </div>
            </section>
          )}

          <section>
            <div className="flex items-center justify-between px-2 mb-2">
              <p className="text-[14px] font-bold text-white">Next up</p>
              {upcomingSongs.length > 0 && (
                <button
                  type="button"
                  onClick={clearQueue}
                  className="text-xs font-bold text-[#b3b3b3] hover:text-white transition cursor-pointer"
                >
                  Clear queue
                </button>
              )}
            </div>

            {upcomingSongs.length === 0 ? (
              <div className="text-center py-12 px-4">
                <ListMusic size={24} className="mx-auto text-[#6a6a6a] mb-2" />
                <p className="text-sm font-bold text-white">Queue is empty</p>
                <p className="text-xs text-[#b3b3b3] mt-1">
                  Add songs from anywhere to keep music going.
                </p>
              </div>
            ) : (
              <Reorder.Group
                axis="y"
                values={upcomingSongs}
                onReorder={(newUpcoming) => {
                  const prefix =
                    currentIdx >= 0
                      ? playlistSongs.slice(0, currentIdx + 1)
                      : currentSong
                      ? [currentSong]
                      : [];
                  setPlaylistSongs([...prefix, ...newUpcoming]);
                }}
                className="space-y-0.5"
              >
                {upcomingSongs.map((song) => {
                  const sid = getSongId(song);
                  return (
                    <QueueReorderRow
                      key={sid}
                      song={song}
                      onPlay={() => playSong(sid, playlistSongs, true)}
                      onRemove={() => removeFromQueue(sid)}
                    />
                  );
                })}
              </Reorder.Group>
            )}
          </section>
        </div>
      )}

      <SyncedLyricsModal
        isOpen={lyricsModalOpen}
        onClose={() => setLyricsModalOpen(false)}
        song={currentSong}
        songId={songId}
        lyricsData={lyricsQuery.data}
        dominantRgb={dominantRgb}
      />
    </aside>
  );
}
