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

const API_URL = import.meta.env.VITE_API_URL;
const API_URL2 = import.meta.env.VITE_API_URL2;

const AudioContext = createContext();

function readStored(key, fallback) {
  try {
    const val = localStorage.getItem(key);
    return val !== null ? JSON.parse(val) : fallback;
  } catch {
    return fallback;
  }
}

export const AudioProvider = ({ children }) => {
  const [currentSong, setCurrentSong] = useState(null);
  const [audioUrl, setAudioUrl] = useState("");
  const [isPlaying, setIsPlaying] = useState(false);
  const [playlistSongs, setPlaylistSongs] = useState([]);
  const [canvasUrl, setCanvasUrl] = useState("");
  const [isBuffering, setIsBuffering] = useState(false);
  const [activeCollectionKey, setActiveCollectionKey] = useState(null);
  const [loadingCollectionKey, setLoadingCollectionKey] = useState(null);

  const [isShuffle, setIsShuffle] = useState(() =>
    readStored("spodcast:shuffle", false)
  );
  const [repeatMode, setRepeatMode] = useState(() =>
    readStored("spodcast:repeat", "off")
  ); // "off" | "all" | "one"
  const [volume, setVolumeState] = useState(() =>
    readStored("spodcast:volume", 85)
  );
  const [isMuted, setIsMuted] = useState(false);

  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [rightPanelTab, setRightPanelTab] = useState("now-playing"); // "now-playing" | "queue"

  const audioRef = useRef(null);
  const syncHandlerRef = useRef(null);
  const playAbortRef = useRef(null);
  const pendingAutoPlayRef = useRef(false);
  const pendingStartTimeRef = useRef(0);
  const lastVolumeRef = useRef(volume || 85);

  const { triggerSlowNetwork } = useOffline();
  const { settings } = useSettings();

  const registerSyncHandler = useCallback((handler) => {
    syncHandlerRef.current = handler;
  }, []);

  // Persist user player preferences
  useEffect(() => {
    try {
      localStorage.setItem("spodcast:shuffle", JSON.stringify(isShuffle));
    } catch {}
  }, [isShuffle]);

  useEffect(() => {
    try {
      localStorage.setItem("spodcast:repeat", JSON.stringify(repeatMode));
    } catch {}
  }, [repeatMode]);

  useEffect(() => {
    try {
      localStorage.setItem("spodcast:volume", JSON.stringify(volume));
    } catch {}
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : Math.max(0, Math.min(1, volume / 100));
    }
  }, [volume, isMuted, audioUrl]);

  const setVolume = useCallback((next) => {
    const clamped = Math.max(0, Math.min(100, Number(next) || 0));
    setVolumeState(clamped);
    if (clamped > 0) {
      lastVolumeRef.current = clamped;
      setIsMuted(false);
    } else {
      setIsMuted(true);
    }
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      if (prev && volume === 0) {
        setVolumeState(lastVolumeRef.current || 80);
      }
      return !prev;
    });
  }, [volume]);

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

        // Same song shortcut
        if (String(currentSong?.id) === normalizedId && audioRef.current) {
          if (typeof startTime === "number" && startTime >= 0) {
            audioRef.current.currentTime = startTime;
          }
          if (shouldAutoPlay) {
            audioRef.current.play().catch(() => {});
            setIsPlaying(true);
          }
          return;
        }

        // Cancel any previous in-flight song lookup
        if (playAbortRef.current) {
          playAbortRef.current.abort();
        }
        const controller = new AbortController();
        playAbortRef.current = controller;

        setIsBuffering(true);
        slowTimer = setTimeout(() => triggerSlowNetwork(), 5500);

        const res = await fetch(`${API_URL}/api/songs/${normalizedId}`, {
          headers: {
            Authorization: `Bearer ${sessionStorage.getItem("token")}`,
          },
          signal: controller.signal,
        });
        const data = await res.json();
        clearTimeout(slowTimer);

        const songObj = data?.data?.[0];
        const urls = songObj?.downloadUrl || [];
        const preferredIdx =
          settings.streamQuality === "96"
            ? 2
            : settings.streamQuality === "160"
            ? 3
            : settings.streamQuality === "auto"
            ? navigator.connection?.effectiveType?.includes("2g") ||
              navigator.connection?.effectiveType === "3g"
              ? 2
              : 4
            : 4;
        const url =
          urls[preferredIdx]?.url ||
          urls[4]?.url ||
          urls[3]?.url ||
          urls[2]?.url ||
          urls[0]?.url;

        if (!songObj || !url) {
          throw new Error("No audio URL found");
        }

        pendingAutoPlayRef.current = shouldAutoPlay;
        pendingStartTimeRef.current = Number(startTime) || 0;

        setAudioUrl(url);
        setCurrentSong(songObj);

        if (!shouldAutoPlay) {
          setIsPlaying(false);
        }

        // Non-blocking save last played
        const userToken = localStorage.getItem("token");
        if (userToken) {
          fetch(`${API_URL2}/api/last-played`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${userToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ songId: songObj.id }),
          }).catch(() => {});
        }
      } catch (err) {
        clearTimeout(slowTimer);
        if (err?.name !== "AbortError") {
          setIsBuffering(false);
          triggerSlowNetwork();
        }
      }
    },
    [currentSong?.id, triggerSlowNetwork]
  );

  // Trigger audio playback cleanly once the new audioUrl is attached to <audio>
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;

    audio.volume = isMuted ? 0 : Math.max(0, Math.min(1, volume / 100));

    const handleLoaded = () => {
      setIsBuffering(false);
      if (pendingStartTimeRef.current > 0) {
        audio.currentTime = pendingStartTimeRef.current;
        pendingStartTimeRef.current = 0;
      }
      if (pendingAutoPlayRef.current) {
        audio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
        pendingAutoPlayRef.current = false;
      }
    };

    const handleWaiting = () => setIsBuffering(true);
    const handleCanPlay = () => setIsBuffering(false);
    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);

    audio.addEventListener("loadedmetadata", handleLoaded);
    audio.addEventListener("waiting", handleWaiting);
    audio.addEventListener("canplay", handleCanPlay);
    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);

    return () => {
      audio.removeEventListener("loadedmetadata", handleLoaded);
      audio.removeEventListener("waiting", handleWaiting);
      audio.removeEventListener("canplay", handleCanPlay);
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
    };
  }, [audioUrl]);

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

  // Optional Canvas loop lookup (preserves existing endpoint, adds null guards + abort)
  // NOTE: Recommend proxying this through your backend so no token lives in client JS.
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
      const audio = audioRef.current;
      if (!audio) return;

      if (!audio.paused) {
        audio.pause();
        setIsPlaying(false);
        if (!isRemote && syncHandlerRef.current?.onPause) {
          syncHandlerRef.current.onPause(audio.currentTime);
        }
      } else {
        audio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => {});
        if (!isRemote && syncHandlerRef.current?.onResume) {
          syncHandlerRef.current.onResume(audio.currentTime);
        }
      }
    },
    []
  );

  const seekTo = useCallback((seconds, isRemote = false) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(seconds)) return;
    audio.currentTime = Math.max(0, Math.min(seconds, audio.duration || seconds));
    if (!isRemote && syncHandlerRef.current?.onSeek) {
      syncHandlerRef.current.onSeek(audio.currentTime);
    }
  }, []);

  const toggleShuffle = useCallback(() => {
    setIsShuffle((prev) => !prev);
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((prev) =>
      prev === "off" ? "all" : prev === "all" ? "one" : "off"
    );
  }, []);

  const playNext = useCallback(() => {
    if (!playlistSongs?.length || !currentSong) return;

    const currentId = getSongId(currentSong);
    const currentIndex = playlistSongs.findIndex(
      (s) => getSongId(s) === currentId
    );

    if (isShuffle && playlistSongs.length > 1) {
      let randomIndex = currentIndex;
      while (randomIndex === currentIndex) {
        randomIndex = Math.floor(Math.random() * playlistSongs.length);
      }
      playSong(getSongId(playlistSongs[randomIndex]), playlistSongs, true);
      return;
    }

    const nextIndex = currentIndex + 1;
    if (nextIndex < playlistSongs.length) {
      playSong(getSongId(playlistSongs[nextIndex]), playlistSongs, true);
    } else if (repeatMode === "all" || playlistSongs.length > 0) {
      playSong(getSongId(playlistSongs[0]), playlistSongs, true);
    } else {
      setIsPlaying(false);
    }
  }, [playlistSongs, currentSong, isShuffle, repeatMode, playSong]);

  const playPrevious = useCallback(() => {
    if (audioRef.current && audioRef.current.currentTime > 3) {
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
  }, [playlistSongs, currentSong, seekTo, playSong]);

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
      currentSong ? prev.filter((s) => getSongId(s) === getSongId(currentSong)) : []
    );
  }, [currentSong]);

  // Single authoritative `ended` handler (no duplicate listener in Footer)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentSong) return;

    const handleEnded = () => {
      if (repeatMode === "one") {
        audio.currentTime = 0;
        audio.play().catch(() => {});
        return;
      }

      if (!playlistSongs?.length) {
        setIsPlaying(false);
        return;
      }

      const currentIndex = playlistSongs.findIndex(
        (s) => getSongId(s) === getSongId(currentSong)
      );
      if (
        !isShuffle &&
        repeatMode === "off" &&
        currentIndex === playlistSongs.length - 1
      ) {
        setIsPlaying(false);
        return;
      }
      playNext();
    };

    audio.addEventListener("ended", handleEnded);
    return () => audio.removeEventListener("ended", handleEnded);
  }, [currentSong, playlistSongs, repeatMode, isShuffle, playNext, audioUrl]);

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

  const toggleRightPanel = useCallback((tab) => {
    if (tab) {
      setRightPanelOpen((prev) => (prev && rightPanelTab === tab ? false : true));
      setRightPanelTab(tab);
    } else {
      setRightPanelOpen((prev) => !prev);
    }
  }, [rightPanelTab]);

  const value = useMemo(
    () => ({
      currentSong,
      isPlaying,
      isBuffering,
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
      rightPanelTab,
      setRightPanelTab,
      toggleRightPanel,
      registerSyncHandler,
    }),
    [
      currentSong,
      isPlaying,
      isBuffering,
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
      rightPanelTab,
      toggleRightPanel,
      registerSyncHandler,
    ]
  );

  return (
    <AudioContext.Provider value={value}>{children}</AudioContext.Provider>
  );
};

export const useAudio = () => useContext(AudioContext);
