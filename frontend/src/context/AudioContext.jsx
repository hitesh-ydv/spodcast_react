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
import { getArtistList, getArtistNames, getImageUrl, getSongId } from "../utils/media";
import { sendRecommendationSignal } from "../utils/recSignals";
import {
  DEFAULT_AUDIO_PREFS,
  EQ_PRESETS,
  SLOWED_REVERB_PRESETS,
  applyAudioElementSpeed,
  audioEngine,
  clampPlaybackSpeed,
  clampReverbDecay,
  clampReverbToneHz,
  clampReverbWet,
  computeSoundCheckGain,
  sanitizeAudioPrefs,
} from "../utils/audioEngine";
import { notify } from "@/utils/toast";

const API_URL = import.meta.env.VITE_API_URL;
const API_URL2 = import.meta.env.VITE_API_URL2;
const SLEEP_FADE_SEC = 5;
const LAST_QUEUE_STORAGE_KEY = "spodcast_last_queue";
const MAX_PERSISTED_QUEUE = 30;

function readSavedQueue(expectedSongId) {
  try {
    const raw = localStorage.getItem(LAST_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.songs) || parsed.songs.length < 2) return [];
    const idStr = String(expectedSongId || "");
    const containsSong = parsed.songs.some((s) => getSongId(s) === idStr);
    return containsSong ? parsed.songs : [];
  } catch {
    return [];
  }
}

