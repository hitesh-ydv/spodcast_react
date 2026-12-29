import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useOffline } from "../context/OfflineProvider";
import { useSettings } from "../context/SettingsContext";
import { getArtistNames, getImageUrl, getSongId } from "../utils/media";
import {
  EQ_PRESETS,
  audioEngine,
  loadAudioPrefs,
  saveAudioPrefs,
} from "../utils/audioEngine";
import { notify } from "@/utils/toast";

const API_URL = import.meta.env.VITE_API_URL;
const API_URL2 = import.meta.env.VITE_API_URL2;
const SLEEP_FADE_SEC = 5;

const AudioContext = createContext();

function pickStreamUrl(songObj, streamQuality) {
  const urls = songObj?.downloadUrl || [];
  const preferredIdx =
    streamQuality === "96"
      ? 2
      : streamQuality === "160"
      ? 3
      : streamQuality === "auto"
      ? navigator.connection?.effectiveType?.includes("2g") ||
        navigator.connection?.effectiveType === "3g"
        ? 2
        : 4
      : 4;
  return (
    urls[preferredIdx]?.url ||
    urls[4]?.url ||
    urls[3]?.url ||
    urls[2]?.url ||
    urls[0]?.url ||
    ""
  );
}

export const AudioProvider = ({ children }) => {
  const { triggerSlowNetwork } = useOffline();
  const { settings, updateSetting } = useSettings();

  const initialPrefs = useMemo(() => loadAudioPrefs(), []);

  const [currentSong, setCurrentSong] = useState(null);
  const [audioUrl, setAudioUrl] = useState("");
  const [activeDeck, setActiveDeck] = useState("A"); // "A" | "B"
  const [isPlaying, setIsPlaying] = useState(false);
  const [playlistSongs, setPlaylistSongs] = useState([]);
  const [canvasUrl, setCanvasUrl] = useState("");
  const [isBuffering, setIsBuffering] = useState(false);
  const [activeCollectionKey, setActiveCollectionKey] = useState(null);
  const [loadingCollectionKey, setLoadingCollectionKey] = useState(null);

  const [isMuted, setIsMuted] = useState(false);
  const [rightPanelTab, setRightPanelTab] = useState("now-playing"); // "now-playing" | "queue"
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);

  // Audio Lab state (100% browser-side, persisted in localStorage)
  const [eqEnabled, setEqEnabled] = useState(initialPrefs.eqEnabled);
  const [eqPreset, setEqPreset] = useState(initialPrefs.eqPreset);
  const [eqGains, setEqGains] = useState(initialPrefs.eqGains);
  const [crossfadeSec, setCrossfadeSec] = useState(initialPrefs.crossfadeSec);
  const [visualizerEnabled, setVisualizerEnabled] = useState(
    initialPrefs.visualizerEnabled
  );
  const [isAudioLabOpen, setIsAudioLabOpen] = useState(false);
  const [audioLabTab, setAudioLabTab] = useState("eq");
  const [sleepTimer, setSleepTimer] = useState({
    mode: null, // null | "time" | "track"
    endsAt: null,
    minutes: null,
  });

  const isShuffle = Boolean(settings.shuffle);
  const repeatMode = settings.repeatMode || "off";
  const volume = Number.isFinite(Number(settings.volume))
    ? Number(settings.volume)
    : 85;
  const rightPanelOpen =
    settings.rightPanelOpen === undefined ? true : Boolean(settings.rightPanelOpen);

  // Dual permanent <audio> decks
  const deckARef = useRef(null);
  const deckBRef = useRef(null);
  const audioRef = useRef(null); // always points to active deck
  const activeDeckRef = useRef("A");

  const syncHandlerRef = useRef(null);
  const isRoomActiveRef = useRef(false);
  const playAbortRef = useRef(null);
  const lastVolumeRef = useRef(volume || 85);

  // Crossfade refs
  const isCrossfadingRef = useRef(false);
  const crossfadeCleanupRef = useRef(null);
  const prefetchRef = useRef({ songId: null, songObj: null, url: "" });
  const prefetchInFlightRef = useRef(null);

  // Sleep timer refs
  const sleepTimerRef = useRef(sleepTimer);
  const sleepFadeTimeoutRef = useRef(null);
  const sleepEndTimeoutRef = useRef(null);
  const sleepTrackFadingRef = useRef(false);

  // Keep latest values accessible inside event listeners without re-binding churn
  const stateRef = useRef({
    currentSong,
    playlistSongs,
    isShuffle,
    repeatMode,
    crossfadeSec,
    streamQuality: settings.streamQuality,
    volume,
    isMuted,
    eqEnabled,
    eqGains,
  });

  useEffect(() => {
    stateRef.current = {
      currentSong,
      playlistSongs,
      isShuffle,
      repeatMode,
      crossfadeSec,
      streamQuality: settings.streamQuality,
      volume,
      isMuted,
      eqEnabled,
      eqGains,
    };
  }, [
    currentSong,
    playlistSongs,
    isShuffle,
    repeatMode,
    crossfadeSec,
    settings.streamQuality,
    volume,
    isMuted,
    eqEnabled,
    eqGains,
  ]);

  useEffect(() => {
    sleepTimerRef.current = sleepTimer;
  }, [sleepTimer]);

  const getDeckEl = useCallback(
    (deck) => (deck === "B" ? deckBRef.current : deckARef.current),
    []
  );

  const getTargetVolume01 = useCallback(() => {
    const s = stateRef.current;
    return s.isMuted ? 0 : Math.max(0, Math.min(1, s.volume / 100));
  }, []);

  const ensureEngineReady = useCallback(() => {
    const a = deckARef.current;
    const b = deckBRef.current;
    if (!a || !b) return false;

    const ok = audioEngine.init(a, b);
    if (ok) {
      audioEngine.resume();
      // With Web Audio active, keep raw HTMLAudioElement volume at 1 and drive volume via masterGain
      a.volume = 1;
      b.volume = 1;
      audioEngine.setActiveDeckImmediate(activeDeckRef.current);
      audioEngine.setEqGains(stateRef.current.eqGains, stateRef.current.eqEnabled);
      audioEngine.setMasterVolume(getTargetVolume01());
    }
    return ok;
  }, [getTargetVolume01]);

  // Keep audioRef pointing to whichever deck is active
  useEffect(() => {
    activeDeckRef.current = activeDeck;
    audioRef.current = getDeckEl(activeDeck);
  }, [activeDeck, getDeckEl]);

  // Persist Audio Lab preferences
  useEffect(() => {
    saveAudioPrefs({
      eqEnabled,
      eqPreset,
      eqGains,
      crossfadeSec,
      visualizerEnabled,
    });
  }, [eqEnabled, eqPreset, eqGains, crossfadeSec, visualizerEnabled]);

  // Apply EQ changes smoothly in real time
  useEffect(() => {
    if (audioEngine.ready) {
      audioEngine.setEqGains(eqGains, eqEnabled);
    }
  }, [eqGains, eqEnabled]);

  // Apply volume/mute changes cleanly through masterGain (or fallback HTMLAudioElement.volume)
  useEffect(() => {
    const vol01 = isMuted ? 0 : Math.max(0, Math.min(1, volume / 100));
    if (audioEngine.ready) {
      // Avoid abruptly canceling an active sleep fade-out
      if (!sleepTrackFadingRef.current) {
        audioEngine.setMasterVolume(vol01);
      }
    } else {
      const el = getDeckEl(activeDeckRef.current);
      if (el) el.volume = vol01;
    }
  }, [volume, isMuted, getDeckEl]);

  const registerSyncHandler = useCallback((handler) => {
    syncHandlerRef.current = handler;
  }, []);

  const setRoomActive = useCallback((active) => {
    isRoomActiveRef.current = Boolean(active);
  }, []);

  const setVolume = useCallback(
    (next) => {
      const clamped = Math.max(0, Math.min(100, Math.round(Number(next) || 0)));
      updateSetting("volume", clamped);
      if (clamped > 0) {
        lastVolumeRef.current = clamped;
        setIsMuted(false);
      } else {
        setIsMuted(true);
      }
    },
    [updateSetting]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      if (prev && volume === 0) {
        updateSetting("volume", lastVolumeRef.current || 80);
      }
      return !prev;
    });
  }, [volume, updateSetting]);

  const setRightPanelOpen = useCallback(
    (next) => {
      const value =
        typeof next === "function" ? next(rightPanelOpen) : Boolean(next);
      updateSetting("rightPanelOpen", value);
    },
    [rightPanelOpen, updateSetting]
  );

  // EQ actions
  const applyEqPreset = useCallback((presetKey) => {
    const preset = EQ_PRESETS[presetKey];
    if (!preset) return;
    setEqPreset(presetKey);
    setEqGains([...preset.gains]);
    setEqEnabled(presetKey !== "flat");
  }, []);

  const setEqBandGain = useCallback((index, value) => {
    const clamped = Math.max(-12, Math.min(12, Number(value) || 0));
    setEqPreset("custom");
    setEqGains((prev) => {
      const next = [...prev];
      next[index] = clamped;
      return next;
    });
  }, []);

  const resetEq = useCallback(() => {
    setEqPreset("flat");
    setEqGains([0, 0, 0, 0, 0]);
    setEqEnabled(false);
  }, []);

  const openAudioLab = useCallback((tab = "eq") => {
    setAudioLabTab(tab);
    setIsAudioLabOpen(true);
  }, []);

  const closeAudioLab = useCallback(() => {
    setIsAudioLabOpen(false);
  }, []);

  const clearSleepTimeouts = useCallback(() => {
    if (sleepFadeTimeoutRef.current) {
      clearTimeout(sleepFadeTimeoutRef.current);
      sleepFadeTimeoutRef.current = null;
    }
    if (sleepEndTimeoutRef.current) {
      clearTimeout(sleepEndTimeoutRef.current);
      sleepEndTimeoutRef.current = null;
    }
    sleepTrackFadingRef.current = false;
  }, []);

  const cancelSleepTimer = useCallback(
    (silent = false) => {
      clearSleepTimeouts();
      if (audioEngine.ready) {
        audioEngine.cancelMasterFade(getTargetVolume01());
      } else {
        const el = getDeckEl(activeDeckRef.current);
        if (el) el.volume = getTargetVolume01();
      }
      setSleepTimer({ mode: null, endsAt: null, minutes: null });
      if (!silent) notify.info("Sleep timer canceled", { id: "sleep-timer" });
    },
    [clearSleepTimeouts, getTargetVolume01, getDeckEl]
  );

  const finalizeSleepStop = useCallback(() => {
    clearSleepTimeouts();
    const a = deckARef.current;
    const b = deckBRef.current;
    if (crossfadeCleanupRef.current) {
      clearTimeout(crossfadeCleanupRef.current);
      crossfadeCleanupRef.current = null;
    }
    isCrossfadingRef.current = false;
    a?.pause();
    b?.pause();
    setIsPlaying(false);
    setSleepTimer({ mode: null, endsAt: null, minutes: null });

    // Restore master gain immediately so next Play starts at normal volume
    if (audioEngine.ready) {
      audioEngine.cancelMasterFade(getTargetVolume01());
      audioEngine.setActiveDeckImmediate(activeDeckRef.current);
    } else if (audioRef.current) {
      audioRef.current.volume = getTargetVolume01();
    }
    notify.info("Sleep timer paused playback", { id: "sleep-timer" });
  }, [clearSleepTimeouts, getTargetVolume01]);

  const startSleepTimer = useCallback(
    (option) => {
      clearSleepTimeouts();
      if (audioEngine.ready) {
        audioEngine.cancelMasterFade(getTargetVolume01());
      }

      if (option === "track") {
        setSleepTimer({ mode: "track", endsAt: null, minutes: null });
        notify.success("Sleep timer set for end of track", {
          id: "sleep-timer",
          icon: "🌙",
        });
        return;
      }

      const minutes = Number(option);
      if (!Number.isFinite(minutes) || minutes <= 0) return;
      const durationMs = minutes * 60 * 1000;
      const endsAt = Date.now() + durationMs;

      setSleepTimer({ mode: "time", endsAt, minutes });

      const fadeDelayMs = Math.max(0, durationMs - SLEEP_FADE_SEC * 1000);
      sleepFadeTimeoutRef.current = setTimeout(() => {
        sleepTrackFadingRef.current = true;
        if (audioEngine.ready) {
          audioEngine.fadeMasterTo(0, SLEEP_FADE_SEC);
        }
      }, fadeDelayMs);

      sleepEndTimeoutRef.current = setTimeout(() => {
        finalizeSleepStop();
      }, durationMs);

      notify.success(`Sleep timer set for ${minutes} min`, {
        id: "sleep-timer",
        icon: "🌙",
      });
    },
    [clearSleepTimeouts, getTargetVolume01, finalizeSleepStop]
  );

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      clearSleepTimeouts();
      if (crossfadeCleanupRef.current) clearTimeout(crossfadeCleanupRef.current);
    };
  }, [clearSleepTimeouts]);

  const cancelActiveCrossfade = useCallback(() => {
    if (crossfadeCleanupRef.current) {
      clearTimeout(crossfadeCleanupRef.current);
      crossfadeCleanupRef.current = null;
    }
    if (!isCrossfadingRef.current) return;
    isCrossfadingRef.current = false;
    const inactiveDeck = activeDeckRef.current === "A" ? "B" : "A";
    const inactiveEl = getDeckEl(inactiveDeck);
    if (inactiveEl) {
      inactiveEl.pause();
      inactiveEl.currentTime = 0;
    }
    if (audioEngine.ready) {
      audioEngine.setActiveDeckImmediate(activeDeckRef.current);
    }
  }, [getDeckEl]);

  const resolveSongStream = useCallback(async (songId, signal) => {
    const res = await fetch(`${API_URL}/api/songs/${songId}`, {
      headers: {
        Authorization: `Bearer ${sessionStorage.getItem("token")}`,
      },
      signal,
    });
    const data = await res.json();
    const songObj = data?.data?.[0];
    const url = pickStreamUrl(songObj, stateRef.current.streamQuality);
    if (!songObj || !url) {
      throw new Error("No audio URL found");
    }
    return { songObj, url };
  }, []);

  const persistLastPlayed = useCallback((songId) => {
    const userToken = localStorage.getItem("token");
    if (!userToken || !songId) return;
    fetch(`${API_URL2}/api/last-played`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${userToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ songId }),
    }).catch(() => {});
  }, []);

  const pickNextTrack = useCallback(() => {
    const { playlistSongs: list, currentSong: curr, isShuffle: shuf, repeatMode: rep } =
      stateRef.current;
    if (!list?.length || !curr) return null;

    const currentId = getSongId(curr);
    const currentIndex = list.findIndex((s) => getSongId(s) === currentId);

    if (shuf && list.length > 1) {
      let randomIndex = currentIndex;
      while (randomIndex === currentIndex) {
        randomIndex = Math.floor(Math.random() * list.length);
      }
      return list[randomIndex];
    }

    const nextIndex = currentIndex + 1;
    if (nextIndex < list.length) return list[nextIndex];
    if (rep === "all" && list.length > 0) return list[0];
    return null;
  }, []);

  const prefetchNextSong = useCallback(
    async (song) => {
      const nextId = getSongId(song);
      if (!nextId) return;
      if (
        prefetchRef.current.songId === nextId &&
        prefetchRef.current.url
      ) {
        return;
      }
      if (prefetchInFlightRef.current === nextId) return;

      prefetchInFlightRef.current = nextId;
      try {
        const { songObj, url } = await resolveSongStream(nextId);
        if (prefetchInFlightRef.current !== nextId) return;
        prefetchRef.current = { songId: nextId, songObj, url };

        // Warm up the inactive deck's network buffer silently
        const inactiveEl = getDeckEl(activeDeckRef.current === "A" ? "B" : "A");
        if (inactiveEl && !isCrossfadingRef.current && inactiveEl.src !== url) {
          inactiveEl.src = url;
          inactiveEl.preload = "auto";
          inactiveEl.load();
        }
      } catch {
        // Ignore silent prefetch errors; normal switch handles fallback
      } finally {
        if (prefetchInFlightRef.current === nextId) {
          prefetchInFlightRef.current = null;
        }
      }
    },
    [resolveSongStream, getDeckEl]
  );

  const playSong = useCallback(
    async (
      songId,
      playlist = null,
      autoPlay = true,
      isRemote = false,
      startTime = 0
    ) => {
      const normalizedId = String(songId || "");
      if (!normalizedId) return;

      const shouldAutoPlay = Boolean(autoPlay);
      let slowTimer;

      try {
        if (shouldAutoPlay) {
          ensureEngineReady();
        }
        cancelActiveCrossfade();
        prefetchRef.current = { songId: null, songObj: null, url: "" };

        if (Array.isArray(playlist) && playlist.length > 0) {
          setPlaylistSongs(playlist);
        }
        if (!isRemote && playlist === null) {
          setActiveCollectionKey(null);
        }

        if (!isRemote && syncHandlerRef.current?.onPlay) {
          syncHandlerRef.current.onPlay(
            normalizedId,
            Array.isArray(playlist) && playlist.length > 0 ? playlist : []
          );
        }

        const activeEl = getDeckEl(activeDeckRef.current);

        // Same song shortcut
        if (String(stateRef.current.currentSong?.id) === normalizedId && activeEl) {
          if (typeof startTime === "number" && startTime >= 0) {
            activeEl.currentTime = startTime;
          }
          if (shouldAutoPlay) {
            activeEl
              .play()
              .then(() => setIsPlaying(true))
              .catch(() => {});
          }
          return;
        }

        if (playAbortRef.current) {
          playAbortRef.current.abort();
        }
        const controller = new AbortController();
        playAbortRef.current = controller;

        setIsBuffering(true);
        slowTimer = setTimeout(() => triggerSlowNetwork(), 5500);

        const { songObj, url } = await resolveSongStream(
          normalizedId,
          controller.signal
        );
        clearTimeout(slowTimer);

        const targetEl = getDeckEl(activeDeckRef.current);
        if (!targetEl) return;

        audioRef.current = targetEl;
        targetEl.src = url;
        targetEl.currentTime = Number(startTime) || 0;
        if (!audioEngine.ready) {
          targetEl.volume = getTargetVolume01();
        } else {
          targetEl.volume = 1;
          audioEngine.setActiveDeckImmediate(activeDeckRef.current);
        }

        setAudioUrl(url);
        setCurrentSong(songObj);

        if (shouldAutoPlay) {
          targetEl
            .play()
            .then(() => {
              setIsPlaying(true);
              setIsBuffering(false);
            })
            .catch(() => {
              setIsPlaying(false);
              setIsBuffering(false);
            });
        } else {
          setIsPlaying(false);
          setIsBuffering(false);
        }

        persistLastPlayed(songObj.id);
      } catch (err) {
        clearTimeout(slowTimer);
        if (err?.name !== "AbortError") {
          setIsBuffering(false);
          triggerSlowNetwork();
        }
      }
    },
    [
      ensureEngineReady,
      cancelActiveCrossfade,
      getDeckEl,
      triggerSlowNetwork,
      resolveSongStream,
      getTargetVolume01,
      persistLastPlayed,
    ]
  );

  // Trigger equal-power crossfade from active deck -> inactive deck
  const triggerCrossfade = useCallback(
    async (prefetched, fadeSeconds) => {
      if (isCrossfadingRef.current || !prefetched?.url || !prefetched?.songObj) {
        return false;
      }
      if (!audioEngine.ready) return false;

      const fromDeck = activeDeckRef.current;
      const toDeck = fromDeck === "A" ? "B" : "A";
      const fromEl = getDeckEl(fromDeck);
      const toEl = getDeckEl(toDeck);
      if (!fromEl || !toEl) return false;

      isCrossfadingRef.current = true;

      if (toEl.src !== prefetched.url) {
        toEl.src = prefetched.url;
      }
      toEl.currentTime = 0;
      toEl.volume = 1;

      try {
        await toEl.play();
      } catch {
        // Autoplay restriction on secondary deck: abort crossfade gracefully
        isCrossfadingRef.current = false;
        return false;
      }

      audioEngine.resume();
      audioEngine.rampEqualPowerCrossfade(fromDeck, toDeck, fadeSeconds);

      activeDeckRef.current = toDeck;
      audioRef.current = toEl;
      setActiveDeck(toDeck);
      setCurrentSong(prefetched.songObj);
      setAudioUrl(prefetched.url);
      setIsPlaying(true);
      setIsBuffering(false);
      prefetchRef.current = { songId: null, songObj: null, url: "" };

      persistLastPlayed(prefetched.songObj.id);

      if (crossfadeCleanupRef.current) clearTimeout(crossfadeCleanupRef.current);
      crossfadeCleanupRef.current = setTimeout(() => {
        fromEl.pause();
        fromEl.currentTime = 0;
        audioEngine.setActiveDeckImmediate(toDeck);
        isCrossfadingRef.current = false;
        crossfadeCleanupRef.current = null;
      }, fadeSeconds * 1000 + 100);

      return true;
    },
    [getDeckEl, persistLastPlayed]
  );

  // Restore last played song once on mount
  useEffect(() => {
    const userToken = localStorage.getItem("token");
    if (!userToken) return;

    fetch(`${API_URL2}/api/last-played`, {
      headers: { Authorization: `Bearer ${userToken}` },
    })
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && data.data?.song_id) {
          playSong(data.data.song_id, [], false);
        }
      })
      .catch(() => {});
  }, []);

  // Optional Canvas loop lookup
  useEffect(() => {
    setCanvasUrl("");
    if (!settings.showCanvas) return;
    const primaryArtist = currentSong?.artists?.primary?.[0]?.name;
    if (!currentSong?.name || !primaryArtist) return;

    const token =
      import.meta.env.VITE_PAXSENIX_TOKEN ||
      "sk-paxsenix-4-JKEqHQQzxDQv_gKvs1SFpePsIMwO-62NQK-WiIAiZ1rbVq";
    if (!token) return;

    const controller = new AbortController();

    const fetchCanvas = async () => {
      try {
        const searchRes = await fetch(
          `https://api.paxsenix.org/spotify/search?q=${encodeURIComponent(
            `${currentSong.name} ${primaryArtist}`
          )}&type=track&limit=1`,
          {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
          }
        );
        const searchData = await searchRes.json();
        const trackId = searchData?.tracks?.items?.[0]?.id;
        if (!trackId) return;

        const canvasRes = await fetch(
          `https://api.paxsenix.org/spotify/canvas?id=${encodeURIComponent(trackId)}`,
          {
            headers: { Accept: "*/*", Authorization: `Bearer ${token}` },
            signal: controller.signal,
          }
        );
        const canvasData = await canvasRes.json();
        const url = canvasData?.data?.canvasesList?.[0]?.canvasUrl;
        if (!url || url.toLowerCase().includes("image")) return;

        setCanvasUrl(url);
      } catch {
        // Silently ignore aborted or unavailable canvas loops
      }
    };

    fetchCanvas();
    return () => controller.abort();
  }, [currentSong?.id, settings.showCanvas]);

  // Update browser tab title
  useEffect(() => {
    if (currentSong?.name) {
      document.title = `${currentSong.name} · ${getArtistNames(currentSong)}`;
    } else {
      document.title = "Spodcast";
    }
  }, [currentSong]);

  const togglePlayPause = useCallback(
    (isRemote = false) => {
      const audio = getDeckEl(activeDeckRef.current);
      if (!audio) return;

      if (!audio.paused) {
        audio.pause();
        if (isCrossfadingRef.current) {
          cancelActiveCrossfade();
        }
        setIsPlaying(false);
        if (!isRemote && syncHandlerRef.current?.onPause) {
          syncHandlerRef.current.onPause(audio.currentTime);
        }
      } else {
        ensureEngineReady();
        audio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => {});
        if (!isRemote && syncHandlerRef.current?.onResume) {
          syncHandlerRef.current.onResume(audio.currentTime);
        }
      }
    },
    [getDeckEl, cancelActiveCrossfade, ensureEngineReady]
  );

  const seekTo = useCallback(
    (seconds, isRemote = false) => {
      const audio = getDeckEl(activeDeckRef.current);
      if (!audio || !Number.isFinite(seconds)) return;
      audio.currentTime = Math.max(0, Math.min(seconds, audio.duration || seconds));
      if (!isRemote && syncHandlerRef.current?.onSeek) {
        syncHandlerRef.current.onSeek(audio.currentTime);
      }
    },
    [getDeckEl]
  );

  const toggleShuffle = useCallback(() => {
    updateSetting("shuffle", !isShuffle);
  }, [isShuffle, updateSetting]);

  const cycleRepeat = useCallback(() => {
    const next =
      repeatMode === "off" ? "all" : repeatMode === "all" ? "one" : "off";
    updateSetting("repeatMode", next);
  }, [repeatMode, updateSetting]);

  const playNext = useCallback(() => {
    if (!playlistSongs?.length || !currentSong) return;
    const next = pickNextTrack() || playlistSongs[0];
    if (next) {
      playSong(getSongId(next), playlistSongs, true);
    } else {
      setIsPlaying(false);
    }
  }, [playlistSongs, currentSong, pickNextTrack, playSong]);

  const playPrevious = useCallback(() => {
    const activeEl = getDeckEl(activeDeckRef.current);
    if (activeEl && activeEl.currentTime > 3) {
      seekTo(0);
      return;
    }
    if (!playlistSongs?.length || !currentSong) return;

    const currentId = getSongId(currentSong);
    const currentIndex = playlistSongs.findIndex(
      (s) => getSongId(s) === currentId
    );
    const prevIndex =
      currentIndex > 0 ? currentIndex - 1 : playlistSongs.length - 1;
    playSong(getSongId(playlistSongs[prevIndex]), playlistSongs, true);
  }, [playlistSongs, currentSong, getDeckEl, seekTo, playSong]);

  const addToQueue = useCallback(
    (song) => {
      if (!song) return false;
      const id = getSongId(song);
      if (!id) return false;
      const exists = playlistSongs.some((s) => getSongId(s) === id);
      if (exists) return false;
      setPlaylistSongs((prev) => {
        if (prev.some((s) => getSongId(s) === id)) return prev;
        return [...prev, song];
      });
      return true;
    },
    [playlistSongs]
  );

  const removeFromQueue = useCallback((songId) => {
    const id = String(songId);
    setPlaylistSongs((prev) => prev.filter((s) => getSongId(s) !== id));
  }, []);

  const clearQueue = useCallback(() => {
    setPlaylistSongs((prev) =>
      currentSong
        ? prev.filter((s) => getSongId(s) === getSongId(currentSong))
        : []
    );
  }, [currentSong]);

  // Attach playback, prefetch, crossfade, and sleep-end listeners to the ACTIVE deck only
  useEffect(() => {
    const audio = getDeckEl(activeDeck);
    if (!audio) return;

    const handleWaiting = () => setIsBuffering(true);
    const handleCanPlay = () => setIsBuffering(false);
    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => {
      if (!isCrossfadingRef.current) setIsPlaying(false);
    };

    const handleTimeUpdate = () => {
      if (audio.paused || !Number.isFinite(audio.duration) || audio.duration <= 0) {
        return;
      }
      const remaining = audio.duration - audio.currentTime;

      // Sleep Timer "End of track" smooth 5s fade-out
      if (
        sleepTimerRef.current.mode === "track" &&
        !sleepTrackFadingRef.current &&
        remaining <= SLEEP_FADE_SEC &&
        remaining > 0.2
      ) {
        sleepTrackFadingRef.current = true;
        if (audioEngine.ready) {
          audioEngine.fadeMasterTo(0, Math.max(0.5, remaining));
        }
        return;
      }

      const {
        crossfadeSec: cfSec,
        repeatMode: rep,
        playlistSongs: list,
      } = stateRef.current;

      // Dual-deck crossfade prefetch & trigger
      if (
        cfSec > 0 &&
        !isRoomActiveRef.current &&
        !isCrossfadingRef.current &&
        sleepTimerRef.current.mode !== "track" &&
        rep !== "one" &&
        list.length > 1
      ) {
        if (remaining <= cfSec + 10 && remaining > cfSec) {
          const next = pickNextTrack();
          if (next) prefetchNextSong(next);
        } else if (remaining <= cfSec && remaining > 0.4) {
          const prefetched = prefetchRef.current;
          if (prefetched?.songId && prefetched?.url) {
            triggerCrossfade(prefetched, Math.min(cfSec, remaining));
          }
        }
      }
    };

    const handleEnded = () => {
      if (isCrossfadingRef.current) return;

      if (sleepTimerRef.current.mode === "track") {
        finalizeSleepStop();
        return;
      }

      const { repeatMode: rep, playlistSongs: list, currentSong: curr, isShuffle: shuf } =
        stateRef.current;

      if (rep === "one") {
        audio.currentTime = 0;
        audio.play().catch(() => {});
        return;
      }

      if (!list?.length || !curr) {
        setIsPlaying(false);
        return;
      }

      const currentIndex = list.findIndex((s) => getSongId(s) === getSongId(curr));
      if (!shuf && rep === "off" && currentIndex === list.length - 1) {
        setIsPlaying(false);
        return;
      }
      playNext();
    };

    audio.addEventListener("waiting", handleWaiting);
    audio.addEventListener("canplay", handleCanPlay);
    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("ended", handleEnded);

    return () => {
      audio.removeEventListener("waiting", handleWaiting);
      audio.removeEventListener("canplay", handleCanPlay);
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("ended", handleEnded);
    };
  }, [
    activeDeck,
    getDeckEl,
    pickNextTrack,
    prefetchNextSong,
    triggerCrossfade,
    finalizeSleepStop,
    playNext,
  ]);

  // MediaSession integration for lockscreen, OS controls, and Bluetooth headsets
  useEffect(() => {
    if (!("mediaSession" in navigator) || !currentSong) return;

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentSong.name || "Unknown",
        artist: getArtistNames(currentSong),
        album: currentSong.album?.name || "Spodcast",
        artwork: [
          {
            src: getImageUrl(currentSong.image, 2),
            sizes: "500x500",
            type: "image/jpeg",
          },
        ],
      });

      navigator.mediaSession.setActionHandler("play", () => {
        if (audioRef.current?.paused) togglePlayPause(false);
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        if (audioRef.current && !audioRef.current.paused) togglePlayPause(false);
      });
      navigator.mediaSession.setActionHandler("previoustrack", playPrevious);
      navigator.mediaSession.setActionHandler("nexttrack", playNext);
      navigator.mediaSession.setActionHandler("seekto", (details) => {
        if (details.seekTime !== undefined) seekTo(details.seekTime);
      });
    } catch {
      // Some older WebViews throw on unsupported action handlers
    }
  }, [currentSong, togglePlayPause, playPrevious, playNext, seekTo]);

  const toggleRightPanel = useCallback(
    (tab) => {
      const isCompact =
        typeof window !== "undefined" && window.innerWidth < 1024;
      if (isCompact) {
        if (tab) {
          setRightDrawerOpen((prev) =>
            prev && rightPanelTab === tab ? false : true
          );
          setRightPanelTab(tab);
        } else {
          setRightDrawerOpen((prev) => !prev);
        }
        return;
      }

      if (tab) {
        setRightPanelOpen(
          rightPanelOpen && rightPanelTab === tab ? false : true
        );
        setRightPanelTab(tab);
      } else {
        setRightPanelOpen(!rightPanelOpen);
      }
    },
    [rightPanelOpen, rightPanelTab, setRightPanelOpen]
  );

  const value = useMemo(
    () => ({
      currentSong,
      isPlaying,
      isBuffering,
      activeDeck,
      deckARef,
      deckBRef,
      activeCollectionKey,
      setActiveCollectionKey,
      loadingCollectionKey,
      setLoadingCollectionKey,
      playSong,
      togglePlayPause,
      playNext,
      playPrevious,
      seekTo,
      audioUrl,
      audioRef,
      playlistSongs,
      setPlaylistSongs,
      addToQueue,
      removeFromQueue,
      clearQueue,
      isShuffle,
      toggleShuffle,
      repeatMode,
      cycleRepeat,
      volume,
      setVolume,
      isMuted,
      toggleMute,
      canvasUrl,
      rightPanelOpen,
      setRightPanelOpen,
      rightDrawerOpen,
      setRightDrawerOpen,
      rightPanelTab,
      setRightPanelTab,
      toggleRightPanel,
      registerSyncHandler,
      setRoomActive,
      // Audio Lab
      eqEnabled,
      setEqEnabled,
      eqPreset,
      applyEqPreset,
      eqGains,
      setEqBandGain,
      resetEq,
      crossfadeSec,
      setCrossfadeSec,
      visualizerEnabled,
      setVisualizerEnabled,
      sleepTimer,
      startSleepTimer,
      cancelSleepTimer,
      isAudioLabOpen,
      audioLabTab,
      setAudioLabTab,
      openAudioLab,
      closeAudioLab,
    }),
    [
      currentSong,
      isPlaying,
      isBuffering,
      activeDeck,
      activeCollectionKey,
      loadingCollectionKey,
      playSong,
      togglePlayPause,
      playNext,
      playPrevious,
      seekTo,
      audioUrl,
      playlistSongs,
      addToQueue,
      removeFromQueue,
      clearQueue,
      isShuffle,
      toggleShuffle,
      repeatMode,
      cycleRepeat,
      volume,
      setVolume,
      isMuted,
      toggleMute,
      canvasUrl,
      rightPanelOpen,
      setRightPanelOpen,
      rightDrawerOpen,
      rightPanelTab,
      toggleRightPanel,
      registerSyncHandler,
      setRoomActive,
      eqEnabled,
      eqPreset,
      applyEqPreset,
      eqGains,
      setEqBandGain,
      resetEq,
      crossfadeSec,
      visualizerEnabled,
      sleepTimer,
      startSleepTimer,
      cancelSleepTimer,
      isAudioLabOpen,
      audioLabTab,
      openAudioLab,
      closeAudioLab,
    ]
  );

  return (
    <AudioContext.Provider value={value}>{children}</AudioContext.Provider>
  );
};

export const useAudio = () => useContext(AudioContext);
