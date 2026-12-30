import { useEffect, useState } from "react";
import { useAudio } from "@/context/AudioContext";
import { findActiveLyricIndex } from "@/utils/lyrics";
import { getSongId } from "@/utils/media";

/**
 * Tracks the active lyric line index against the real HTMLAudioElement timeline.
 * Only updates React state when the active index changes, keeping renders cheap.
 * Works accurately with Slowed+Reverb because audio.currentTime tracks song position.
 */
export function useLyricsSync({ songId, syncedLines, offsetSec = 0 }) {
  const { audioRef, currentSong, isPlaying } = useAudio();
  const hasSynced = Array.isArray(syncedLines) && syncedLines.length > 0;
  const isActiveTrack = Boolean(
    songId && getSongId(currentSong) === String(songId)
  );

  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    if (!hasSynced || !isActiveTrack) {
      setActiveIndex(-1);
      return;
    }

    let rafId = null;

    const update = () => {
      const el = audioRef?.current;
      if (!el) return;
      const adjustedTime = (el.currentTime || 0) + offsetSec;
      const nextIdx = findActiveLyricIndex(syncedLines, adjustedTime);
      setActiveIndex((prev) => (prev === nextIdx ? prev : nextIdx));
    };

    const tick = () => {
      update();
      rafId = requestAnimationFrame(tick);
    };

    update();

    const el = audioRef?.current;
    if (el) {
      el.addEventListener("timeupdate", update);
      el.addEventListener("seeked", update);
      el.addEventListener("loadedmetadata", update);
    }

    if (isPlaying) {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (el) {
        el.removeEventListener("timeupdate", update);
        el.removeEventListener("seeked", update);
        el.removeEventListener("loadedmetadata", update);
      }
    };
  }, [audioRef, hasSynced, isActiveTrack, isPlaying, offsetSec, syncedLines]);

  return { activeIndex, isActiveTrack, hasSynced };
}
