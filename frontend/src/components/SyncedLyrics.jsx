import { useEffect, useMemo, useRef, useState } from "react";
import { AlignLeft, Copy, Minus, Plus, RotateCcw, Radio } from "lucide-react";
import { useAudio } from "@/context/AudioContext";
import { useLyricsSync } from "@/hooks/useLyricsSync";
import { parseLrc, splitPlainLyrics } from "@/utils/lyrics";
import { copyToClipboard } from "@/utils/clipboard";
import { notify } from "@/utils/toast";

const MAX_PLAIN_LINES = 12;
const USER_SCROLL_PAUSE_MS = 4000;

export default function SyncedLyrics({ songId, lyricsData, isLoading = false }) {
  const { seekTo, isPlaying, togglePlayPause } = useAudio();
  const [showMore, setShowMore] = useState(false);
  const [offsetSec, setOffsetSec] = useState(0);

  const containerRef = useRef(null);
  const lineRefs = useRef([]);
  const userScrollUntilRef = useRef(0);

  const syncedLines = useMemo(
    () => parseLrc(lyricsData?.syncedLyrics),
    [lyricsData?.syncedLyrics]
  );

  const plainLines = useMemo(
    () => splitPlainLyrics(lyricsData?.lyrics),
    [lyricsData?.lyrics]
  );

  const { activeIndex, isActiveTrack, hasSynced } = useLyricsSync({
    songId,
    syncedLines,
    offsetSec,
  });

  // Reset per-song local UI state
  useEffect(() => {
    setShowMore(false);
    setOffsetSec(0);
    userScrollUntilRef.current = 0;
    lineRefs.current = [];
  }, [songId]);

  // Smoothly auto-scroll active synced line inside the container (never hijacks page scroll)
  useEffect(() => {
    if (!hasSynced || !isActiveTrack || activeIndex < 0) return;
    if (Date.now() < userScrollUntilRef.current) return;

    const container = containerRef.current;
    const activeEl = lineRefs.current[activeIndex];
    if (!container || !activeEl) return;

    const containerRect = container.getBoundingClientRect();
    const activeRect = activeEl.getBoundingClientRect();
    const targetTop =
      container.scrollTop +
      (activeRect.top - containerRect.top) -
      container.clientHeight * 0.36;

    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: "smooth",
    });
  }, [activeIndex, hasSynced, isActiveTrack]);

  const handleUserScroll = () => {
    userScrollUntilRef.current = Date.now() + USER_SCROLL_PAUSE_MS;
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

  const handleSeekLine = (lineTime) => {
    if (!isActiveTrack) return;
    userScrollUntilRef.current = 0;
    seekTo(Math.max(0, lineTime - offsetSec));
    if (!isPlaying) togglePlayPause(false);
  };

  const nudgeOffset = (delta) => {
    setOffsetSec((prev) => {
      const next = Math.round((prev + delta) * 10) / 10;
      return Math.max(-10, Math.min(10, next));
    });
  };

  if (isLoading) return null;

  if (lyricsData?.instrumental && !hasSynced && plainLines.length === 0) {
    return (
      <section className="px-4 sm:px-6 md:px-8 2xl:px-10 mt-2 max-w-3xl 2xl:max-w-4xl">
        <div className="rounded-2xl bg-white/[0.04] border border-white/[0.06] px-5 py-4 text-sm text-zinc-300">
          Instrumental track — no lyrics.
        </div>
      </section>
    );
  }

  if (!hasSynced && plainLines.length === 0) return null;

  const displayedPlain = showMore
    ? plainLines
    : plainLines.slice(0, MAX_PLAIN_LINES);

  return (
    <section className="px-4 sm:px-6 md:px-8 2xl:px-10 mt-2 max-w-3xl 2xl:max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
            <AlignLeft size={18} className="text-violet-400" />
            Lyrics
          </h2>
          {hasSynced && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-[11px] font-semibold text-emerald-300">
              <Radio size={11} className={isActiveTrack && isPlaying ? "animate-pulse" : ""} />
              Synced
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {hasSynced && isActiveTrack && (
            <div className="flex items-center rounded-full bg-white/[0.07] border border-white/[0.08] px-1 py-0.5 text-[11px] text-zinc-200">
              <button
                type="button"
                onClick={() => nudgeOffset(-0.5)}
                title="Show lyrics 0.5s later"
                aria-label="Delay lyrics by 0.5 seconds"
                className="p-1 rounded-full hover:bg-white/10 transition cursor-pointer"
              >
                <Minus size={11} />
              </button>
              <span className="min-w-[38px] text-center font-mono tabular-nums text-[11px] text-zinc-200">
                {offsetSec > 0 ? `+${offsetSec.toFixed(1)}s` : `${offsetSec.toFixed(1)}s`}
              </span>
              <button
                type="button"
                onClick={() => nudgeOffset(0.5)}
                title="Show lyrics 0.5s earlier"
                aria-label="Advance lyrics by 0.5 seconds"
                className="p-1 rounded-full hover:bg-white/10 transition cursor-pointer"
              >
                <Plus size={11} />
              </button>
              {offsetSec !== 0 && (
                <button
                  type="button"
                  onClick={() => setOffsetSec(0)}
                  title="Reset sync offset"
                  aria-label="Reset sync offset"
                  className="p-1 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white transition cursor-pointer"
                >
                  <RotateCcw size={10} />
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white transition cursor-pointer btn-press"
          >
            <Copy size={12} />
            Copy
          </button>
        </div>
      </div>

      {hasSynced ? (
        <div className="relative rounded-2xl bg-white/[0.03] border border-white/[0.06] overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-[#121212]/90 to-transparent z-10"
          />
          <div
            ref={containerRef}
            onWheel={handleUserScroll}
            onTouchMove={handleUserScroll}
            data-selectable="true"
            className="max-h-[420px] overflow-y-auto px-5 py-8 space-y-3 scrollbar-thin"
          >
            {syncedLines.map((line, i) => {
              const isActive = isActiveTrack && i === activeIndex;
              const isPast = isActiveTrack && activeIndex >= 0 && i < activeIndex;
              return (
                <button
                  key={`${line.time}-${i}`}
                  ref={(el) => {
                    lineRefs.current[i] = el;
                  }}
                  type="button"
                  onClick={() => handleSeekLine(line.time)}
                  disabled={!isActiveTrack}
                  className={`block w-full text-left origin-left transition-all duration-300 ease-out rounded-lg ${
                    isActiveTrack ? "cursor-pointer hover:text-white" : "cursor-default"
                  } ${
                    isActive
                      ? "text-xl md:text-2xl font-extrabold text-white scale-[1.015] drop-shadow-[0_0_16px_rgba(255,255,255,0.25)]"
                      : isPast
                      ? "text-base md:text-lg font-semibold text-zinc-400/55"
                      : isActiveTrack
                      ? "text-base md:text-lg font-semibold text-zinc-200/75"
                      : "text-base md:text-lg font-medium text-zinc-200/90"
                  }`}
                >
                  {line.text}
                </button>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#121212]/90 to-transparent z-10"
          />
        </div>
      ) : (
        <>
          <div
            data-selectable="true"
            className="space-y-1.5 text-base md:text-lg font-medium text-zinc-200/90 leading-relaxed"
          >
            {displayedPlain.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>

          {plainLines.length > MAX_PLAIN_LINES && (
            <button
              type="button"
              onClick={() => setShowMore((s) => !s)}
              className="mt-4 text-xs font-bold text-[#b3b3b3] hover:text-white transition cursor-pointer"
            >
              {showMore ? "Show less" : `Show more (${plainLines.length} lines)`}
            </button>
          )}
        </>
      )}

      {lyricsData?.copyright && (
        <p className="mt-3 text-[11px] text-zinc-500">{lyricsData.copyright}</p>
      )}
    </section>
  );
}
