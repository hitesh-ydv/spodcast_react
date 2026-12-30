import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  X,
  Copy,
  Minus,
  Plus,
  RotateCcw,
  Radio,
  Play,
  Pause,
  ArrowDownToLine,
} from "lucide-react";
import { useAudio } from "@/context/AudioContext";
import { useLyricsSync } from "@/hooks/useLyricsSync";
import { parseLrc, splitPlainLyrics } from "@/utils/lyrics";
import {
  formatDuration,
  getArtistList,
  getImageUrl,
  getSongTitle,
} from "@/utils/media";
import { copyToClipboard } from "@/utils/clipboard";
import { notify } from "@/utils/toast";

const USER_SCROLL_PAUSE_MS = 4500;
const EASE_OUT_EXPO = [0.22, 1, 0.36, 1];

function getBackdropPalette(rgb) {
  const [r, g, b] = Array.isArray(rgb) ? rgb : [76, 48, 120];
  const maxC = Math.max(r, g, b, 1);
  const scale = maxC > 130 ? 115 / maxC : 0.72;
  const dr = Math.max(18, Math.min(125, Math.round(r * scale)));
  const dg = Math.max(16, Math.min(115, Math.round(g * scale)));
  const db = Math.max(20, Math.min(130, Math.round(b * scale)));
  const gr = Math.min(255, Math.round(r * 0.9));
  const gg = Math.min(255, Math.round(g * 0.9));
  const gb = Math.min(255, Math.round(b * 0.9));
  return {
    bg: `rgb(${dr}, ${dg}, ${db})`,
    bgDark: `rgb(${Math.max(10, Math.round(dr * 0.45))}, ${Math.max(
      10,
      Math.round(dg * 0.45)
    )}, ${Math.max(12, Math.round(db * 0.45))})`,
    glow: `rgba(${gr}, ${gg}, ${gb}, 0.42)`,
  };
}

