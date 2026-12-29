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
  ListMusic,
  Activity,
  Waves,
} from "lucide-react";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { extractDominantColor, DEFAULT_THEME } from "@/utils/extractColor";
import { formatDuration, getArtistNames, getImageUrl, getSongTitle } from "@/utils/media";
import VolumeControl from "@/components/VolumeControl";
import AudioVisualizer from "@/components/AudioVisualizer";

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
  const haloRef = useRef(null);

  const [theme, setTheme] = useState(DEFAULT_THEME);
  const [showVideo, setShowVideo] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const idleTimerRef = useRef(null);
  const isSeekingRef = useRef(false);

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
    toggleRightPanel,
    visualizerEnabled,
    setVisualizerEnabled,
    slowedReverbEnabled,
    toggleSlowedReverb,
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
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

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
      document.body.style.overflow = prevOverflow;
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
    extractDominantColor(getImageUrl(song.image, 2)).then((res) => {
      if (active) setTheme(res);
    });
    return () => {
      active = false;
    };
  }, [song?.id]);

  const handleBeatScale = (bassNorm) => {
    const el = haloRef.current;
    if (!el) return;
    if (!bassNorm) {
      el.style.transform = "scale(1)";
      el.style.opacity = "0.28";
      return;
    }
    const scale = 1 + bassNorm * 0.24;
    const opacity = 0.25 + bassNorm * 0.5;
    el.style.transform = `scale(${scale.toFixed(3)})`;
    el.style.opacity = opacity.toFixed(3);
  };

  const handleClose = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    onClose();
  };

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const seekFromClientX = (clientX) => {
    if (!barRef.current || !duration) return;
    const rect = barRef.current.getBoundingClientRect();
    const percent = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
    seekTo(percent * duration);
  };

  const handleSeekPointerDown = (e) => {
    if (!duration) return;
    isSeekingRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    seekFromClientX(e.clientX);
  };

  const handleSeekPointerMove = (e) => {
    if (!isSeekingRef.current) return;
    seekFromClientX(e.clientX);
  };

  const handleSeekPointerUp = (e) => {
    if (!isSeekingRef.current) return;
    isSeekingRef.current = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  const RepeatIcon = repeatMode === "one" ? Repeat1 : Repeat;

  const canvasToggle = canvasUrl ? (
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
  ) : null;

  return (
    <AnimatePresence>
      {isOpen && song && (
        <motion.div
          ref={containerRef}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={{ duration: 0.28, ease: "easeOut" }}
          className={`fixed inset-0 h-dvh w-full z-[120] flex flex-col justify-between px-4 sm:px-6 md:px-10 2xl:px-16 pt-[max(0.875rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] [@media(max-height:520px)]:pt-[max(0.5rem,env(safe-area-inset-top))] [@media(max-height:520px)]:pb-[max(0.5rem,env(safe-area-inset-bottom))] text-white overflow-hidden overscroll-none transition-[background] duration-700 ${
            controlsVisible ? "" : "sm:cursor-none"
          }`}
          style={{ background: theme.fullScreenGradient }}
        >
          {/* Top Bar */}
          <div className="shrink-0 z-10">
            <div className="flex items-center justify-between gap-2 min-h-[38px] sm:min-h-[40px]">
              <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-[0.12em] sm:tracking-[0.2em] text-white/65 truncate min-w-0">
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
                className="flex items-center gap-1.5 sm:gap-2 shrink-0"
              >
                {canvasToggle && (
                  <div className="hidden sm:block">{canvasToggle}</div>
                )}

                <button
                  type="button"
                  onClick={toggleSlowedReverb}
                  aria-label="Toggle Slowed and Reverb"
                  title={slowedReverbEnabled ? "Slowed + Reverb On" : "Slowed + Reverb Off"}
                  className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full backdrop-blur-md border flex items-center justify-center transition cursor-pointer ${
                    slowedReverbEnabled
                      ? "bg-violet-500/30 border-violet-400/50 text-violet-200"
                      : "bg-black/30 border-white/10 text-white/65 hover:text-white hover:bg-black/50"
                  }`}
                >
                  <Waves size={16} className="sm:w-[17px] sm:h-[17px]" />
                </button>

                <button
                  type="button"
                  onClick={() => setVisualizerEnabled((v) => !v)}
                  aria-label="Toggle visualizer"
                  className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full backdrop-blur-md border flex items-center justify-center transition cursor-pointer ${
                    visualizerEnabled
                      ? "bg-white/20 border-white/25 text-white"
                      : "bg-black/30 border-white/10 text-white/60 hover:text-white hover:bg-black/50"
                  }`}
                >
                  <Activity size={16} className="sm:w-[17px] sm:h-[17px]" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    toggleRightPanel("queue");
                  }}
                  aria-label="Open queue"
                  className="lg:hidden w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-black/30 hover:bg-black/50 backdrop-blur-md border border-white/10 flex items-center justify-center transition cursor-pointer"
                >
                  <ListMusic size={16} className="sm:w-[17px] sm:h-[17px]" />
                </button>

                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close fullscreen"
                  className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-black/30 hover:bg-black/50 backdrop-blur-md border border-white/10 flex items-center justify-center transition cursor-pointer"
                >
                  <X size={18} className="sm:w-[19px] sm:h-[19px]" />
                </button>
              </motion.div>
            </div>

            {/* Dedicated centered Artwork/Canvas toggle on narrow phones so top bar never overflows */}
            {canvasToggle && (
              <motion.div
                initial={false}
                animate={{
                  opacity: controlsVisible ? 1 : 0,
                  y: controlsVisible ? 0 : -8,
                }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                style={{ pointerEvents: controlsVisible ? "auto" : "none" }}
                className="flex justify-center mt-2 sm:hidden [@media(max-height:520px)]:mt-1"
              >
                {canvasToggle}
              </motion.div>
            )}
          </div>

          {/* Center Artwork / Canvas + Name & Artists (always visible, gently centers when idle) */}
          <motion.div
            initial={false}
            animate={{ y: controlsVisible ? 0 : 20 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 flex flex-col [@media(max-height:520px)]:flex-row items-center justify-center min-h-0 w-full py-2 sm:py-5 [@media(max-height:520px)]:py-1 gap-3 sm:gap-5 [@media(max-height:520px)]:gap-6 z-10"
          >
            <div className="relative z-0 flex items-center justify-center shrink-0">
              {/* Beat-reactive radial halo driven directly via ref (0 React re-renders) */}
              <div
                ref={haloRef}
                aria-hidden="true"
                className="pointer-events-none absolute -z-10 -inset-3 sm:-inset-6 rounded-full blur-[40px] sm:blur-[48px] transition-transform duration-75 will-change-transform"
                style={{
                  background: `rgba(${theme.rgb[0]}, ${theme.rgb[1]}, ${theme.rgb[2]}, 0.72)`,
                  opacity: 0.28,
                }}
              />

              <motion.div
                key={showVideo ? `${song.id}-vid` : `${song.id}-art`}
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{
                  opacity: 1,
                  scale: !controlsVisible && isPlaying ? 1.03 : isPlaying ? 1 : 0.96,
                }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className={`relative rounded-2xl sm:rounded-3xl overflow-hidden shadow-[0_18px_48px_rgba(0,0,0,0.48)] border border-white/10 ${
                  showVideo
                    ? "h-[min(40dvh,480px)] sm:h-[min(52dvh,560px)] [@media(max-height:520px)]:h-[min(54dvh,230px)] aspect-[9/16] max-w-[min(78vw,360px)]"
                    : "w-[min(76vw,38dvh,360px)] sm:w-[min(66vw,44dvh,380px)] xl:w-[min(420px,48dvh)] 2xl:w-[min(480px,50dvh)] [@media(max-height:520px)]:w-[min(46dvh,220px)] aspect-square"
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
                    alt={getSongTitle(song)}
                    className="w-full h-full object-cover"
                    draggable={false}
                  />
                )}
              </motion.div>
            </div>

            <div className="relative z-10 flex flex-col items-center [@media(max-height:520px)]:items-start w-full max-w-xl 2xl:max-w-2xl [@media(max-height:520px)]:max-w-sm gap-3 sm:gap-4 min-w-0">
              <div className="flex items-center justify-between sm:justify-center [@media(max-height:520px)]:justify-between gap-3 w-full px-1 sm:px-4 [@media(max-height:520px)]:px-0">
                <div className="min-w-0 flex-1 sm:flex-none text-left sm:text-center [@media(max-height:520px)]:text-left [@media(max-height:520px)]:flex-1">
                  <h2 className="text-xl sm:text-2xl md:text-4xl 2xl:text-5xl [@media(max-height:520px)]:text-2xl font-bold tracking-tight text-white line-clamp-2 sm:line-clamp-1 [@media(max-height:520px)]:line-clamp-1">
                    {getSongTitle(song)}
                  </h2>
                  <p className="text-sm md:text-base 2xl:text-lg text-white/70 font-medium mt-1 line-clamp-1">
                    {getArtistNames(song)}
                  </p>
                </div>

                {/* Heart moves beside title on phones & short landscape so playback row stays symmetric */}
                <button
                  type="button"
                  onClick={() => toggleLike(song)}
                  aria-label={liked ? "Unlike" : "Like"}
                  className={`sm:hidden [@media(max-height:520px)]:flex shrink-0 p-2.5 rounded-full transition cursor-pointer btn-press ${
                    liked
                      ? "text-violet-300 bg-white/10 heart-pop"
                      : "text-white/70 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <Heart size={22} fill={liked ? "currentColor" : "none"} />
                </button>
              </div>

              {/* Live Beat-Reactive Frequency Bars */}
              {visualizerEnabled && (
                <AudioVisualizer
                  isPlaying={isPlaying}
                  enabled={visualizerEnabled}
                  accentRgb={theme.rgb}
                  onBeatScale={handleBeatScale}
                  className="w-full max-w-[260px] sm:max-w-md [@media(max-height:520px)]:max-w-[240px] h-8 sm:h-10 md:h-12 [@media(max-height:520px)]:h-8 shrink-0"
                />
              )}
            </div>
          </motion.div>

          {/* Bottom Controls — smoothly animate in/out on interaction */}
          <motion.div
            initial={false}
            animate={{
              opacity: controlsVisible ? 1 : 0,
              y: controlsVisible ? 0 : 16,
            }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            style={{ pointerEvents: controlsVisible ? "auto" : "none" }}
            className="max-w-2xl 2xl:max-w-3xl w-full mx-auto space-y-2 sm:space-y-4 [@media(max-height:520px)]:space-y-1.5 z-10 shrink-0"
          >
            {/* Progress */}
            <div className="flex items-center gap-2.5 sm:gap-3">
              <span className="text-[11px] sm:text-xs font-medium text-white/70 tabular-nums w-9 sm:w-10 text-right shrink-0">
                {formatDuration(currentTime)}
              </span>
              <div
                ref={barRef}
                onPointerDown={handleSeekPointerDown}
                onPointerMove={handleSeekPointerMove}
                onPointerUp={handleSeekPointerUp}
                onPointerCancel={handleSeekPointerUp}
                className="relative flex-1 h-8 sm:h-5 flex items-center cursor-pointer group touch-none select-none"
              >
                <div className="w-full h-1.5 rounded-full bg-white/20 overflow-hidden">
                  <div
                    className="h-full bg-white rounded-full"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div
                  className="w-3.5 h-3.5 rounded-full bg-white shadow-lg absolute -translate-x-1/2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition"
                  style={{ left: `${progress}%` }}
                />
              </div>
              <span className="text-[11px] sm:text-xs font-medium text-white/70 tabular-nums w-9 sm:w-10 shrink-0">
                {formatDuration(duration)}
              </span>
            </div>

            {/* Playback Row — full symmetric row on phones, 3-column centered grid on tablet/desktop */}
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
              <div className="hidden sm:flex [@media(max-height:520px)]:hidden items-center justify-start">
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

              <div className="flex items-center justify-between sm:justify-center px-1 sm:px-0 gap-2 sm:gap-4 md:gap-6">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  aria-label="Shuffle"
                  className={`p-2.5 sm:p-2 transition cursor-pointer ${
                    isShuffle ? "text-violet-300" : "text-white/60 hover:text-white"
                  }`}
                >
                  <Shuffle size={19} className="sm:w-[18px] sm:h-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={playPrevious}
                  aria-label="Previous"
                  className="p-2.5 sm:p-2 text-white/85 hover:text-white transition cursor-pointer active:scale-95"
                >
                  <SkipBack size={24} className="sm:w-6 sm:h-6" fill="currentColor" />
                </button>
                <button
                  type="button"
                  onClick={() => togglePlayPause()}
                  aria-label={isPlaying ? "Pause" : "Play"}
                  className="w-13 h-13 sm:w-14 sm:h-14 [@media(max-height:520px)]:w-11 [@media(max-height:520px)]:h-11 rounded-full bg-white text-black hover:scale-105 active:scale-95 transition flex items-center justify-center cursor-pointer shadow-2xl shrink-0"
                >
                  {isPlaying ? (
                    <Pause size={22} className="sm:w-6 sm:h-6" fill="currentColor" />
                  ) : (
                    <Play size={22} className="sm:w-6 sm:h-6 translate-x-[1px]" fill="currentColor" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={playNext}
                  aria-label="Next"
                  className="p-2.5 sm:p-2 text-white/85 hover:text-white transition cursor-pointer active:scale-95"
                >
                  <SkipForward size={24} className="sm:w-6 sm:h-6" fill="currentColor" />
                </button>
                <button
                  type="button"
                  onClick={cycleRepeat}
                  aria-label="Repeat"
                  className={`p-2.5 sm:p-2 transition cursor-pointer ${
                    repeatMode !== "off"
                      ? "text-violet-300"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  <RepeatIcon size={19} className="sm:w-[18px] sm:h-[18px]" />
                </button>
              </div>

              <div className="hidden sm:flex [@media(max-height:520px)]:hidden items-center justify-end">
                <VolumeControl />
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
