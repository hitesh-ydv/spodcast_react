import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { notify } from "@/utils/toast";

const STORAGE_KEY = "spodcast:settings";

const DEFAULT_SETTINGS = {
  streamQuality: "320", // "auto" | "96" | "160" | "320"
  downloadQuality: 4, // 1=48, 2=96, 3=160, 4=320
  autoplay: true,
  showCanvas: true,
  ambientColors: true,
  showEqualizer: true,
};

const SettingsContext = createContext();

function readSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const SettingsProvider = ({ children }) => {
  const [settings, setSettings] = useState(readSettings);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      localStorage.setItem("download-quality", String(settings.downloadQuality));
    } catch {}
  }, [settings]);

  const updateSetting = useCallback((key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    notify.success("Settings reset to defaults", { id: "settings" });
  }, []);

  const openSettings = useCallback(() => setIsSettingsOpen(true), []);
  const closeSettings = useCallback(() => setIsSettingsOpen(false), []);

  const value = useMemo(
    () => ({
      settings,
      updateSetting,
      resetSettings,
      isSettingsOpen,
      openSettings,
      closeSettings,
    }),
    [settings, updateSetting, resetSettings, isSettingsOpen, openSettings, closeSettings]
  );

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettings = () => useContext(SettingsContext);