function saveQueueSnapshot(songs, currentSongId) {
  if (!Array.isArray(songs) || songs.length === 0) return;
  try {
    const trimmed = songs.slice(0, MAX_PERSISTED_QUEUE).map((s) => ({
      id: getSongId(s),
      name: s.name || s.title || "",
      title: s.title || s.name || "",
      image: s.image,
      artists: s.artists,
      primaryArtists: s.primaryArtists,
      duration: s.duration,
      album: s.album,
      downloadUrl: s.downloadUrl,
    }));
    localStorage.setItem(
      LAST_QUEUE_STORAGE_KEY,
      JSON.stringify({ currentSongId: String(currentSongId || ""), songs: trimmed })
    );
  } catch {
    // ignore storage quota errors
  }
}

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
  const { settings, settingsHydrated, updateSetting } = useSettings();

  const initialPrefs = useMemo(() => DEFAULT_AUDIO_PREFS, []);
  const audioLabHydratedRef = useRef(false);
  const lastAudioLabJsonRef = useRef("");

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
  const [introSkipSec, setIntroSkipSec] = useState(initialPrefs.introSkipSec);
  const [bassSwapEnabled, setBassSwapEnabled] = useState(
    initialPrefs.bassSwapEnabled
  );
  const [silenceTrimEnabled, setSilenceTrimEnabled] = useState(
    initialPrefs.silenceTrimEnabled
  );
  const [albumGaplessEnabled, setAlbumGaplessEnabled] = useState(
    initialPrefs.albumGaplessEnabled
  );
  const [soundCheckEnabled, setSoundCheckEnabled] = useState(
    initialPrefs.soundCheckEnabled
  );
  const [visualizerEnabled, setVisualizerEnabled] = useState(
    initialPrefs.visualizerEnabled
  );
  const [slowedReverbEnabled, setSlowedReverbEnabled] = useState(
    initialPrefs.slowedReverbEnabled
  );
  const [slowedReverbPreset, setSlowedReverbPreset] = useState(
    initialPrefs.slowedReverbPreset
  );
  const [playbackSpeed, setPlaybackSpeedState] = useState(
    initialPrefs.playbackSpeed
  );
  const [reverbWet, setReverbWetState] = useState(initialPrefs.reverbWet);
  const [reverbDecay, setReverbDecayState] = useState(initialPrefs.reverbDecay);
  const [reverbToneHz, setReverbToneHzState] = useState(
    initialPrefs.reverbToneHz
  );
  const [preservePitch, setPreservePitch] = useState(
    initialPrefs.preservePitch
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

  // Silence-tail & Sound Check metering refs (zero React re-renders)
  const silenceHitsRef = useRef(0);
  const loudnessCacheRef = useRef(new Map()); // songId -> trim linear gain
  const rmsSamplesRef = useRef({ songId: null, sum: 0, count: 0, lastAt: 0 });
  const recSignalRef = useRef({ songId: null, startedAt: 0, playSent: false, skipSent: false });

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
    introSkipSec,
    bassSwapEnabled,
    silenceTrimEnabled,
    albumGaplessEnabled,
    soundCheckEnabled,
    streamQuality: settings.streamQuality,
    volume,
    isMuted,
    eqEnabled,
    eqGains,
    slowedReverbEnabled,
    playbackSpeed,
    reverbWet,
    reverbDecay,
    reverbToneHz,
    preservePitch,
  });

  useEffect(() => {
    stateRef.current = {
      currentSong,
      playlistSongs,
      isShuffle,
      repeatMode,
      crossfadeSec,
      introSkipSec,
      bassSwapEnabled,
      silenceTrimEnabled,
      albumGaplessEnabled,
      soundCheckEnabled,
      streamQuality: settings.streamQuality,
      volume,
      isMuted,
      eqEnabled,
      eqGains,
      slowedReverbEnabled,
      playbackSpeed,
      reverbWet,
      reverbDecay,
      reverbToneHz,
      preservePitch,
    };
  }, [
    currentSong,
    playlistSongs,
    isShuffle,
    repeatMode,
    crossfadeSec,
    introSkipSec,
    bassSwapEnabled,
    silenceTrimEnabled,
    albumGaplessEnabled,
    soundCheckEnabled,
    settings.streamQuality,
    volume,
    isMuted,
    eqEnabled,
    eqGains,
    slowedReverbEnabled,
    playbackSpeed,
    reverbWet,
    reverbDecay,
    reverbToneHz,
    preservePitch,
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

  const getSpeedConfig = useCallback(() => {
    const s = stateRef.current;
    if (!s.slowedReverbEnabled || isRoomActiveRef.current) {
      return { speed: 1.0, preservePitch: true };
    }
    return {
      speed: s.playbackSpeed,
      preservePitch: s.preservePitch,
    };
  }, []);

  const syncPlaybackSpeedToDecks = useCallback(() => {
    const cfg = getSpeedConfig();
    applyAudioElementSpeed(deckARef.current, cfg);
    applyAudioElementSpeed(deckBRef.current, cfg);
  }, [getSpeedConfig]);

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
      audioEngine.setReverb({
        enabled: stateRef.current.slowedReverbEnabled,
        wet: stateRef.current.reverbWet,
        decay: stateRef.current.reverbDecay,
        toneHz: stateRef.current.reverbToneHz,
      });
      audioEngine.setMasterVolume(getTargetVolume01());
    }
    return ok;
  }, [getTargetVolume01]);

  // Keep audioRef pointing to whichever deck is active
  useEffect(() => {
    activeDeckRef.current = activeDeck;
    audioRef.current = getDeckEl(activeDeck);
  }, [activeDeck, getDeckEl]);

  // Hydrate Audio Lab prefs from backend database once SettingsContext finishes bootstrap (ZERO localStorage)
  useEffect(() => {
    if (!settingsHydrated || audioLabHydratedRef.current) return;
    const synced = sanitizeAudioPrefs(settings.audioLab);
    lastAudioLabJsonRef.current = JSON.stringify(synced);
    audioLabHydratedRef.current = true;
    setEqEnabled(synced.eqEnabled);
    setEqPreset(synced.eqPreset);
    setEqGains(synced.eqGains);
    setCrossfadeSec(synced.crossfadeSec);
    setIntroSkipSec(synced.introSkipSec);
    setBassSwapEnabled(synced.bassSwapEnabled);
    setSilenceTrimEnabled(synced.silenceTrimEnabled);
    setAlbumGaplessEnabled(synced.albumGaplessEnabled);
    setSoundCheckEnabled(synced.soundCheckEnabled);
    setVisualizerEnabled(synced.visualizerEnabled);
    setSlowedReverbEnabled(synced.slowedReverbEnabled);
    setSlowedReverbPreset(synced.slowedReverbPreset);
    setPlaybackSpeedState(synced.playbackSpeed);
    setReverbWetState(synced.reverbWet);
    setReverbDecayState(synced.reverbDecay);
    setReverbToneHzState(synced.reverbToneHz);
    setPreservePitch(synced.preservePitch);
  }, [settingsHydrated, settings.audioLab]);

  // Persist Audio Lab preferences to backend database (debounced via SettingsContext)
  useEffect(() => {
    if (!audioLabHydratedRef.current) return;
    const nextPrefs = {
      eqEnabled,
      eqPreset,
      eqGains,
      crossfadeSec,
      introSkipSec,
      bassSwapEnabled,
      silenceTrimEnabled,
      albumGaplessEnabled,
      soundCheckEnabled,
      visualizerEnabled,
      slowedReverbEnabled,
      slowedReverbPreset,
      playbackSpeed,
      reverbWet,
      reverbDecay,
      reverbToneHz,
      preservePitch,
    };
    const nextJson = JSON.stringify(nextPrefs);
    if (nextJson === lastAudioLabJsonRef.current) return;
    lastAudioLabJsonRef.current = nextJson;
    updateSetting("audioLab", nextPrefs);
  }, [
    eqEnabled,
    eqPreset,
    eqGains,
    crossfadeSec,
    introSkipSec,
    bassSwapEnabled,
    silenceTrimEnabled,
    albumGaplessEnabled,
    soundCheckEnabled,
    visualizerEnabled,
    slowedReverbEnabled,
    slowedReverbPreset,
    playbackSpeed,
    reverbWet,
    reverbDecay,
    reverbToneHz,
    preservePitch,
    updateSetting,
  ]);

  // Reset per-deck Sound Check trim immediately when toggled off
  useEffect(() => {
    if (!audioEngine.ready) return;
    if (!soundCheckEnabled) {
      audioEngine.setDeckTrim("A", 1, 0.15);
      audioEngine.setDeckTrim("B", 1, 0.15);
    } else {
      const currId = getSongId(stateRef.current.currentSong);
      const cached = currId ? loudnessCacheRef.current.get(currId) : undefined;
      if (cached) {
        audioEngine.setDeckTrim(activeDeckRef.current, cached, 0.2);
      }
    }
  }, [soundCheckEnabled]);

  // Apply EQ changes smoothly in real time
  useEffect(() => {
    if (audioEngine.ready) {
      audioEngine.setEqGains(eqGains, eqEnabled);
    }
  }, [eqGains, eqEnabled]);

  // Apply Slowed + Reverb FX smoothly across both decks in real time
  useEffect(() => {
    syncPlaybackSpeedToDecks();
    if (audioEngine.ready) {
      audioEngine.setReverb({
        enabled: slowedReverbEnabled,
        wet: reverbWet,
        decay: reverbDecay,
        toneHz: reverbToneHz,
      });
    }
  }, [
    slowedReverbEnabled,
    playbackSpeed,
    reverbWet,
    reverbDecay,
    reverbToneHz,
    preservePitch,
    syncPlaybackSpeedToDecks,
  ]);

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

  const setRoomActive = useCallback(
    (active) => {
      isRoomActiveRef.current = Boolean(active);
      syncPlaybackSpeedToDecks();
    },
    [syncPlaybackSpeedToDecks]
  );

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

  // Slowed + Reverb actions
  const applySlowedReverbPreset = useCallback((presetKey) => {
    const preset = SLOWED_REVERB_PRESETS[presetKey];
    if (!preset) return;
    setSlowedReverbPreset(presetKey);
    setPlaybackSpeedState(preset.speed);
    setReverbWetState(preset.reverbWet);
    setReverbDecayState(preset.reverbDecay);
    setReverbToneHzState(preset.reverbToneHz);
    setPreservePitch(preset.preservePitch);
    setSlowedReverbEnabled(presetKey !== "normal");
  }, []);

  const toggleSlowedReverb = useCallback(() => {
    if (slowedReverbEnabled) {
      setSlowedReverbEnabled(false);
      notify.info("Slowed + Reverb turned off", { id: "slowed-reverb" });
      return;
    }
    ensureEngineReady();
    // If still at neutral defaults, flip straight into Classic Slowed + Reverb on 1 tap
    const isNeutral =
      playbackSpeed === 1 && reverbWet <= 0.01 && slowedReverbPreset === "normal";
    if (isNeutral) {
      const classic = SLOWED_REVERB_PRESETS.classic;
      setSlowedReverbPreset("classic");
      setPlaybackSpeedState(classic.speed);
      setReverbWetState(classic.reverbWet);
      setReverbDecayState(classic.reverbDecay);
      setReverbToneHzState(classic.reverbToneHz);
      setPreservePitch(classic.preservePitch);
    }
    setSlowedReverbEnabled(true);
    notify.success(
      isNeutral ? "Slowed + Reverb enabled" : "Audio FX enabled",
      { id: "slowed-reverb" }
    );
  }, [slowedReverbEnabled, playbackSpeed, reverbWet, slowedReverbPreset, ensureEngineReady]);

  const setPlaybackSpeed = useCallback((val) => {
    setSlowedReverbPreset("custom");
    setPlaybackSpeedState(clampPlaybackSpeed(val));
    setSlowedReverbEnabled(true);
  }, []);

  const setReverbWet = useCallback((val) => {
    setSlowedReverbPreset("custom");
    setReverbWetState(clampReverbWet(val));
    setSlowedReverbEnabled(true);
  }, []);

  const setReverbDecay = useCallback((val) => {
    setSlowedReverbPreset("custom");
    setReverbDecayState(clampReverbDecay(val));
    setSlowedReverbEnabled(true);
  }, []);

  const setReverbToneHz = useCallback((val) => {
    setSlowedReverbPreset("custom");
    setReverbToneHzState(clampReverbToneHz(val));
    setSlowedReverbEnabled(true);
  }, []);

  const setSlowedPreservePitch = useCallback((val) => {
    setSlowedReverbPreset("custom");
    setPreservePitch(Boolean(val));
  }, []);

  const resetSlowedReverb = useCallback(() => {
    const preset = SLOWED_REVERB_PRESETS.normal;
    setSlowedReverbPreset("normal");
    setPlaybackSpeedState(preset.speed);
    setReverbWetState(preset.reverbWet);
    setReverbDecayState(preset.reverbDecay);
    setReverbToneHzState(preset.reverbToneHz);
    setPreservePitch(preset.preservePitch);
    setSlowedReverbEnabled(false);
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

        // Warm up the inactive deck's network buffer silently at the target intro offset
        const inactiveEl = getDeckEl(activeDeckRef.current === "A" ? "B" : "A");
        if (inactiveEl && !isCrossfadingRef.current && inactiveEl.src !== url) {
          inactiveEl.src = url;
          inactiveEl.preload = "auto";
          inactiveEl.load();
          const skipSec = stateRef.current.introSkipSec || 0;
          if (skipSec > 0) {
            const seekWhenReady = () => {
              if (
                !isCrossfadingRef.current &&
                inactiveEl.src === url &&
                Number.isFinite(inactiveEl.duration) &&
                inactiveEl.duration >= 45
              ) {
                inactiveEl.currentTime = Math.min(skipSec, inactiveEl.duration * 0.2);
              }
            };
            if (inactiveEl.readyState >= 1) seekWhenReady();
            else inactiveEl.addEventListener("loadedmetadata", seekWhenReady, { once: true });
          }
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
        applyAudioElementSpeed(targetEl, getSpeedConfig());
        targetEl.currentTime = Number(startTime) || 0;
        silenceHitsRef.current = 0;
        rmsSamplesRef.current = { songId: songObj.id, sum: 0, count: 0, lastAt: 0 };
        if (!audioEngine.ready) {
          targetEl.volume = getTargetVolume01();
        } else {
          targetEl.volume = 1;
          audioEngine.setActiveDeckImmediate(activeDeckRef.current);
          const trim = stateRef.current.soundCheckEnabled
            ? loudnessCacheRef.current.get(String(songObj.id)) || 1
            : 1;
          audioEngine.setDeckTrim(activeDeckRef.current, trim, 0.12);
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
      applyAudioElementSpeed(toEl, getSpeedConfig());
      // Jump straight past quiet intro when mixing (only for automatic crossfade, never short interludes <45s)
      const desiredSkip = Math.max(0, Number(stateRef.current.introSkipSec) || 0);
      const safeStart =
        desiredSkip > 0 &&
        Number.isFinite(toEl.duration) &&
        toEl.duration >= 45
          ? Math.min(desiredSkip, toEl.duration * 0.2)
          : 0;
      if (Math.abs((toEl.currentTime || 0) - safeStart) > 0.75) {
        toEl.currentTime = safeStart;
      }
      toEl.volume = 1;

      try {
        await toEl.play();
      } catch {
        // Autoplay restriction on secondary deck: abort crossfade gracefully
        isCrossfadingRef.current = false;
        return false;
      }

      // Wait until the incoming deck has actually buffered frames (prevents fade ticking during silent buffering!)
      if (toEl.readyState < 3) {
        await new Promise((resolve) => {
          const done = () => {
            clearTimeout(timer);
            toEl.removeEventListener("canplay", done);
            toEl.removeEventListener("playing", done);
            resolve();
          };
          const timer = setTimeout(done, 1800);
          toEl.addEventListener("canplay", done, { once: true });
          toEl.addEventListener("playing", done, { once: true });
        });
      }

      audioEngine.resume();
      const nextTrim = stateRef.current.soundCheckEnabled
        ? loudnessCacheRef.current.get(String(prefetched.songObj.id)) || 1
        : 1;
      audioEngine.setDeckTrim(toDeck, nextTrim, 0.08);
      audioEngine.rampEqualPowerCrossfade(fromDeck, toDeck, fadeSeconds, {
        bassSwap: stateRef.current.bassSwapEnabled,
      });

      silenceHitsRef.current = 0;
      rmsSamplesRef.current = {
        songId: prefetched.songObj.id,
        sum: 0,
        count: 0,
        lastAt: 0,
      };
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

  // Instant preview trigger so user can audition their exact crossfade + warm mix EQ + low-pass sweep right now
  const previewMixNow = useCallback(async () => {
    const curr = stateRef.current.currentSong;
    const list = stateRef.current.playlistSongs;
    if (!curr || !list?.length || list.length < 2) {
      notify.info("Queue at least 2 songs to preview a mix", { id: "mix-preview" });
      return false;
    }
    if (isCrossfadingRef.current) return false;
    const next = pickNextTrack() || list[0];
    if (!next || getSongId(next) === getSongId(curr)) {
      notify.info("Add another song to preview mixing", { id: "mix-preview" });
      return false;
    }

    ensureEngineReady();
    const activeEl = getDeckEl(activeDeckRef.current);
    if (activeEl?.paused) {
      try {
        await activeEl.play();
        setIsPlaying(true);
      } catch {
        // continue
      }
    }

    const fadeSec = Math.max(4, stateRef.current.crossfadeSec || 6);
    if (prefetchRef.current?.songId !== getSongId(next) || !prefetchRef.current?.url) {
      notify.info("Buffering next track for mix...", { id: "mix-preview" });
      await prefetchNextSong(next);
    }
    const prefetched = prefetchRef.current;
    if (!prefetched?.url) {
      notify.error("Couldn't load next track to mix", { id: "mix-preview" });
      return false;
    }

    const started = await triggerCrossfade(prefetched, fadeSec);
    if (started) {
      notify.success(`Mixing into "${prefetched.songObj.name}" (${fadeSec}s)`, {
        id: "mix-preview",
        icon: "🎚️",
      });
    }
    return started;
  }, [pickNextTrack, ensureEngineReady, getDeckEl, prefetchNextSong, triggerCrossfade]);

  // Persist active queue so reopening the site restores the exact queue
  useEffect(() => {
    if (!playlistSongs.length) return;
    saveQueueSnapshot(playlistSongs, currentSong?.id);
  }, [playlistSongs, currentSong?.id]);

  // Restore last played song + queue once on mount
  useEffect(() => {
    const userToken = localStorage.getItem("token");
    if (!userToken) return;

    fetch(`${API_URL2}/api/last-played`, {
      headers: { Authorization: `Bearer ${userToken}` },
    })
      .then((res) => res.json())
      .then((data) => {
        const lastSongId = data?.data?.song_id ? String(data.data.song_id) : "";
        if (!data?.success || !lastSongId) return;

        const savedQueue = readSavedQueue(lastSongId);
        if (savedQueue.length > 1) {
          playSong(lastSongId, savedQueue, false);
          return;
        }

        // No saved queue yet (new device / first load): restore song + fetch suggestions
        playSong(lastSongId, [], false);
        fetch(`${API_URL}/api/songs/${lastSongId}/suggestions?limit=15`)
          .then((r) => r.json())
          .then((sData) => {
            const suggestions = Array.isArray(sData?.data) ? sData.data : [];
            if (!suggestions.length) return;
            setPlaylistSongs((prev) => {
              // Don't overwrite if user already built a queue or switched songs
              if (prev.length > 1) return prev;
              const current = stateRef.current.currentSong;
              if (current && getSongId(current) !== lastSongId) return prev;
              const head = current ? [current] : prev;
              const existingIds = new Set(head.map((s) => getSongId(s)));
              const unique = suggestions.filter(
                (s) => getSongId(s) && !existingIds.has(getSongId(s))
              );
              return [...head, ...unique];
            });
          })
          .catch(() => {});
      })
      .catch(() => {});
  }, []);

  // Optional Canvas loop lookup (skip when Right Sidebar is hidden to avoid wasted calls)
  useEffect(() => {
    setCanvasUrl("");
    if (!settings.showCanvas || (!rightPanelOpen && !rightDrawerOpen)) return;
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
  }, [currentSong?.id, settings.showCanvas, rightPanelOpen, rightDrawerOpen]);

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

    // Implicit skip signal if user manually skips within 3–20s of track start
    const tracker = recSignalRef.current;
    const currId = getSongId(currentSong);
    const activeEl = getDeckEl(activeDeckRef.current);
    const listenedSec = activeEl?.currentTime || 0;
    if (
      tracker.songId === currId &&
      !tracker.skipSent &&
      !tracker.playSent &&
      listenedSec >= 3 &&
      listenedSec <= 20
    ) {
      tracker.skipSent = true;
      sendRecommendationSignal({
        event: "skip",
        artists: getArtistList(currentSong),
      });
    }

    const next = pickNextTrack() || playlistSongs[0];
    if (next) {
      playSong(getSongId(next), playlistSongs, true);
    } else {
      setIsPlaying(false);
    }
  }, [playlistSongs, currentSong, getDeckEl, pickNextTrack, playSong]);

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
    const handleLoadedMetadata = () => {
      applyAudioElementSpeed(audio, getSpeedConfig());
    };
    const handlePlay = () => {
      applyAudioElementSpeed(audio, getSpeedConfig());
      setIsPlaying(true);
    };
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
        silenceTrimEnabled: trimSilence,
        albumGaplessEnabled: gaplessAlbum,
        soundCheckEnabled: useSoundCheck,
        currentSong: curr,
        isShuffle: shuf,
        repeatMode: rep,
        playlistSongs: list,
      } = stateRef.current;

      // Implicit positive play signal after meaningful listening (>=25s or >=40% of track)
      if (curr?.id && !isCrossfadingRef.current) {
        const currId = getSongId(curr);
        const tracker = recSignalRef.current;
        if (tracker.songId !== currId) {
          recSignalRef.current = {
            songId: currId,
            startedAt: Date.now(),
            playSent: false,
            skipSent: false,
          };
        } else if (
          !tracker.playSent &&
          audio.currentTime >= Math.min(25, Math.max(12, audio.duration * 0.4))
        ) {
          tracker.playSent = true;
          sendRecommendationSignal({
            event: "play",
            artists: getArtistList(curr),
          });
        }
      }

      // Lightweight Sound Check RMS sampling (once every ~1.5s, ignores quiet intros/outros)
      if (useSoundCheck && audioEngine.ready && curr?.id && !isCrossfadingRef.current) {
        const nowMs = Date.now();
        const tracker = rmsSamplesRef.current;
        if (tracker.songId !== curr.id) {
          rmsSamplesRef.current = { songId: curr.id, sum: 0, count: 0, lastAt: 0 };
        } else if (nowMs - tracker.lastAt >= 1500 && audio.currentTime > 4 && remaining > 8) {
          tracker.lastAt = nowMs;
          const dbfs = audioEngine.getDeckRmsDbfs(activeDeck);
          if (dbfs !== null && dbfs > -35 && dbfs < 0) {
            tracker.sum += dbfs;
            tracker.count += 1;
            if (tracker.count <= 14) {
              const avgDbfs = tracker.sum / tracker.count;
              const trimGain = computeSoundCheckGain(avgDbfs);
              if (loudnessCacheRef.current.size >= 100) {
                const oldestKey = loudnessCacheRef.current.keys().next().value;
                loudnessCacheRef.current.delete(oldestKey);
              }
              loudnessCacheRef.current.set(String(curr.id), trimGain);
              audioEngine.setDeckTrim(activeDeck, trimGain, 0.35);
            }
          }
        }
      }

      // Apple Music-style dual-deck crossfade with album-gapless respect & silence-tail trim
      if (
        cfSec > 0 &&
        !isRoomActiveRef.current &&
        !isCrossfadingRef.current &&
        sleepTimerRef.current.mode !== "track" &&
        rep !== "one" &&
        list.length > 1
      ) {
        const next = pickNextTrack();
        if (!next) return;

        // Skip crossfade for consecutive tracks from the same album (preserves intentional gapless albums)
        const currAlbumId = curr?.album?.id;
        const nextAlbumId = next?.album?.id;
        const currIdx = list.findIndex((s) => getSongId(s) === getSongId(curr));
        const nextIdx = list.findIndex((s) => getSongId(s) === getSongId(next));
        const isConsecutiveSameAlbum =
          gaplessAlbum &&
          !shuf &&
          currAlbumId &&
          nextAlbumId &&
          String(currAlbumId) === String(nextAlbumId) &&
          nextIdx === currIdx + 1;
        if (isConsecutiveSameAlbum) return;

        const prefetchWindow = Math.max(cfSec + 15, 25);
        if (remaining <= prefetchWindow && remaining > 0.4) {
          prefetchNextSong(next);
        }

        // Detect trailing silence during the final 14s so dead air never sits before the next song
        let silenceTailHit = false;
        if (trimSilence && audioEngine.ready && remaining <= 14 && remaining > 0.5) {
          const tailDbfs = audioEngine.getDeckRmsDbfs(activeDeck);
          if (tailDbfs !== null && tailDbfs < -40) {
            silenceHitsRef.current += 1;
            if (silenceHitsRef.current >= 2) silenceTailHit = true;
          } else {
            silenceHitsRef.current = 0;
          }
        }

        const shouldTrigger =
          remaining > 0.4 && (remaining <= cfSec || silenceTailHit);
        if (shouldTrigger) {
          const prefetched = prefetchRef.current;
          if (prefetched?.songId === getSongId(next) && prefetched?.url) {
            const effectiveFade = silenceTailHit
              ? Math.max(1.2, Math.min(cfSec, 3.5, remaining))
              : Math.min(cfSec, remaining);
            triggerCrossfade(prefetched, effectiveFade);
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
    audio.addEventListener("loadedmetadata", handleLoadedMetadata);
    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("ended", handleEnded);

    return () => {
      audio.removeEventListener("waiting", handleWaiting);
      audio.removeEventListener("canplay", handleCanPlay);
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("ended", handleEnded);
    };
  }, [
    activeDeck,
    getDeckEl,
    getSpeedConfig,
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
      previewMixNow,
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
      introSkipSec,
      setIntroSkipSec,
      bassSwapEnabled,
      setBassSwapEnabled,
      silenceTrimEnabled,
      setSilenceTrimEnabled,
      albumGaplessEnabled,
      setAlbumGaplessEnabled,
      soundCheckEnabled,
      setSoundCheckEnabled,
      visualizerEnabled,
      setVisualizerEnabled,
      slowedReverbEnabled,
      setSlowedReverbEnabled,
      slowedReverbPreset,
      applySlowedReverbPreset,
      toggleSlowedReverb,
      playbackSpeed,
      setPlaybackSpeed,
      reverbWet,
      setReverbWet,
      reverbDecay,
      setReverbDecay,
      reverbToneHz,
      setReverbToneHz,
      preservePitch,
      setPreservePitch: setSlowedPreservePitch,
      resetSlowedReverb,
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
      previewMixNow,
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
      introSkipSec,
      bassSwapEnabled,
      silenceTrimEnabled,
      albumGaplessEnabled,
      soundCheckEnabled,
      visualizerEnabled,
      slowedReverbEnabled,
      slowedReverbPreset,
      applySlowedReverbPreset,
      toggleSlowedReverb,
      playbackSpeed,
      setPlaybackSpeed,
      reverbWet,
      setReverbWet,
      reverbDecay,
      setReverbDecay,
      reverbToneHz,
      setReverbToneHz,
      preservePitch,
      setSlowedPreservePitch,
      resetSlowedReverb,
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
