import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Sliders,
  Palette,
  Database,
  Keyboard,
  RotateCcw,
  Trash2,
  LogOut,
  Download,
} from "lucide-react";
import { useSettings } from "@/context/SettingsContext";
import { useAudio } from "@/context/AudioContext";
import { useRecent } from "@/context/RecentContext";
import { useLibrary } from "@/context/LibraryContext";
import { useUserPlaylists } from "@/context/UserPlaylistsContext";
import { useQuickPicks } from "@/context/QuickPicksContext";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { CROSSFADE_OPTIONS } from "@/utils/audioEngine";
import { broadcastLogout } from "@/utils/logoutChannel";
import { notify } from "@/utils/toast";

const API_URL2 = import.meta.env.VITE_API_URL2;

const TABS = [
  { id: "playback", label: "Playback", icon: Sliders },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "storage", label: "Data & Storage", icon: Database },
  { id: "shortcuts", label: "Shortcuts", icon: Keyboard },
];

const STREAM_QUALITIES = [
  { value: "auto", label: "Auto", desc: "Adapts to connection speed" },
  { value: "96", label: "Low · 96 kbps", desc: "Saves mobile data" },
  { value: "160", label: "Normal · 160 kbps", desc: "Balanced clarity & speed" },
  { value: "320", label: "High · 320 kbps", desc: "Best audio fidelity" },
];

const DOWNLOAD_QUALITIES = [
  { value: 1, label: "48 kbps" },
  { value: 2, label: "96 kbps" },
  { value: 3, label: "160 kbps" },
  { value: 4, label: "320 kbps" },
];

const SHORTCUTS = [
  { keys: "Space", desc: "Play / Pause" },
  { keys: "Ctrl + K", desc: "Focus Search" },
  { keys: "← / →", desc: "Seek ±5 seconds" },
  { keys: "Shift + ← / →", desc: "Previous / Next track" },
  { keys: "↑ / ↓", desc: "Volume ±5%" },
  { keys: "M", desc: "Mute / Unmute" },
  { keys: "L", desc: "Like / Unlike current song" },
  { keys: "F", desc: "Toggle fullscreen player" },
  { keys: "Esc", desc: "Close modal / fullscreen" },
];

