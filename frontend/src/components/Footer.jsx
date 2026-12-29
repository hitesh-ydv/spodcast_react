import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Heart,
  Maximize2,
  ListMusic,
  PanelRight,
  Home,
  Search,
  Library,
  Loader2,
  SlidersHorizontal,
  Moon,
} from "lucide-react";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import SmartImage from "./SmartImage";
import VolumeControl from "./VolumeControl";
import Tooltip from "./Tooltip";
import {
  formatDuration,
  getArtistList,
  getImageUrl,
  getSongTitle,
} from "@/utils/media";

const FullScreenPlayer = lazy(() => import("@/pages/dashboard/FullScreenPlayer"));

function SleepTimerIcon({ sleepTimer, onClick }) {
  const [label, setLabel] = useState("");

  useEffect(() => {
    if (sleepTimer.mode !== "time" || !sleepTimer.endsAt) {
      setLabel("");
      return;
    }
    const tick = () => {
      const remSec = Math.max(0, Math.ceil((sleepTimer.endsAt - Date.now()) / 1000));
      const m = Math.floor(remSec / 60);
      const s = String(remSec % 60).padStart(2, "0");
      setLabel(`${m}:${s}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [sleepTimer.mode, sleepTimer.endsAt]);

  const active = Boolean(sleepTimer.mode);
  return (
    <Tooltip
      content={
        sleepTimer.mode === "track"
          ? "Sleep timer: End of track"
          : label
          ? `Sleep timer: ${label}`
          : "Sleep Timer"
      }
    >
      <button
        type="button"
        onClick={onClick}
        aria-label="Sleep Timer"
        className={`h-8 rounded-full flex items-center gap-1 transition cursor-pointer ${
          active
            ? "px-2.5 text-violet-300 bg-violet-500/15"
            : "w-8 justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08]"
        }`}
      >
        <Moon size={16} />
        {label && (
          <span className="hidden xl:inline text-[11px] font-bold tabular-nums">
            {label}
          </span>
        )}
      </button>
    </Tooltip>
  );
}

export default function FooterPlayer() {
  const {
    audioUrl,
    currentSong,
    audioRef,
    deckARef,
    deckBRef,
    activeDeck,
    isPlaying,
    isBuffering,
    togglePlayPause,
    playNext,
    playPrevious,
    seekTo,
    isShuffle,
    toggleShuffle,
    repeatMode,
    cycleRepeat,
    toggleMute,
    setVolume,
    volume,
    rightPanelOpen,
    rightDrawerOpen,
    rightPanelTab,
    toggleRightPanel,
    eqEnabled,
    crossfadeSec,
    sleepTimer,
    openAudioLab,
  } = useAudio();

  const { toggleLike, isLiked } = useLibrary();
  const navigate = useNavigate();
  const location = useLocation();

  const [fullScreen, setFullScreen] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hoverTime, setHoverTime] = useState(null);
  const [hoverX, setHoverX] = useState(0);
  const barRef = useRef(null);

  const liked = currentSong ? isLiked(currentSong.id) : false;

  // High-frequency time updates stay isolated inside FooterPlayer
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const updateTime = () => {
      setCurrentTime(audio.currentTime || 0);
      setDuration(audio.duration || 0);
    };

    updateTime();
    audio.addEventListener("timeupdate", updateTime);
    audio.addEventListener("loadedmetadata", updateTime);
    audio.addEventListener("durationchange", updateTime);

    return () => {
      audio.removeEventListener("timeupdate", updateTime);
      audio.removeEventListener("loadedmetadata", updateTime);
      audio.removeEventListener("durationchange", updateTime);
    };
  }, [audioRef, activeDeck, audioUrl, currentSong?.id]);

  // Global keyboard shortcuts (disabled when typing inside inputs)
  useEffect(() => {
    const handleKeyDown = (e) => {
      const el = document.activeElement;
      if (
        el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      switch (e.code) {
        case "Space":
          if (currentSong) {
            e.preventDefault();
            togglePlayPause();
          }
          break;
        case "ArrowRight":
          if (!currentSong) break;
          e.preventDefault();
          if (e.shiftKey) playNext();
          else seekTo((audioRef.current?.currentTime || 0) + 5);
          break;
        case "ArrowLeft":
          if (!currentSong) break;
          e.preventDefault();
          if (e.shiftKey) playPrevious();
          else seekTo((audioRef.current?.currentTime || 0) - 5);
          break;
        case "ArrowUp":
          e.preventDefault();
          setVolume(volume + 5);
          break;
        case "ArrowDown":
          e.preventDefault();
          setVolume(volume - 5);
          break;
        case "KeyM":
          toggleMute();
          break;
        case "KeyL":
          if (currentSong) toggleLike(currentSong);
          break;
        case "KeyF":
          if (currentSong) setFullScreen((prev) => !prev);
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    currentSong,
    togglePlayPause,
    playNext,
    playPrevious,
    seekTo,
    audioRef,
    setVolume,
    volume,
    toggleMute,
    toggleLike,
  ]);

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const handleSeek = (e) => {
    if (!barRef.current || !duration) return;
    const rect = barRef.current.getBoundingClientRect();
    const percent = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
    const nextTime = percent * duration;
    seekTo(nextTime);
    setCurrentTime(nextTime);
  };

  const handleHover = (e) => {
    if (!barRef.current || !duration) return;
    const rect = barRef.current.getBoundingClientRect();
    const x = Math.min(Math.max(e.clientX - rect.left, 0), rect.width);
    setHoverX(x);
    setHoverTime((x / rect.width) * duration);
  };

  const RepeatIcon = repeatMode === "one" ? Repeat1 : Repeat;

  return (
    <>
      {/* Permanent dual <audio> decks for seamless Web Audio EQ & equal-power crossfade */}
      <audio
        ref={deckARef}
        crossOrigin="anonymous"
        preload="auto"
        className="hidden"
      />
      <audio
        ref={deckBRef}
        crossOrigin="anonymous"
        preload="auto"
        className="hidden"
      />

      {/* Desktop / Tablet Player Bar — adaptive 3-column grid keeps playback controls balanced from 768px to 4K */}
      <footer className="hidden md:grid grid-cols-[minmax(170px,1fr)_minmax(240px,1.4fr)_auto] lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,640px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,760px)_minmax(0,1fr)] items-center gap-3 lg:gap-4 h-[78px] lg:h-[82px] 2xl:h-[88px] px-3 lg:px-4 2xl:px-6 bg-black shrink-0">
        {/* Left: Track Info */}
        <div className="flex items-center gap-3 min-w-0">
          {currentSong ? (
            <>
              <button
                type="button"
                onClick={() => navigate(`/song/${currentSong.id}`)}
                className="w-13 h-13 rounded-md overflow-hidden shrink-0 shadow-lg cursor-pointer hover:opacity-90 transition"
              >
                <SmartImage
                  src={getImageUrl(currentSong.image, 1)}
                  alt={getSongTitle(currentSong)}
                  eager
                  className="w-full h-full object-cover"
                />
              </button>

              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => navigate(`/song/${currentSong.id}`)}
                  className="text-sm font-semibold text-white truncate block max-w-full hover:underline cursor-pointer text-left"
                >
                  {getSongTitle(currentSong)}
                </button>
                <p className="text-xs text-[#b3b3b3] truncate mt-0.5 font-medium">
                  {getArtistList(currentSong).map((a, i, arr) => (
                    <span key={a?.id || i}>
                      <button
                        type="button"
                        onClick={() => a?.id && navigate(`/artist/${a.id}`)}
                        className="hover:underline hover:text-white cursor-pointer inline"
                      >
                        {a?.name}
                      </button>
                      {i < arr.length - 1 && ", "}
                    </span>
                  ))}
                </p>
              </div>

              <Tooltip content={liked ? "Remove from Liked (L)" : "Save to Liked (L)"}>
                <button
                  type="button"
                  onClick={() => toggleLike(currentSong)}
                  aria-label={liked ? "Unlike song" : "Like song"}
                  className={`p-1.5 rounded-full transition cursor-pointer btn-press shrink-0 ${
                    liked
                      ? "text-violet-400 heart-pop"
                      : "text-[#b3b3b3] hover:text-white"
                  }`}
                >
                  <Heart size={17} fill={liked ? "currentColor" : "none"} />
                </button>
              </Tooltip>
            </>
          ) : (
            <div className="flex items-center gap-3 text-zinc-500">
              <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/[0.05]" />
              <div className="text-xs">
                <p className="font-semibold text-zinc-400">Ready to play</p>
                <p className="text-zinc-600">Select a song to start</p>
              </div>
            </div>
          )}
        </div>

        {/* Center: Controls + Seekbar */}
        <div className="flex flex-col items-center justify-center w-full min-w-0 gap-1.5">
          <div className="flex items-center gap-3">
            <Tooltip content={isShuffle ? "Shuffle on" : "Shuffle"}>
              <button
                type="button"
                onClick={toggleShuffle}
                aria-label="Toggle shuffle"
                className={`p-1.5 rounded-full transition cursor-pointer relative ${
                  isShuffle
                    ? "text-violet-400"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <Shuffle size={16} />
                {isShuffle && (
                  <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-violet-400" />
                )}
              </button>
            </Tooltip>

            <Tooltip content="Previous (Shift+←)">
              <button
                type="button"
                onClick={playPrevious}
                aria-label="Previous track"
                className="p-1.5 rounded-full text-zinc-300 hover:text-white transition cursor-pointer active:scale-95"
              >
                <SkipBack size={19} fill="currentColor" />
              </button>
            </Tooltip>

            <button
              type="button"
              onClick={() => togglePlayPause()}
              disabled={!currentSong}
              aria-label={isPlaying ? "Pause" : "Play"}
              className="w-10 h-10 rounded-full bg-white text-black hover:scale-105 active:scale-95 disabled:opacity-40 disabled:hover:scale-100 transition flex items-center justify-center cursor-pointer shadow-lg"
            >
              {isBuffering ? (
                <Loader2 size={18} className="animate-spin" />
              ) : isPlaying ? (
                <Pause size={18} fill="currentColor" />
              ) : (
                <Play size={18} fill="currentColor" className="translate-x-[1px]" />
              )}
            </button>

            <Tooltip content="Next (Shift+→)">
              <button
                type="button"
                onClick={playNext}
                aria-label="Next track"
                className="p-1.5 rounded-full text-zinc-300 hover:text-white transition cursor-pointer active:scale-95"
              >
                <SkipForward size={19} fill="currentColor" />
              </button>
            </Tooltip>

            <Tooltip
              content={
                repeatMode === "off"
                  ? "Repeat"
                  : repeatMode === "all"
                  ? "Repeat all"
                  : "Repeat one"
              }
            >
              <button
                type="button"
                onClick={cycleRepeat}
                aria-label="Cycle repeat mode"
                className={`p-1.5 rounded-full transition cursor-pointer relative ${
                  repeatMode !== "off"
                    ? "text-violet-400"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <RepeatIcon size={16} />
                {repeatMode !== "off" && (
                  <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-violet-400" />
                )}
              </button>
            </Tooltip>
          </div>

          <div className="flex items-center gap-2.5 w-full">
            <span className="text-[11px] font-medium text-zinc-400 tabular-nums w-9 text-right">
              {formatDuration(currentTime)}
            </span>

            <div
              ref={barRef}
              onClick={handleSeek}
              onMouseMove={handleHover}
              onMouseLeave={() => setHoverTime(null)}
              className="relative flex-1 h-4 flex items-center group cursor-pointer"
            >
              <div className="w-full h-1 rounded-full bg-[#4d4d4d] overflow-hidden">
                <div
                  className="h-full rounded-full bg-white group-hover:bg-violet-400 transition-colors"
                  style={{ width: `${progress}%` }}
                />
              </div>

              <div
                className="w-3 h-3 rounded-full bg-white shadow-md absolute -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"
                style={{ left: `${progress}%` }}
              />

              {hoverTime !== null && (
                <div
                  className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#1a1a24] border border-white/10 text-[11px] font-semibold text-white tabular-nums pointer-events-none shadow-lg"
                  style={{ left: hoverX }}
                >
                  {formatDuration(hoverTime)}
                </div>
              )}
            </div>

            <span className="text-[11px] font-medium text-zinc-400 tabular-nums w-9">
              {formatDuration(duration)}
            </span>
          </div>
        </div>

        {/* Right: Utilities */}
        <div className="flex items-center justify-end gap-1 lg:gap-1.5 min-w-0">
          <Tooltip content="Now Playing panel">
            <button
              type="button"
              onClick={() => toggleRightPanel("now-playing")}
              aria-label="Toggle Now Playing panel"
              className={`p-2 rounded-full transition cursor-pointer ${
                (rightPanelOpen || rightDrawerOpen) && rightPanelTab === "now-playing"
                  ? "text-violet-400 bg-violet-500/15"
                  : "text-zinc-400 hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              <PanelRight size={17} />
            </button>
          </Tooltip>

          <Tooltip content="Queue">
            <button
              type="button"
              onClick={() => toggleRightPanel("queue")}
              aria-label="Toggle Queue panel"
              className={`p-2 rounded-full transition cursor-pointer ${
                (rightPanelOpen || rightDrawerOpen) && rightPanelTab === "queue"
                  ? "text-violet-400 bg-violet-500/15"
                  : "text-zinc-400 hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              <ListMusic size={17} />
            </button>
          </Tooltip>

          <SleepTimerIcon
            sleepTimer={sleepTimer}
            onClick={() => openAudioLab("sleep")}
          />

          <Tooltip content="Equalizer & Crossfade">
            <button
              type="button"
              onClick={() => openAudioLab("eq")}
              aria-label="Open Equalizer and Audio Lab"
              className={`relative p-2 rounded-full transition cursor-pointer ${
                eqEnabled || crossfadeSec > 0
                  ? "text-violet-400 bg-violet-500/15"
                  : "text-zinc-400 hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              <SlidersHorizontal size={16} />
            </button>
          </Tooltip>

          <VolumeControl compactOnTablet />

          {currentSong && (
            <Tooltip content="Fullscreen (F)">
              <button
                type="button"
                onClick={() => setFullScreen(true)}
                aria-label="Open fullscreen player"
                className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
              >
                <Maximize2 size={16} />
              </button>
            </Tooltip>
          )}
        </div>
      </footer>

      {/* Mobile Mini-Player + Bottom Nav */}
      <div className="md:hidden shrink-0 bg-black safe-bottom">
        {currentSong && (
          <div className="mx-1.5 sm:mx-2 mt-1 mb-1 relative overflow-hidden rounded-lg bg-[#202020] shadow-xl">
            <div
              onClick={() => setFullScreen(true)}
              className="flex items-center gap-2.5 sm:gap-3 p-2 pr-2.5 cursor-pointer"
            >
              <SmartImage
                src={getImageUrl(currentSong.image, 1)}
                alt={getSongTitle(currentSong)}
                eager
                className="w-10 h-10 rounded-lg object-cover shrink-0"
              />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {getSongTitle(currentSong)}
                </p>
                <p className="text-[11px] text-zinc-400 truncate">
                  {getArtistList(currentSong)
                    .map((a) => a.name)
                    .join(", ")}
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleLike(currentSong);
                }}
                aria-label={liked ? "Unlike" : "Like"}
                className={`p-2 active:scale-95 transition ${liked ? "text-violet-400" : "text-zinc-400"}`}
              >
                <Heart size={18} fill={liked ? "currentColor" : "none"} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlayPause();
                }}
                aria-label={isPlaying ? "Pause" : "Play"}
                className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center shrink-0 active:scale-95 transition"
              >
                {isBuffering ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : isPlaying ? (
                  <Pause size={16} fill="currentColor" />
                ) : (
                  <Play size={16} fill="currentColor" className="translate-x-[1px]" />
                )}
              </button>
            </div>
            {/* Thin progress indicator */}
            <div className="h-[2px] w-full bg-white/10">
              <div
                className="h-full bg-violet-400"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        <nav className="flex items-center h-14 px-1">
          {[
            { to: "/", label: "Home", icon: Home },
            { to: "/search", label: "Search", icon: Search },
            { to: "/liked", label: "Liked", icon: Heart },
            { to: "/library", label: "Library", icon: Library },
          ].map(({ to, label, icon: Icon }) => {
            const active = location.pathname === to;
            return (
              <button
                key={to}
                type="button"
                onClick={() => navigate(to)}
                className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 py-1 active:scale-95 transition ${
                  active ? "text-violet-400" : "text-zinc-500"
                }`}
              >
                <Icon
                  size={20}
                  strokeWidth={active ? 2.4 : 1.9}
                  fill={to === "/liked" && active ? "currentColor" : "none"}
                />
                <span className="text-[10px] font-semibold">{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Lazy FullScreenPlayer */}
      {fullScreen && currentSong && (
        <Suspense fallback={null}>
          <FullScreenPlayer
            isOpen={fullScreen}
            onClose={() => setFullScreen(false)}
            song={currentSong}
            currentTime={currentTime}
            duration={duration}
          />
        </Suspense>
      )}
    </>
  );
}
