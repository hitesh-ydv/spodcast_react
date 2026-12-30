import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { notify } from "@/utils/toast";
import { DEFAULT_AUDIO_PREFS, sanitizeAudioPrefs } from "@/utils/audioEngine";

const API_URL2 = import.meta.env.VITE_API_URL2;

const LEGACY_KEYS = [
  "user",
  "spodcast:settings",
  "spodcast:audio-lab",
  "download-quality",
  "spodcast:shuffle",
  "spodcast:repeat",
  "spodcast:volume",
  "spodcast:recent-searches",
  "userActivity",
];

const LEGACY_SESSION_KEYS = ["spodcast:bot-history"];

export const DEFAULT_SETTINGS = {
  streamQuality: "320", // "auto" | "96" | "160" | "320"
  downloadQuality: 4, // 1=48, 2=96, 3=160, 4=320
  autoplay: true,
  showCanvas: true,
  ambientColors: true,
  showEqualizer: true,
  shuffle: false,
  repeatMode: "off", // "off" | "all" | "one"
  volume: 85,
  rightPanelOpen: true,
  audioLab: DEFAULT_AUDIO_PREFS,
};

const SettingsContext = createContext();

export const SettingsProvider = ({ children }) => {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [settingsHydrated, setSettingsHydrated] = useState(false);
  const [recentSearches, setRecentSearches] = useState([]);
  const [activityItems, setActivityItems] = useState([]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Batch rapid updates (e.g. volume slider drags) into a single PATCH call
  const pendingPatchRef = useRef({});
  const patchTimerRef = useRef(null);

  const flushPreferencesPatch = useCallback(async () => {
    const patch = pendingPatchRef.current;
    pendingPatchRef.current = {};
    if (patchTimerRef.current) {
      clearTimeout(patchTimerRef.current);
      patchTimerRef.current = null;
    }

    const token = localStorage.getItem("token");
    if (!token || Object.keys(patch).length === 0) return;

    try {
      await fetch(`${API_URL2}/api/user-data/preferences`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(patch),
      });
    } catch {
      // Non-blocking background sync
    }
  }, []);

  const schedulePreferencesPatch = useCallback(
    (partial) => {
      pendingPatchRef.current = { ...pendingPatchRef.current, ...partial };
      if (patchTimerRef.current) clearTimeout(patchTimerRef.current);
      patchTimerRef.current = setTimeout(flushPreferencesPatch, 450);
    },
    [flushPreferencesPatch]
  );

  // Flush any pending patch before unmount
  useEffect(() => {
    return () => {
      if (patchTimerRef.current) {
        clearTimeout(patchTimerRef.current);
      }
    };
  }, []);

  // Scrub legacy user data keys from browser storage so zero user data lives in localStorage/sessionStorage
  useEffect(() => {
    try {
      for (const key of LEGACY_KEYS) {
        localStorage.removeItem(key);
      }
      for (const key of LEGACY_SESSION_KEYS) {
        sessionStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const bootstrapUserData = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) {
      setSettingsHydrated(true);
      return;
    }

    try {
      const res = await fetch(`${API_URL2}/api/user-data/bootstrap`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data?.success && data.data) {
        if (data.data.preferences) {
          setSettings({
            ...DEFAULT_SETTINGS,
            ...data.data.preferences,
            audioLab: sanitizeAudioPrefs(data.data.preferences.audioLab),
          });
        }
        if (Array.isArray(data.data.recentSearches)) {
          setRecentSearches(data.data.recentSearches.slice(0, 5));
        }
        if (Array.isArray(data.data.activity)) {
          setActivityItems(data.data.activity);
        }
      }
    } catch {
      // Keep defaults on transient network error
    } finally {
      setSettingsHydrated(true);
    }
  }, []);

  useEffect(() => {
    bootstrapUserData();
  }, [bootstrapUserData]);

  const clearUserData = useCallback(() => {
    if (patchTimerRef.current) {
      clearTimeout(patchTimerRef.current);
      patchTimerRef.current = null;
    }
    pendingPatchRef.current = {};
    try {
      for (const key of LEGACY_KEYS) localStorage.removeItem(key);
      for (const key of LEGACY_SESSION_KEYS) sessionStorage.removeItem(key);
    } catch {
      // Ignore
    }
    setSettings(DEFAULT_SETTINGS);
    setSettingsHydrated(false);
    setRecentSearches([]);
    setActivityItems([]);
  }, []);

  const updateSetting = useCallback(
    (key, value) => {
      setSettings((prev) => {
        if (prev[key] === value) return prev;
        return { ...prev, [key]: value };
      });
      schedulePreferencesPatch({ [key]: value });
    },
    [schedulePreferencesPatch]
  );

  const resetSettings = useCallback(async () => {
    const previous = settings;
    setSettings(DEFAULT_SETTINGS);

    const token = localStorage.getItem("token");
    if (!token) {
      notify.success("Settings reset to defaults", { id: "settings" });
      return;
    }

    try {
      pendingPatchRef.current = {};
      if (patchTimerRef.current) {
        clearTimeout(patchTimerRef.current);
        patchTimerRef.current = null;
      }
      const res = await fetch(`${API_URL2}/api/user-data/preferences`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(DEFAULT_SETTINGS),
      });
      if (!res.ok) throw new Error("Reset failed");
      notify.success("Settings reset to defaults", { id: "settings" });
    } catch {
      setSettings(previous);
      notify.error("Couldn't reset settings", { id: "settings" });
    }
  }, [settings]);

  const addRecentSearch = useCallback(async (term) => {
    const clean = String(term || "").trim().slice(0, 120);
    if (clean.length < 2) return;

    setRecentSearches((prev) =>
      [
        clean,
        ...prev.filter((s) => s.toLowerCase() !== clean.toLowerCase()),
      ].slice(0, 5)
    );

    const token = localStorage.getItem("token");
    if (!token) return;
    try {
      await fetch(`${API_URL2}/api/user-data/searches`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query: clean }),
      });
    } catch {
      // Non-blocking sync
    }
  }, []);

  const removeRecentSearch = useCallback(async (term) => {
    setRecentSearches((prev) => prev.filter((s) => s !== term));

    const token = localStorage.getItem("token");
    if (!token) return;
    try {
      await fetch(
        `${API_URL2}/api/user-data/searches/${encodeURIComponent(term)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        }
      );
    } catch {
      // Non-blocking sync
    }
  }, []);

  const clearRecentSearches = useCallback(async () => {
    const previous = recentSearches;
    setRecentSearches([]);

    const token = localStorage.getItem("token");
    if (!token) return;
    try {
      const res = await fetch(`${API_URL2}/api/user-data/searches`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Clear failed");
      notify.success("Search history cleared", { id: "settings-clear" });
    } catch {
      setRecentSearches(previous);
      notify.error("Couldn't clear search history", { id: "settings-clear" });
    }
  }, [recentSearches]);

  const openSettings = useCallback(() => setIsSettingsOpen(true), []);
  const closeSettings = useCallback(() => setIsSettingsOpen(false), []);

  const value = useMemo(
    () => ({
      settings,
      settingsHydrated,
      updateSetting,
      resetSettings,
      recentSearches,
      addRecentSearch,
      removeRecentSearch,
      clearRecentSearches,
      activityItems,
      setActivityItems,
      bootstrapUserData,
      clearUserData,
      isSettingsOpen,
      openSettings,
      closeSettings,
    }),
    [
      settings,
      settingsHydrated,
      updateSetting,
      resetSettings,
      recentSearches,
      addRecentSearch,
      removeRecentSearch,
      clearRecentSearches,
      activityItems,
      bootstrapUserData,
      clearUserData,
      isSettingsOpen,
      openSettings,
      closeSettings,
    ]
  );

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettings = () => useContext(SettingsContext);