function Toggle({ checked, onChange, label, description }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-white/[0.06] last:border-b-0">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-white">{label}</p>
        {description && (
          <p className="text-xs text-[#b3b3b3] mt-0.5 leading-relaxed">
            {description}
          </p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-11 h-6 rounded-full shrink-0 transition-colors cursor-pointer ${
          checked ? "bg-violet-500" : "bg-[#3a3a3a]"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

export default function SettingsModal({ isOpen, onClose }) {
  const {
    settings,
    updateSetting,
    resetSettings,
    clearRecentSearches,
    clearUserData,
  } = useSettings();
  const {
    rightPanelOpen,
    setRightPanelOpen,
    crossfadeSec,
    setCrossfadeSec,
    openAudioLab,
  } = useAudio();
  const { clearRecent, clearRecentPlayed } = useRecent();
  const { clearLibraryData } = useLibrary();
  const { clearPlaylistsData } = useUserPlaylists();
  const { clearQuickPicksData } = useQuickPicks();
  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [tab, setTab] = useState("playback");
  const [loggingOutAll, setLoggingOutAll] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const handleLogoutAllDevices = async () => {
    const token = localStorage.getItem("token");
    if (!token || loggingOutAll) return;
    setLoggingOutAll(true);
    try {
      const res = await fetch(`${API_URL2}/api/auth/logout-all`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Failed");
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      clearLibraryData();
      clearPlaylistsData();
      clearRecentPlayed();
      clearQuickPicksData();
      clearUserData();
      broadcastLogout();
      onClose();
      window.location.href = "/login";
    } catch {
      notify.error("Couldn't sign out all devices", { id: "logout-all" });
      setLoggingOutAll(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="relative w-full max-w-2xl xl:max-w-3xl h-[min(600px,90dvh)] bg-[#181818] border border-white/10 rounded-xl shadow-2xl overflow-hidden flex flex-col text-white"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08] shrink-0">
              <h2 className="text-lg font-bold tracking-tight">Settings</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#b3b3b3] hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div className="flex flex-col sm:flex-row flex-1 min-h-0">
              {/* Left Tabs */}
              <nav className="flex sm:flex-col gap-1 p-3 border-b sm:border-b-0 sm:border-r border-white/[0.06] sm:w-48 shrink-0 overflow-x-auto scrollbar-hide">
                {TABS.map(({ id, label, icon: Icon }) => {
                  const active = tab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTab(id)}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-semibold transition cursor-pointer shrink-0 text-left ${
                        active
                          ? "bg-white/[0.12] text-white"
                          : "text-[#b3b3b3] hover:text-white hover:bg-white/[0.06]"
                      }`}
                    >
                      <Icon size={15} className={active ? "text-violet-400" : ""} />
                      {label}
                    </button>
                  );
                })}
              </nav>

              {/* Right Content */}
              <div className="flex-1 overflow-y-auto studio-scroll p-4 sm:p-6 space-y-5">
                {tab === "playback" && (
                  <>
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#b3b3b3] mb-3">
                        Streaming Quality
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {STREAM_QUALITIES.map((q) => {
                          const active = settings.streamQuality === q.value;
                          return (
                            <button
                              key={q.value}
                              type="button"
                              onClick={() => {
                                updateSetting("streamQuality", q.value);
                                notify.success(`Streaming quality set to ${q.label}`, {
                                  id: "settings",
                                });
                              }}
                              className={`p-3 rounded-lg border text-left transition cursor-pointer ${
                                active
                                  ? "border-violet-500 bg-violet-500/15"
                                  : "border-white/[0.08] bg-[#222222] hover:bg-[#2a2a2a]"
                              }`}
                            >
                              <p className="text-sm font-semibold text-white">
                                {q.label}
                              </p>
                              <p className="text-[11px] text-[#b3b3b3] mt-0.5">
                                {q.desc}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#b3b3b3] mb-3">
                        Default Download Quality
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {DOWNLOAD_QUALITIES.map((q) => {
                          const active = settings.downloadQuality === q.value;
                          return (
                            <button
                              key={q.value}
                              type="button"
                              onClick={() => {
                                updateSetting("downloadQuality", q.value);
                                notify.success(`Download quality: ${q.label}`, {
                                  id: "settings",
                                });
                              }}
                              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                                active
                                  ? "bg-white text-black"
                                  : "bg-[#262626] text-white hover:bg-[#323232]"
                              }`}
                            >
                              {q.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#b3b3b3] mb-3">
                        Crossfade Songs
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {CROSSFADE_OPTIONS.map((sec) => {
                          const active = crossfadeSec === sec;
                          return (
                            <button
                              key={sec}
                              type="button"
                              onClick={() => setCrossfadeSec(sec)}
                              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold tabular-nums transition cursor-pointer ${
                                active
                                  ? "bg-white text-black"
                                  : "bg-[#262626] text-white hover:bg-[#323232]"
                              }`}
                            >
                              {sec === 0 ? "Off" : `${sec}s`}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-[#222222] border border-violet-500/20">
                      <div>
                        <p className="text-sm font-semibold text-white">
                          Equalizer, Visualizer & Sleep Timer
                        </p>
                        <p className="text-xs text-[#b3b3b3] mt-0.5">
                          Tune 5-band Web Audio EQ presets or schedule fade-out sleep stop.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          openAudioLab("eq");
                        }}
                        className="px-4 py-2 rounded-full studio-gradient-btn text-xs font-semibold text-white shrink-0 cursor-pointer btn-press"
                      >
                        Open Audio Lab
                      </button>
                    </div>

                    <div>
                      <Toggle
                        checked={settings.autoplay}
                        onChange={(v) => updateSetting("autoplay", v)}
                        label="Autoplay recommendations"
                        description="Automatically queue similar tracks when playing a single song."
                      />
                    </div>
                  </>
                )}

                {tab === "appearance" && (
                  <div>
                    <Toggle
                      checked={settings.ambientColors}
                      onChange={(v) => updateSetting("ambientColors", v)}
                      label="Dynamic ambient colors"
                      description="Tint Home and detail headers smoothly using album artwork colors."
                    />
                    <Toggle
                      checked={settings.showCanvas}
                      onChange={(v) => updateSetting("showCanvas", v)}
                      label="Canvas video loops"
                      description="Play looping visuals in Now Playing and fullscreen (turn off to save data)."
                    />
                    <Toggle
                      checked={rightPanelOpen}
                      onChange={(v) => setRightPanelOpen(v)}
                      label="Now Playing panel"
                      description="Show the right-hand artwork, artist, and queue sidebar on desktop."
                    />
                  </div>
                )}

                {tab === "storage" && (
                  <div className="space-y-3">
                    {(canInstall || isIOS || isInstalled) && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-[#222222] border border-violet-500/20">
                        <div>
                          <p className="text-sm font-semibold text-white">
                            Spodcast App (PWA)
                          </p>
                          <p className="text-xs text-[#b3b3b3] mt-0.5">
                            {isInstalled
                              ? "Already installed on this device."
                              : isIOS
                              ? "Tap Share → Add to Home Screen to install."
                              : "Install Spodcast for instant launch and fullscreen app experience."}
                          </p>
                        </div>
                        {!isInstalled && !isIOS && (
                          <button
                            type="button"
                            onClick={async () => {
                              const outcome = await promptInstall();
                              if (outcome === "accepted") {
                                notify.success("Spodcast installed!", { id: "pwa-install" });
                              }
                            }}
                            className="px-4 py-2 rounded-full studio-gradient-btn text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 btn-press"
                          >
                            <Download size={13} />
                            Install
                          </button>
                        )}
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-[#222222]">
                      <div>
                        <p className="text-sm font-semibold text-white">
                          Search history
                        </p>
                        <p className="text-xs text-[#b3b3b3] mt-0.5">
                          Remove synced recent search terms from your account.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={clearRecentSearches}
                        className="px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 btn-press"
                      >
                        <Trash2 size={13} />
                        Clear
                      </button>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-[#222222]">
                      <div>
                        <p className="text-sm font-semibold text-white">
                          Recently played history
                        </p>
                        <p className="text-xs text-[#b3b3b3] mt-0.5">
                          Clear your synced Jump Back In listening history.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={clearRecent}
                        className="px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 btn-press"
                      >
                        <Trash2 size={13} />
                        Clear
                      </button>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-[#222222]">
                      <div>
                        <p className="text-sm font-semibold text-white">
                          Reset all settings
                        </p>
                        <p className="text-xs text-[#b3b3b3] mt-0.5">
                          Restore streaming, canvas, and appearance preferences to defaults.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={resetSettings}
                        className="px-3.5 py-2 rounded-full border border-white/15 hover:bg-white/10 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 btn-press"
                      >
                        <RotateCcw size={13} />
                        Reset
                      </button>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-[#222222] border border-red-500/15">
                      <div>
                        <p className="text-sm font-semibold text-white">
                          Sign out of all devices
                        </p>
                        <p className="text-xs text-[#b3b3b3] mt-0.5">
                          Immediately revoke active sessions on every phone and browser.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={loggingOutAll}
                        onClick={handleLogoutAllDevices}
                        className="px-3.5 py-2 rounded-full bg-red-500/15 hover:bg-red-500/25 text-red-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60 btn-press"
                      >
                        <LogOut size={13} />
                        {loggingOutAll ? "Signing out..." : "Sign out all"}
                      </button>
                    </div>
                  </div>
                )}

                {tab === "shortcuts" && (
                  <div className="divide-y divide-white/[0.06]">
                    {SHORTCUTS.map((s) => (
                      <div
                        key={s.keys}
                        className="flex items-center justify-between py-2.5 text-sm"
                      >
                        <span className="text-[#d4d4d8]">{s.desc}</span>
                        <kbd className="px-2 py-1 rounded bg-[#2a2a2a] border border-white/10 text-[11px] font-semibold text-white">
                          {s.keys}
                        </kbd>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
