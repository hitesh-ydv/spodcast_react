import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import {
  PictureInPicture2,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Heart,
  ExternalLink,
} from "lucide-react";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { useLyricsSync } from "@/hooks/useLyricsSync";
import { fetchSongLyrics, parseLrc } from "@/utils/lyrics";
import { extractDominantColor, DEFAULT_THEME } from "@/utils/extractColor";
import {
  formatDuration,
  getArtistNames,
  getImageUrl,
  getSongId,
  getSongTitle,
} from "@/utils/media";
import { notify } from "@/utils/toast";
import Tooltip from "./Tooltip";

const PIP_STYLES = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #0d0d12;
    color: #fff;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    user-select: none;
    -webkit-font-smoothing: antialiased;
  }
  .mp-root {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: clamp(4px, 2.5vh, 10px);
    padding: clamp(8px, 4vh, 16px) clamp(10px, 4vw, 18px) clamp(8px, 3vh, 14px);
    transition: background 450ms ease;
    overflow: hidden;
  }
  .mp-glow {
    position: absolute;
    inset: -40px -20px auto auto;
    width: clamp(120px, 50vw, 240px);
    height: clamp(120px, 50vw, 240px);
    border-radius: 999px;
    filter: blur(44px);
    opacity: 0.42;
    pointer-events: none;
  }
  .mp-top {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: clamp(8px, 3vw, 13px);
    min-width: 0;
    flex-shrink: 0;
  }
  .mp-art {
    width: clamp(42px, 16vw, 68px);
    height: clamp(42px, 16vw, 68px);
    border-radius: clamp(8px, 2.5vw, 12px);
    object-fit: cover;
    flex-shrink: 0;
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.5);
    border: 1px solid rgba(255, 255, 255, 0.14);
  }
  .mp-meta {
    flex: 1;
    min-width: 0;
  }
  .mp-title {
    font-size: clamp(12.5px, 3.8vw, 15.5px);
    font-weight: 700;
    color: #fff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    letter-spacing: -0.01em;
    line-height: 1.25;
  }
  .mp-artist {
    font-size: clamp(10.5px, 3vw, 12.5px);
    font-weight: 500;
    color: rgba(255, 255, 255, 0.68);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-top: 2px;
  }
  .mp-icon-btn {
    border: none;
    background: transparent;
    color: rgba(255, 255, 255, 0.76);
    width: clamp(26px, 8vw, 32px);
    height: clamp(26px, 8vw, 32px);
    border-radius: 999px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;
    transition: background 150ms ease, color 150ms ease, transform 120ms ease;
  }
  .mp-icon-btn:hover {
    background: rgba(255, 255, 255, 0.14);
    color: #fff;
  }
  .mp-icon-btn:active { transform: scale(0.92); }
  .mp-icon-btn.liked { color: #c4b5fd; }
  .mp-lyric-wrap {
    position: relative;
    z-index: 2;
    flex: 1;
    min-height: 0;
    display: flex;
    align-items: center;
    overflow: hidden;
  }
  .mp-lyric {
    font-size: clamp(11.5px, 3.4vw, 14px);
    font-weight: 700;
    color: rgba(255, 255, 255, 0.94);
    line-height: 1.3;
    width: 100%;
    display: -webkit-box;
    -webkit-line-clamp: 1;
    -webkit-box-orient: vertical;
    overflow: hidden;
    text-overflow: ellipsis;
    text-shadow: 0 2px 12px rgba(0, 0, 0, 0.45);
    animation: mpLyricIn 320ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .mp-lyric.muted {
    color: rgba(255, 255, 255, 0.42);
    font-weight: 500;
  }
  @keyframes mpLyricIn {
    from { opacity: 0; transform: translateY(5px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .mp-progress-row {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
    width: 100%;
  }
  .mp-time {
    font-size: 10.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: rgba(255, 255, 255, 0.72);
    min-width: 30px;
    flex-shrink: 0;
  }
  .mp-time.right { text-align: right; }
  .mp-bar {
    flex: 1;
    min-width: 40px;
    height: 16px;
    display: flex;
    align-items: center;
    cursor: pointer;
    border: none;
    background: transparent;
    padding: 0;
  }
  .mp-track {
    position: relative;
    display: block;
    width: 100%;
    height: 4px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.28);
  }
  .mp-fill {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #c4b5fd 0%, #ffffff 100%);
    transition: width 160ms linear;
  }
  .mp-thumb {
    position: absolute;
    top: 50%;
    width: 10px;
    height: 10px;
    border-radius: 999px;
    background: #fff;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5);
    transform: translate(-50%, -50%) scale(0);
    transition: transform 140ms ease, left 160ms linear;
    pointer-events: none;
  }
  .mp-bar:hover .mp-thumb {
    transform: translate(-50%, -50%) scale(1);
  }
  .mp-controls {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
  }
  .mp-transport {
    display: flex;
    align-items: center;
    gap: clamp(4px, 2.5vw, 10px);
    margin: 0 auto;
  }
  .mp-play {
    border: none;
    width: clamp(32px, 10vw, 38px);
    height: clamp(32px, 10vw, 38px);
    border-radius: 999px;
    background: #fff;
    color: #0b0b0f;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.42);
    transition: transform 120ms ease;
    flex-shrink: 0;
  }
  .mp-play:hover { transform: scale(1.06); }
  .mp-play:active { transform: scale(0.94); }
  .mp-spacer { width: clamp(26px, 8vw, 32px); flex-shrink: 0; }

  @media (max-height: 152px) {
    .mp-lyric-wrap { display: none; }
    .mp-root { gap: 6px; padding: 8px 12px; }
  }
  @media (min-height: 225px) {
    .mp-lyric { -webkit-line-clamp: 2; }
  }
  @media (max-width: 260px) {
    .mp-spacer, .mp-focus-btn { display: none; }
    .mp-time { font-size: 9.5px; min-width: 26px; }
  }
`;

function getPalette(rgb) {
  const [r, g, b] = Array.isArray(rgb) ? rgb : [88, 56, 148];
  const maxC = Math.max(r, g, b, 1);
  const scale = maxC > 120 ? 105 / maxC : 0.65;
  const dr = Math.max(16, Math.round(r * scale));
  const dg = Math.max(14, Math.round(g * scale));
  const db = Math.max(20, Math.round(b * scale));
  return {
    bg: `linear-gradient(155deg, rgb(${dr}, ${dg}, ${db}) 0%, rgb(${Math.max(
      10,
      Math.round(dr * 0.35)
    )}, ${Math.max(10, Math.round(dg * 0.35))}, ${Math.max(
      12,
      Math.round(db * 0.35)
    )}) 100%)`,
    glow: `rgb(${Math.min(255, r)}, ${Math.min(255, g)}, ${Math.min(255, b)})`,
  };
}

function MiniPlayerContent({ onFocusMain }) {
  const {
    currentSong,
    isPlaying,
    togglePlayPause,
    playNext,
    playPrevious,
    seekTo,
    audioRef,
  } = useAudio();
  const { isLiked, toggleLike } = useLibrary();

  const [rgb, setRgb] = useState(DEFAULT_THEME.rgb);
  const [progress, setProgress] = useState({ current: 0, duration: 0 });

  const songId = getSongId(currentSong);
  const title = getSongTitle(currentSong);
  const artist = getArtistNames(currentSong);
  const coverUrl = getImageUrl(currentSong?.image, 1);
  const liked = songId ? isLiked(songId) : false;

  // Reuse the shared React Query cache key ["lyrics", songId] (zero duplicate API calls)
  const lyricsQuery = useQuery({
    queryKey: ["lyrics", songId],
    queryFn: ({ signal }) => fetchSongLyrics(songId, currentSong, signal),
    enabled: Boolean(songId),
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

  useEffect(() => {
    if (!currentSong) return;
    let active = true;
    extractDominantColor(coverUrl).then((res) => {
      if (active && res?.rgb) setRgb(res.rgb);
    });
    return () => {
      active = false;
    };
  }, [songId, coverUrl, currentSong]);

  useEffect(() => {
    const update = () => {
      const el = audioRef?.current;
      if (!el) return;
      setProgress({
        current: el.currentTime || 0,
        duration: Number.isFinite(el.duration)
          ? el.duration
          : currentSong?.duration || 0,
      });
    };

    update();
    const el = audioRef?.current;
    if (el) {
      el.addEventListener("timeupdate", update);
      el.addEventListener("seeked", update);
      el.addEventListener("loadedmetadata", update);
    }
    return () => {
      if (el) {
        el.removeEventListener("timeupdate", update);
        el.removeEventListener("seeked", update);
        el.removeEventListener("loadedmetadata", update);
      }
    };
  }, [audioRef, songId, currentSong?.duration]);

  const palette = useMemo(() => getPalette(rgb), [rgb]);
  const pct =
    progress.duration > 0
      ? Math.min(100, Math.max(0, (progress.current / progress.duration) * 100))
      : 0;

  const activeLyric =
    hasSynced && activeIndex >= 0 ? syncedLines[activeIndex] : null;

  const handleScrub = (e) => {
    if (!progress.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekTo(ratio * progress.duration);
  };

  return (
    <div className="mp-root" style={{ background: palette.bg }}>
      <div className="mp-glow" style={{ background: palette.glow }} />

      <div className="mp-top">
        {coverUrl && <img src={coverUrl} alt={title} className="mp-art" />}
        <div className="mp-meta">
          <div className="mp-title">{title || "Spodcast"}</div>
          <div className="mp-artist">{artist}</div>
        </div>
        <button
          type="button"
          className={`mp-icon-btn ${liked ? "liked" : ""}`}
          onClick={() => currentSong && toggleLike(currentSong)}
          title={liked ? "Unlike" : "Like"}
          aria-label={liked ? "Unlike song" : "Like song"}
        >
          <Heart size={15} fill={liked ? "currentColor" : "none"} />
        </button>
      </div>

      <div className="mp-lyric-wrap">
        {activeLyric ? (
          <div key={`${activeIndex}-${activeLyric.time}`} className="mp-lyric">
            {activeLyric.text}
          </div>
        ) : hasSynced ? (
          <div className="mp-lyric muted">♪ ♪ ♪</div>
        ) : null}
      </div>

      <div className="mp-progress-row">
        <span className="mp-time right">{formatDuration(progress.current)}</span>
        <button
          type="button"
          className="mp-bar"
          onClick={handleScrub}
          aria-label="Seek audio"
        >
          <span className="mp-track">
            <span className="mp-fill" style={{ width: `${pct}%` }} />
            <span className="mp-thumb" style={{ left: `${pct}%` }} />
          </span>
        </button>
        <span className="mp-time">{formatDuration(progress.duration)}</span>
      </div>

      <div className="mp-controls">
        <span className="mp-spacer" />
        <div className="mp-transport">
          <button
            type="button"
            className="mp-icon-btn"
            onClick={playPrevious}
            title="Previous"
            aria-label="Previous track"
          >
            <SkipBack size={16} fill="currentColor" />
          </button>
          <button
            type="button"
            className="mp-play"
            onClick={() => togglePlayPause()}
            title={isPlaying ? "Pause" : "Play"}
            aria-label={isPlaying ? "Pause" : "Play"}
          >
            {isPlaying ? (
              <Pause size={16} fill="currentColor" />
            ) : (
              <Play size={16} fill="currentColor" style={{ marginLeft: 2 }} />
            )}
          </button>
          <button
            type="button"
            className="mp-icon-btn"
            onClick={playNext}
            title="Next"
            aria-label="Next track"
          >
            <SkipForward size={16} fill="currentColor" />
          </button>
        </div>
        <button
          type="button"
          className="mp-icon-btn mp-focus-btn"
          onClick={onFocusMain}
          title="Back to Spodcast"
          aria-label="Back to Spodcast"
        >
          <ExternalLink size={14} />
        </button>
      </div>
    </div>
  );
}

export default function MiniPlayerButton() {
  const { currentSong } = useAudio();
  const [pipContainer, setPipContainer] = useState(null);
  const pipWindowRef = useRef(null);

  const isSupported =
    typeof window !== "undefined" && "documentPictureInPicture" in window;

  useEffect(() => {
    return () => {
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        pipWindowRef.current.close();
      }
    };
  }, []);

  if (!currentSong || !isSupported) return null;

  const isOpen = Boolean(pipContainer);

  const toggleMiniPlayer = async () => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
      return;
    }

    try {
      const pipWin = await window.documentPictureInPicture.requestWindow({
        width: 360,
        height: 196,
      });
      pipWindowRef.current = pipWin;
      pipWin.document.title = "Spodcast Mini Player";

      const styleEl = pipWin.document.createElement("style");
      styleEl.textContent = PIP_STYLES;
      pipWin.document.head.appendChild(styleEl);

      const mount = pipWin.document.createElement("div");
      mount.style.width = "100%";
      mount.style.height = "100%";
      pipWin.document.body.appendChild(mount);

      pipWin.addEventListener("pagehide", () => {
        pipWindowRef.current = null;
        setPipContainer(null);
      });

      setPipContainer(mount);
    } catch {
      notify.error("Couldn't open Mini Player", { id: "mini-player" });
    }
  };

  return (
    <>
      <Tooltip content={isOpen ? "Close Mini Player" : "Mini Player (PiP)"}>
        <button
          type="button"
          onClick={toggleMiniPlayer}
          aria-label={isOpen ? "Close mini player" : "Open mini player"}
          className={`p-2 rounded-full transition cursor-pointer ${
            isOpen
              ? "text-violet-400 bg-violet-500/15"
              : "text-zinc-400 hover:text-white hover:bg-white/[0.08]"
          }`}
        >
          <PictureInPicture2 size={16} />
        </button>
      </Tooltip>

      {pipContainer &&
        createPortal(
          <MiniPlayerContent
            onFocusMain={() => {
              window.focus();
            }}
          />,
          pipContainer
        )}
    </>
  );
}
