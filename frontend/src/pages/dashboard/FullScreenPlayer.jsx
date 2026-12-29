import { motion, AnimatePresence } from "framer-motion";
import { useRef, useEffect, useState } from "react";
import {
  X,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Heart,
  Disc3,
  Film,
} from "lucide-react";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { extractDominantColor, DEFAULT_THEME } from "@/utils/extractColor";
import { formatDuration, getArtistNames, getImageUrl } from "@/utils/media";
import VolumeControl from "@/components/VolumeControl";

export default function FullScreenPlayer({
  isOpen,
  onClose,
  song,
  currentTime = 0,
  duration = 0,
}) {
  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const barRef = useRef(null);

  const [gradient, setGradient] = useState(DEFAULT_THEME.fullScreenGradient);
  const [showVideo, setShowVideo] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const idleTimerRef = useRef(null);

  const {
    canvasUrl,
    isPlaying,
    togglePlayPause,
    playNext,
    playPrevious,
    seekTo,
    isShuffle,
    toggleShuffle,
    repeatMode,
    cycleRepeat,
  } = useAudio();
  const { toggleLike, isLiked } = useLibrary();

  const liked = song ? isLiked(song.id) : false;

  useEffect(() => {
    setShowVideo(false);
  }, [song?.id]);

  // Auto-hide controls after 3s of inactivity in fullscreen (keeps Now Playing, banner, title, artists)
  useEffect(() => {
    if (!isOpen) return;

    const reveal = () => {
      setControlsVisible(true);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      idleTimerRef.current = setTimeout(() => {
        setControlsVisible(false);
      }, 3000);
    };

    reveal();

    const events = ["mousemove", "mousedown", "touchstart", "keydown"];
    events.forEach((evt) => window.addEventListener(evt, reveal, { passive: true }));

    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      events.forEach((evt) => window.removeEventListener(evt, reveal));
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const el = containerRef.current;
    if (el?.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    }

    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    const onFsChange = () => {
      if (!document.fullscreenElement) onClose();
    };

    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFsChange);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !showVideo) return;
    if (isPlaying) video.play().catch(() => {});
    else video.pause();
  }, [isPlaying, showVideo, canvasUrl]);

  useEffect(() => {
    if (!song) return;
    let active = true;
    extractDominantColor(getImageUrl(song.image, 2)).then((theme) => {
      if (active) setGradient(theme.fullScreenGradient);
    });
    return () => {
      active = false;
    };
  }, [song?.id]);

  const handleClose = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    onClose();
  };

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const handleSeek = (e) => {
    if (!barRef.current || !duration) return;
    const rect = barRef.current.getBoundingClientRect();
    const percent = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
    seekTo(percent * duration);
  };

  const RepeatIcon = repeatMode === "one" ? Repeat1 : Repeat;

  return (
    <AnimatePresence>
      {isOpen && song && (
        <motion.div
          ref={containerRef}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.28, ease: "easeOut" }}
          className={`fixed inset-0 z-[120] flex flex-col justify-between p-6 md:p-10 text-white overflow-hidden transition-[background] duration-700 ${
            controlsVisible ? "" : "cursor-none"
          }`}
          style={{ background: gradient }}
        >
          {/* Top Bar */}
          <div className="flex items-center justify-between z-10">
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-white/65">
              Now Playing
            </span>

            <motion.div
              initial={false}
              animate={{
                opacity: controlsVisible ? 1 : 0,
                y: controlsVisible ? 0 : -12,
              }}
              transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
              style={{ pointerEvents: controlsVisible ? "auto" : "none" }}
              className="flex items-center gap-2"
            >
              {canvasUrl && (
                <div className="flex items-center p-1 rounded-full bg-black/30 backdrop-blur-md border border-white/10">
                  <button
                    type="button"
                    onClick={() => setShowVideo(false)}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                      !showVideo ? "bg-white text-black" : "text-white/75 hover:text-white"
                    }`}
                  >
                    <Disc3 size={13} />
                    Artwork
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowVideo(true)}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                      showVideo ? "bg-white text-black" : "text-white/75 hover:text-white"
                    }`}
                  >
                    <Film size={13} />
                    Canvas
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleClose}
                aria-label="Close fullscreen"
                className="w-10 h-10 rounded-full bg-black/30 hover:bg-black/50 backdrop-blur-md border border-white/10 flex items-center justify-center transition cursor-pointer"
              >
                <X size={20} />
              </button>
            </motion.div>
          </div>

          {/* Center Artwork / Canvas + Name & Artists (always visible, gently centers when idle) */}
          <motion.div
            initial={false}
            animate={{ y: controlsVisible ? 0 : 42 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 flex flex-col items-center justify-center min-h-0 py-6 gap-6 z-10"
          >
            <motion.div
              key={showVideo ? `${song.id}-vid` : `${song.id}-art`}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{
                opacity: 1,
                scale: !controlsVisible && isPlaying ? 1.04 : isPlaying ? 1 : 0.95,
              }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className={`relative rounded-3xl overflow-hidden shadow-[0_30px_90px_rgba(0,0,0,0.65)] border border-white/10 ${
                showVideo
                  ? "h-[52vh] aspect-[9/16] max-w-[360px]"
                  : "w-[min(68vw,380px)] aspect-square"
              }`}
            >
              {showVideo && canvasUrl ? (
                <video
                  ref={videoRef}
                  src={canvasUrl}
                  autoPlay
                  playsInline
                  loop
                  muted
                  className="w-full h-full object-cover"
                />
              ) : (
                <img
                  src={getImageUrl(song.image, 2)}
                  alt={song.name}
                  className="w-full h-full object-cover"
                  draggable={false}
                />
              )}
            </motion.div>

            <div className="text-center max-w-xl px-4">
              <h2 className="text-2xl md:text-4xl font-bold tracking-tight text-white line-clamp-1">
                {song.name}
              </h2>
              <p className="text-sm md:text-base text-white/70 font-medium mt-1.5 line-clamp-1">
                {getArtistNames(song)}
              </p>
            </div>
          </motion.div>

          {/* Bottom Controls — smoothly animate in/out on interaction */}
          <motion.div
            initial={false}
            animate={{
              opacity: controlsVisible ? 1 : 0,
              y: controlsVisible ? 0 : 24,
            }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            style={{ pointerEvents: controlsVisible ? "auto" : "none" }}
            className="max-w-2xl w-full mx-auto space-y-4 z-10"
          >
            {/* Progress */}
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-white/70 tabular-nums w-10 text-right">
                {formatDuration(currentTime)}
              </span>
              <div
                ref={barRef}
                onClick={handleSeek}
                className="relative flex-1 h-5 flex items-center cursor-pointer group"
              >
                <div className="w-full h-1.5 rounded-full bg-white/20 overflow-hidden">
                  <div
                    className="h-full bg-white rounded-full"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div
                  className="w-3.5 h-3.5 rounded-full bg-white shadow-lg absolute -translate-x-1/2 opacity-0 group-hover:opacity-100 transition"
                  style={{ left: `${progress}%` }}
                />
              </div>
              <span className="text-xs font-medium text-white/70 tabular-nums w-10">
                {formatDuration(duration)}
              </span>
            </div>

            {/* Playback Row — symmetric 3-column grid keeps controls dead-center under progress bar */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
              <div className="flex items-center justify-start">
                <button
                  type="button"
                  onClick={() => toggleLike(song)}
                  aria-label={liked ? "Unlike" : "Like"}
                  className={`p-2.5 rounded-full transition cursor-pointer btn-press ${
                    liked
                      ? "text-violet-300 bg-white/10 heart-pop"
                      : "text-white/70 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <Heart size={20} fill={liked ? "currentColor" : "none"} />
                </button>
              </div>

              <div className="flex items-center justify-center gap-4 md:gap-6">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  aria-label="Shuffle"
                  className={`p-2 transition cursor-pointer ${
                    isShuffle ? "text-violet-300" : "text-white/60 hover:text-white"
                  }`}
                >
                  <Shuffle size={18} />
                </button>
                <button
                  type="button"
                  onClick={playPrevious}
                  aria-label="Previous"
                  className="p-2 text-white/85 hover:text-white transition cursor-pointer active:scale-95"
                >
                  <SkipBack size={24} fill="currentColor" />
                </button>
                <button
                  type="button"
                  onClick={() => togglePlayPause()}
                  aria-label={isPlaying ? "Pause" : "Play"}
                  className="w-14 h-14 rounded-full bg-white text-black hover:scale-105 active:scale-95 transition flex items-center justify-center cursor-pointer shadow-2xl"
                >
                  {isPlaying ? (
                    <Pause size={24} fill="currentColor" />
                  ) : (
                    <Play size={24} fill="currentColor" className="translate-x-[1px]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={playNext}
                  aria-label="Next"
                  className="p-2 text-white/85 hover:text-white transition cursor-pointer active:scale-95"
                >
                  <SkipForward size={24} fill="currentColor" />
                </button>
                <button
                  type="button"
                  onClick={cycleRepeat}
                  aria-label="Repeat"
                  className={`p-2 transition cursor-pointer ${
                    repeatMode !== "off"
                      ? "text-violet-300"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  <RepeatIcon size={18} />
                </button>
              </div>

              <div className="flex items-center justify-end">
                <div className="hidden sm:block">
                  <VolumeControl />
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