export default function SyncedLyricsModal({
  isOpen,
  onClose,
  song,
  songId,
  lyricsData,
  dominantRgb,
}) {
  const { audioRef, isPlaying, togglePlayPause, seekTo } = useAudio();
  const [offsetSec, setOffsetSec] = useState(0);
  const [userPausedScroll, setUserPausedScroll] = useState(false);
  const [progress, setProgress] = useState({ current: 0, duration: 0 });

  const containerRef = useRef(null);
  const lineRefs = useRef([]);
  const userScrollUntilRef = useRef(0);
  const pauseTimerRef = useRef(null);
  const scrollAnimRef = useRef(null);

  const effectiveSongId = songId || song?.id;
  const coverUrl = getImageUrl(song?.image, 1);
  const title = getSongTitle(song);
  const artistNames = useMemo(
    () =>
      getArtistList(song)
        .map((a) => a.name)
        .filter(Boolean)
        .join(", "),
    [song]
  );

  const syncedLines = useMemo(
    () => parseLrc(lyricsData?.syncedLyrics),
    [lyricsData?.syncedLyrics]
  );

  const plainLines = useMemo(
    () => splitPlainLyrics(lyricsData?.lyrics),
    [lyricsData?.lyrics]
  );

  const { activeIndex, isActiveTrack, hasSynced } = useLyricsSync({
    songId: isOpen ? effectiveSongId : null,
    syncedLines,
    offsetSec,
  });

  const palette = useMemo(() => getBackdropPalette(dominantRgb), [dominantRgb]);

  // Reset per-song offset & scroll state
  useEffect(() => {
    setOffsetSec(0);
    setUserPausedScroll(false);
    userScrollUntilRef.current = 0;
    lineRefs.current = [];
  }, [effectiveSongId]);

  // Lock body scroll & handle Escape key when open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      if (scrollAnimRef.current) cancelAnimationFrame(scrollAnimRef.current);
      if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
    };
  }, [isOpen, onClose]);

  // Live playback progress inside modal footer (only runs when open + active track)
  useEffect(() => {
    if (!isOpen || !isActiveTrack) return;

    const updateProgress = () => {
      const el = audioRef?.current;
      if (!el) return;
      setProgress({
        current: el.currentTime || 0,
        duration: Number.isFinite(el.duration) ? el.duration : song?.duration || 0,
      });
    };

    updateProgress();
    const el = audioRef?.current;
    if (el) {
      el.addEventListener("timeupdate", updateProgress);
      el.addEventListener("seeked", updateProgress);
      el.addEventListener("loadedmetadata", updateProgress);
    }

    return () => {
      if (el) {
        el.removeEventListener("timeupdate", updateProgress);
        el.removeEventListener("seeked", updateProgress);
        el.removeEventListener("loadedmetadata", updateProgress);
      }
    };
  }, [isOpen, isActiveTrack, audioRef, song?.duration]);

  // Silky custom eased auto-scroll centering the active line
  const scrollToActiveLine = (idx, instant = false) => {
    const container = containerRef.current;
    const activeEl = lineRefs.current[idx];
    if (!container || !activeEl) return;

    const containerRect = container.getBoundingClientRect();
    const activeRect = activeEl.getBoundingClientRect();
    const targetTop = Math.max(
      0,
      container.scrollTop +
        (activeRect.top - containerRect.top) -
        container.clientHeight * 0.4 +
        activeRect.height * 0.5
    );

    if (scrollAnimRef.current) cancelAnimationFrame(scrollAnimRef.current);

    if (instant) {
      container.scrollTop = targetTop;
      return;
    }

    const startTop = container.scrollTop;
    const distance = targetTop - startTop;
    if (Math.abs(distance) < 2) return;

    const durationMs = Math.min(560, Math.max(280, Math.abs(distance) * 0.9));
    const startTime = performance.now();

    const step = (now) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      // Cubic ease-out for calm, floating Spotify-like motion
      const eased = 1 - Math.pow(1 - t, 3);
      container.scrollTop = startTop + distance * eased;
      if (t < 1) {
        scrollAnimRef.current = requestAnimationFrame(step);
      } else {
        scrollAnimRef.current = null;
      }
    };

    scrollAnimRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    if (!isOpen || !hasSynced || !isActiveTrack || activeIndex < 0) return;
    if (Date.now() < userScrollUntilRef.current) return;
    scrollToActiveLine(activeIndex);
  }, [activeIndex, isOpen, hasSynced, isActiveTrack]);

  // Snap instantly to active line on modal open
  useEffect(() => {
    if (!isOpen || !hasSynced || !isActiveTrack || activeIndex < 0) return;
    const id = requestAnimationFrame(() => scrollToActiveLine(activeIndex, true));
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleUserScroll = () => {
    if (scrollAnimRef.current) {
      cancelAnimationFrame(scrollAnimRef.current);
      scrollAnimRef.current = null;
    }
    userScrollUntilRef.current = Date.now() + USER_SCROLL_PAUSE_MS;
    setUserPausedScroll(true);

    if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
    pauseTimerRef.current = setTimeout(() => {
      setUserPausedScroll(false);
    }, USER_SCROLL_PAUSE_MS);
  };

  const handleJumpToCurrent = () => {
    userScrollUntilRef.current = 0;
    setUserPausedScroll(false);
    if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
    if (activeIndex >= 0) scrollToActiveLine(activeIndex);
  };

  const handleSeekLine = (lineTime, idx) => {
    if (!isActiveTrack) return;
    userScrollUntilRef.current = 0;
    setUserPausedScroll(false);
    seekTo(Math.max(0, lineTime - offsetSec));
    if (!isPlaying) togglePlayPause(false);
    scrollToActiveLine(idx);
  };

  const handleProgressScrub = (e) => {
    if (!isActiveTrack || !progress.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekTo(ratio * progress.duration);
  };

  const nudgeOffset = (delta) => {
    setOffsetSec((prev) => {
      const next = Math.round((prev + delta) * 10) / 10;
      return Math.max(-10, Math.min(10, next));
    });
  };

  const handleCopy = async () => {
    const text = hasSynced
      ? syncedLines.map((l) => l.text).join("\n")
      : plainLines.join("\n");
    if (!text) return;
    const ok = await copyToClipboard(text);
    if (ok) notify.success("Lyrics copied", { id: "lyrics" });
    else notify.error("Couldn't copy lyrics", { id: "lyrics" });
  };

  const progressPct =
    progress.duration > 0
      ? Math.min(100, Math.max(0, (progress.current / progress.duration) * 100))
      : 0;

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="synced-lyrics-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
          onClick={onClose}
          className="fixed inset-0 z-[120] flex items-center justify-center p-0 sm:p-5 md:p-8 bg-black/75 backdrop-blur-xl"
        >
          <motion.div
            key="synced-lyrics-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Synced lyrics"
            initial={{ opacity: 0, scale: 0.94, y: 28 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 20 }}
            transition={{ duration: 0.42, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            style={{
              background: `linear-gradient(165deg, ${palette.bg} 0%, ${palette.bgDark} 100%)`,
            }}
            className="relative flex flex-col w-full h-full sm:h-[88vh] sm:max-w-3xl md:max-w-4xl sm:rounded-3xl overflow-hidden shadow-[0_32px_100px_rgba(0,0,0,0.65)] border-0 sm:border sm:border-white/15"
          >
            {/* Ambient radial cover glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[520px] h-[520px] rounded-full blur-3xl opacity-70"
              style={{
                background: `radial-gradient(circle, ${palette.glow} 0%, transparent 70%)`,
              }}
            />

            {/* Header */}
            <header className="relative z-20 flex items-center justify-between gap-3 px-5 sm:px-7 py-4 border-b border-white/[0.08] bg-black/15 backdrop-blur-md">
              <div className="flex items-center gap-3 min-w-0">
                {coverUrl && (
                  <img
                    src={coverUrl}
                    alt={title}
                    className="w-11 h-11 rounded-lg object-cover shrink-0 shadow-lg ring-1 ring-white/15"
                  />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-white truncate">
                      {title || "Lyrics"}
                    </h2>
                    {hasSynced && (
                      <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 text-[10px] font-semibold uppercase tracking-wider text-white shrink-0">
                        <Radio
                          size={10}
                          className={
                            isActiveTrack && isPlaying ? "animate-pulse" : ""
                          }
                        />
                        Synced
                      </span>
                    )}
                  </div>
                  {artistNames && (
                    <p className="text-xs sm:text-sm text-white/65 truncate">
                      {artistNames}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {hasSynced && isActiveTrack && (
                  <div className="hidden sm:flex items-center rounded-full bg-black/25 border border-white/15 px-1 py-0.5 text-[11px] text-white/90">
                    <button
                      type="button"
                      onClick={() => nudgeOffset(-0.5)}
                      title="Show lyrics 0.5s later"
                      aria-label="Delay lyrics by 0.5 seconds"
                      className="p-1.5 rounded-full hover:bg-white/15 transition cursor-pointer"
                    >
                      <Minus size={11} />
                    </button>
                    <span className="min-w-[42px] text-center font-mono tabular-nums text-[11px]">
                      {offsetSec > 0
                        ? `+${offsetSec.toFixed(1)}s`
                        : `${offsetSec.toFixed(1)}s`}
                    </span>
                    <button
                      type="button"
                      onClick={() => nudgeOffset(0.5)}
                      title="Show lyrics 0.5s earlier"
                      aria-label="Advance lyrics by 0.5 seconds"
                      className="p-1.5 rounded-full hover:bg-white/15 transition cursor-pointer"
                    >
                      <Plus size={11} />
                    </button>
                    {offsetSec !== 0 && (
                      <button
                        type="button"
                        onClick={() => setOffsetSec(0)}
                        title="Reset sync offset"
                        aria-label="Reset sync offset"
                        className="p-1.5 rounded-full hover:bg-white/15 text-white/70 hover:text-white transition cursor-pointer"
                      >
                        <RotateCcw size={10} />
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCopy}
                  title="Copy lyrics"
                  aria-label="Copy lyrics"
                  className="w-9 h-9 rounded-full flex items-center justify-center bg-black/25 hover:bg-white/15 text-white/85 hover:text-white transition cursor-pointer"
                >
                  <Copy size={15} />
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  title="Close"
                  aria-label="Close synced lyrics"
                  className="w-9 h-9 rounded-full flex items-center justify-center bg-black/25 hover:bg-white/20 text-white transition cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </header>

            {/* Lyrics Stage */}
            <div className="relative flex-1 min-h-0">
              {/* Top & bottom soft fades */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-16 z-10"
                style={{
                  background: `linear-gradient(180deg, ${palette.bg} 0%, transparent 100%)`,
                }}
              />
              <div
                ref={containerRef}
                onWheel={handleUserScroll}
                onTouchMove={handleUserScroll}
                data-selectable="true"
                className="h-full overflow-y-auto px-6 sm:px-10 md:px-14 py-20 sm:py-28 space-y-5 sm:space-y-6 scrollbar-none"
              >
                {hasSynced ? (
                  syncedLines.map((line, i) => {
                    const isActive = isActiveTrack && i === activeIndex;
                    const distance =
                      isActiveTrack && activeIndex >= 0
                        ? Math.abs(i - activeIndex)
                        : 1;
                    const isPast =
                      isActiveTrack && activeIndex >= 0 && i < activeIndex;

                    const targetOpacity = !isActiveTrack
                      ? 0.85
                      : isActive
                      ? 1
                      : distance === 1
                      ? isPast
                        ? 0.48
                        : 0.68
                      : isPast
                      ? 0.28
                      : 0.42;

                    const targetBlur = !isActiveTrack
                      ? "blur(0px)"
                      : isActive
                      ? "blur(0px)"
                      : distance === 1
                      ? "blur(0.6px)"
                      : "blur(1.4px)";

                    return (
                      <motion.button
                        key={`${line.time}-${i}`}
                        ref={(el) => {
                          lineRefs.current[i] = el;
                        }}
                        type="button"
                        onClick={() => handleSeekLine(line.time, i)}
                        disabled={!isActiveTrack}
                        initial={false}
                        animate={{
                          opacity: targetOpacity,
                          scale: isActive ? 1.025 : 1,
                          y: !isActiveTrack
                            ? 0
                            : isActive
                            ? 0
                            : isPast
                            ? -4
                            : 4,
                          filter: targetBlur,
                        }}
                        whileHover={
                          isActiveTrack
                            ? { opacity: 1, filter: "blur(0px)" }
                            : undefined
                        }
                        transition={{ duration: 0.46, ease: EASE_OUT_EXPO }}
                        style={{
                          textShadow: isActive
                            ? "0 4px 28px rgba(255,255,255,0.28)"
                            : "none",
                        }}
                        className={`block w-full text-left origin-left rounded-xl px-1 leading-[1.24] tracking-tight ${
                          isActiveTrack ? "cursor-pointer" : "cursor-default"
                        } ${
                          isActive
                            ? "text-2xl sm:text-3xl md:text-[38px] font-black text-white"
                            : "text-xl sm:text-2xl md:text-[30px] font-bold text-white"
                        }`}
                      >
                        {line.text}
                      </motion.button>
                    );
                  })
                ) : plainLines.length > 0 ? (
                  plainLines.map((line, i) => (
                    <p
                      key={i}
                      className="text-xl sm:text-2xl md:text-[28px] font-bold text-white/90 leading-[1.35] tracking-tight"
                    >
                      {line}
                    </p>
                  ))
                ) : (
                  <p className="text-center text-white/65 text-lg font-medium py-16">
                    {lyricsData?.instrumental
                      ? "Instrumental track — no lyrics."
                      : "Lyrics not available for this track."}
                  </p>
                )}
              </div>

              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-20 z-10"
                style={{
                  background: `linear-gradient(0deg, ${palette.bgDark} 0%, transparent 100%)`,
                }}
              />

              {/* Resume auto-scroll pill */}
              <AnimatePresence>
                {hasSynced && isActiveTrack && userPausedScroll && (
                  <motion.button
                    key="resume-sync"
                    type="button"
                    initial={{ opacity: 0, y: 12, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.94 }}
                    transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
                    onClick={handleJumpToCurrent}
                    className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-black text-xs font-bold shadow-xl hover:scale-105 transition cursor-pointer"
                  >
                    <ArrowDownToLine size={13} />
                    Resume sync
                  </motion.button>
                )}
              </AnimatePresence>
            </div>

            {/* Compact Playback Footer */}
            {isActiveTrack && (
              <footer className="relative z-20 px-5 sm:px-8 py-4 border-t border-white/[0.08] bg-black/20 backdrop-blur-md">
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => togglePlayPause(false)}
                    aria-label={isPlaying ? "Pause" : "Play"}
                    className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 active:scale-95 transition shrink-0 cursor-pointer shadow-lg"
                  >
                    {isPlaying ? (
                      <Pause size={18} fill="currentColor" />
                    ) : (
                      <Play size={18} fill="currentColor" className="ml-0.5" />
                    )}
                  </button>

                  <div className="flex-1 flex items-center gap-3 min-w-0">
                    <span className="text-[11px] font-mono tabular-nums text-white/70 w-9 text-right shrink-0">
                      {formatDuration(progress.current)}
                    </span>
                    <button
                      type="button"
                      onClick={handleProgressScrub}
                      aria-label="Seek audio"
                      className="group relative flex-1 h-5 flex items-center cursor-pointer"
                    >
                      <span className="w-full h-1 rounded-full bg-white/25 overflow-hidden">
                        <span
                          className="block h-full bg-white rounded-full transition-[width] duration-100"
                          style={{ width: `${progressPct}%` }}
                        />
                      </span>
                    </button>
                    <span className="text-[11px] font-mono tabular-nums text-white/70 w-9 shrink-0">
                      {formatDuration(progress.duration)}
                    </span>
                  </div>
                </div>
              </footer>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
