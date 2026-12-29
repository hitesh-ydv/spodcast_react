import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Heart,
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
} from "lucide-react";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { useQuickPicks } from "@/context/QuickPicksContext";
import { useSettings } from "@/context/SettingsContext";
import SmartImage from "./SmartImage";
import Equalizer from "./Equalizer";
import { extractDominantColor } from "@/utils/extractColor";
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
  "linear-gradient(180deg, rgba(64, 64, 64, 0.35) 0%, #121212 340px)";

export default function RightSidebar() {
  const {
    currentSong,
    isPlaying,
    canvasUrl,
    playlistSongs,
    playSong,
    togglePlayPause,
    removeFromQueue,
    clearQueue,
    rightPanelTab,
    setRightPanelTab,
    setRightPanelOpen,
  } = useAudio();
  const { toggleLike, isLiked, toggleArtist, isArtistSaved } = useLibrary();
  const { togglePinQuickPick, isPinned } = useQuickPicks();
  const { settings } = useSettings();

  const navigate = useNavigate();
  const videoRef = useRef(null);
  const scrollRef = useRef(null);
  const [scrolled, setScrolled] = useState(false);
  const [ambientLayer, setAmbientLayer] = useState({
    previous: DEFAULT_TOP_BG,
    current: DEFAULT_TOP_BG,
    showCurrent: true,
    key: 0,
  });

  const songImage = getImageUrl(currentSong?.image, 2);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (isPlaying) video.play().catch(() => {});
    else video.pause();
  }, [isPlaying, canvasUrl]);

  // Subtle ambient wash when artwork changes (respects Settings)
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

    if (!settings.ambientColors || !currentSong) {
      apply("linear-gradient(180deg, #121212 0%, #121212 100%)");
      return;
    }

    let active = true;
    extractDominantColor(songImage).then((theme) => {
      if (active) {
        const [r, g, b] = theme.rgb;
        apply(
          `linear-gradient(180deg, rgba(${r}, ${g}, ${b}, 0.48) 0px, rgba(${r}, ${g}, ${b}, 0.14) 220px, #121212 380px)`
        );
      }
    });
    return () => {
      active = false;
    };
  }, [currentSong?.id, songImage, settings.ambientColors]);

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
    const onScroll = () => setScrolled(el.scrollTop > 12);
    onScroll();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [rightPanelTab]);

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
    currentSong?.album?.name || currentSong?.name || "Now Playing";

  const handleCopySongLink = async () => {
    if (!currentSong?.id) return;
    const ok = await copyToClipboard(`${window.location.origin}/song/${currentSong.id}`);
    if (ok) notify.success("Link copied to clipboard", { id: "share" });
    else notify.error("Couldn't copy link", { id: "share" });
  };

  return (
    <aside className="studio-panel panel-enter-right relative w-[300px] xl:w-[348px] shrink-0 flex flex-col h-full overflow-hidden bg-[#121212]">
      {/* Continuous Spotify ambient tint OR subtle Canvas backdrop */}
      {rightPanelTab === "now-playing" && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[420px]"
            style={{ background: ambientLayer.previous }}
          />
          <div
            key={ambientLayer.key}
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[420px] transition-opacity duration-700 ease-out"
            style={{
              background: ambientLayer.current,
              opacity: ambientLayer.showCurrent ? 1 : 0,
            }}
          />
        </>
      )}

      {/* Classic Spotify Top Header */}
      <div
        className={`relative z-20 flex items-center justify-between gap-2 px-4 h-14 shrink-0 transition-colors duration-200 ${
          scrolled ? "bg-[#121212]/95 backdrop-blur-md" : "bg-transparent"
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
            className="text-[15px] font-bold text-white truncate hover:underline cursor-pointer text-left min-w-0"
          >
            {headerContextTitle}
          </button>
        )}

        <div className="flex items-center gap-1 shrink-0">
          {rightPanelTab === "now-playing" && currentSong && (
            <Menu as="div" className="relative">
              <MenuButton
                aria-label="More options"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#b3b3b3] hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
              >
                <MoreHorizontal size={18} />
              </MenuButton>
              <MenuItems
                anchor="bottom end"
                className="z-50 mt-1 w-52 rounded-[6px] border border-white/10 bg-[#282828] p-1 text-xs font-medium text-zinc-100 shadow-[0_16px_40px_rgba(0,0,0,0.65)] focus:outline-none"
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
            onClick={() => setRightPanelOpen(false)}
            aria-label="Close Now Playing view"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#b3b3b3] hover:text-white hover:bg-white/[0.08] transition cursor-pointer btn-press"
          >
            <X size={17} />
          </button>
        </div>
      </div>

      {rightPanelTab === "now-playing" ? (
        <div
          ref={scrollRef}
          className="relative z-10 flex-1 overflow-y-auto studio-scroll px-4 pb-5 space-y-4"
        >
          {currentSong ? (
            <>
              {/* Clean Borderless Spotify Cover / Canvas */}
              <div
                onClick={() => navigate(`/song/${currentSong.id}`)}
                className="relative aspect-square w-full rounded-lg overflow-hidden bg-[#242424] shadow-[0_8px_28px_rgba(0,0,0,0.55)] cursor-pointer"
              >
                <SmartImage
                  src={songImage}
                  alt={currentSong.name}
                  eager
                  className={`w-full h-full object-cover transition-opacity duration-500 ${
                    canvasUrl ? "opacity-0" : "opacity-100"
                  }`}
                />
                {canvasUrl && (
                  <video
                    ref={videoRef}
                    src={canvasUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )}
              </div>

              {/* Bold Spotify Track Title & Artist Row */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentSong.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="flex items-center justify-between gap-3 pt-1"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => navigate(`/song/${currentSong.id}`)}
                      className="text-[22px] font-bold tracking-tight text-white truncate block max-w-full hover:underline cursor-pointer text-left leading-tight"
                    >
                      {currentSong.name}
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
                    className={`p-1.5 rounded-full transition cursor-pointer btn-press shrink-0 ${
                      liked
                        ? "text-violet-400 heart-pop"
                        : "text-[#b3b3b3] hover:text-white"
                    }`}
                  >
                    <Heart size={20} fill={liked ? "currentColor" : "none"} />
                  </button>
                </motion.div>
              </AnimatePresence>

              {/* Iconic Spotify "About the artist" Card */}
              {primaryArtist && (
                <div className="rounded-lg bg-[#242424] overflow-hidden">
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
                          primaryArtist.id && navigate(`/artist/${primaryArtist.id}`)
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
              <div className="rounded-lg bg-[#242424] p-4 space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[15px] font-bold text-white">Credits</span>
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
                <div className="rounded-lg bg-[#242424] p-4">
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
                        <Play size={16} fill="white" className="text-white translate-x-[1px]" />
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-semibold text-white truncate">
                        {getSongTitle(nextSong)}
                      </p>
                      <p className="text-xs text-[#b3b3b3] truncate mt-0.5">
                        {getArtistList(nextSong)
                          .map((a) => a.name)
                          .join(", ") || "Unknown Artist"}
                      </p>
                    </div>
                  </button>
                </div>
              )}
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
                    alt={currentSong.name}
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
                        <Play size={15} fill="white" className="text-white translate-x-[1px]" />
                      )}
                    </span>
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] font-semibold text-violet-300 truncate">
                    {currentSong.name}
                  </p>
                  <p className="text-xs text-[#b3b3b3] truncate">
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
              <div className="space-y-0.5">
                {upcomingSongs.map((song, idx) => {
                  const sid = getSongId(song);
                  return (
                    <div
                      key={`${sid}-${idx}`}
                      onClick={() => playSong(sid, playlistSongs, true)}
                      className="group flex items-center gap-3 p-2 rounded-md hover:bg-white/[0.08] cursor-pointer transition"
                    >
                      <div className="relative w-11 h-11 rounded-[4px] overflow-hidden shrink-0">
                        <SmartImage
                          src={getImageUrl(song.image, 1)}
                          alt={getSongTitle(song)}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Play size={15} fill="white" className="text-white translate-x-[1px]" />
                        </div>
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-[14px] font-medium text-white truncate">
                          {getSongTitle(song)}
                        </p>
                        <p className="text-xs text-[#b3b3b3] truncate">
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
                          removeFromQueue(sid);
                        }}
                        className="p-1.5 rounded-full text-[#b3b3b3] hover:text-red-400 opacity-0 group-hover:opacity-100 transition cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </aside>
  );
}
