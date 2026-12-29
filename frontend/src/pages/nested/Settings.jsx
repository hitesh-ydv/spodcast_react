import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Sliders,
  SlidersHorizontal,
  Blend,
  Waves,
  Moon,
  Palette,
  Database,
  Keyboard,
  RotateCcw,
  Trash2,
  LogOut,
  Download,
  Activity,
} from "lucide-react";
import { useSettings } from "@/context/SettingsContext";
import { useAudio } from "@/context/AudioContext";
import { useRecent } from "@/context/RecentContext";
import { useLibrary } from "@/context/LibraryContext";
import { useQuickPicks } from "@/context/QuickPicksContext";
import { useUserPlaylists } from "@/context/UserPlaylistsContext";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import {
  EQ_BANDS,
  EQ_PRESETS,
  CROSSFADE_MIN,
  CROSSFADE_MAX,
  CROSSFADE_QUICK_PRESETS,
  INTRO_SKIP_MIN,
  INTRO_SKIP_MAX,
  INTRO_SKIP_QUICK_PRESETS,
  SPEED_MIN,
  SPEED_MAX,
  REVERB_DECAY_MIN,
  REVERB_DECAY_MAX,
  REVERB_TONE_MIN,
  REVERB_TONE_MAX,
  SLOWED_REVERB_PRESETS,
  SLEEP_TIMER_OPTIONS,
} from "@/utils/audioEngine";
import { broadcastLogout } from "@/utils/logoutChannel";
import { notify } from "@/utils/toast";

const API_URL2 = import.meta.env.VITE_API_URL2;

const TABS = [
  { id: "playback", label: "Playback", icon: Sliders },
  { id: "eq", label: "Equalizer", icon: SlidersHorizontal },
  { id: "fx", label: "Slowed + Reverb", icon: Waves },
  { id: "crossfade", label: "Crossfade", icon: Blend },
  { id: "sleep", label: "Sleep Timer", icon: Moon },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "storage", label: "Data & Storage", icon: Database },
  { id: "shortcuts", label: "Shortcuts", icon: Keyboard },
];

const VALID_TABS = new Set(TABS.map((t) => t.id));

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

function formatRemaining(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = String(totalSec % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

function Toggle({ checked, onChange, label, description }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5 border-b border-white/[0.06] last:border-b-0">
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

export default function Settings() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get("tab");
  const [tab, setTab] = useState(VALID_TABS.has(initialTab) ? initialTab : "playback");
  const [loggingOutAll, setLoggingOutAll] = useState(false);
  const [now, setNow] = useState(Date.now());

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
    previewMixNow,
    visualizerEnabled,
    setVisualizerEnabled,
    slowedReverbEnabled,
    setSlowedReverbEnabled,
    slowedReverbPreset,
    applySlowedReverbPreset,
    playbackSpeed,
    setPlaybackSpeed,
    reverbWet,
    setReverbWet,
    reverbDecay,
    setReverbDecay,
    reverbToneHz,
    setReverbToneHz,
    preservePitch,
    setPreservePitch,
    resetSlowedReverb,
    sleepTimer,
    startSleepTimer,
    cancelSleepTimer,
  } = useAudio();
  const { clearRecent, clearRecentPlayed } = useRecent();
  const { clearLibraryData } = useLibrary();
  const { clearQuickPicksData } = useQuickPicks();
  const { clearPlaylistsData } = useUserPlaylists();
  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();

  useEffect(() => {
    const paramTab = searchParams.get("tab");
    if (paramTab && VALID_TABS.has(paramTab) && paramTab !== tab) {
      setTab(paramTab);
    }
  }, [searchParams]);

  useEffect(() => {
    if (tab !== "sleep" || sleepTimer.mode !== "time" || !sleepTimer.endsAt) {
      return;
    }
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [tab, sleepTimer.mode, sleepTimer.endsAt]);

  const handleSelectTab = (nextTab) => {
    setTab(nextTab);
    setSearchParams(nextTab === "playback" ? {} : { tab: nextTab }, {
      replace: true,
    });
  };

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
      window.location.href = "/login";
    } catch {
      notify.error("Couldn't sign out all devices", { id: "logout-all" });
      setLoggingOutAll(false);
    }
  };

  return (
    <div className="min-h-full bg-[#121212] px-4 sm:px-6 md:px-8 2xl:px-10 pt-5 sm:pt-7 pb-14 fade-up-soft">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="pb-4 border-b border-white/[0.08]">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            Settings
          </h1>
          <p className="text-xs sm:text-sm text-[#b3b3b3] mt-1">
            Playback quality, 5-band Equalizer, Apple Music-style Crossfade, Sleep Timer, and app preferences.
          </p>
        </div>

        {/* Inline Responsive Layout inside MiddleSection */}
        <div className="flex flex-col md:flex-row gap-6 items-start">
          {/* Sub-navigation: horizontal chips on phone/tablet, vertical sidebar on md+ */}
          <nav className="w-full md:w-52 shrink-0 flex md:flex-col gap-1.5 overflow-x-auto scrollbar-hide pb-1 md:pb-0 md:sticky md:top-5">
            {TABS.map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              const hasActiveDot =
                (id === "eq" && eqEnabled) ||
                (id === "fx" && slowedReverbEnabled) ||
                (id === "crossfade" && crossfadeSec > 0) ||
                (id === "sleep" && Boolean(sleepTimer.mode));
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectTab(id)}
                  className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg text-[13px] font-semibold transition cursor-pointer shrink-0 whitespace-nowrap text-left ${
                    active
                      ? "bg-white/[0.12] text-white"
                      : "text-[#b3b3b3] hover:text-white hover:bg-white/[0.06]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      size={16}
                      className={active ? "text-violet-400" : ""}
                    />
                    <span>{label}</span>
                  </span>
                  {hasActiveDot && (
                    <span className="w-1.5 h-1.5 rounded-full bg-violet-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Main Settings Content Panel */}
          <div className="flex-1 w-full min-w-0 space-y-6">
            {tab === "playback" && (
              <>
                <section className="rounded-xl bg-[#181818] border border-white/[0.06] p-4 sm:p-5 space-y-4">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[#b3b3b3]">
                    Streaming Quality
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                          className={`p-3.5 rounded-lg border text-left transition cursor-pointer ${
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
                </section>

                <section className="rounded-xl bg-[#181818] border border-white/[0.06] p-4 sm:p-5 space-y-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[#b3b3b3]">
                    Default Download Quality
                  </h2>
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
                          className={`px-4 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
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
                </section>

                <section className="rounded-xl bg-[#181818] border border-white/[0.06] px-4 sm:px-5 py-1">
                  <Toggle
                    checked={settings.autoplay}
                    onChange={(v) => updateSetting("autoplay", v)}
                    label="Autoplay recommendations"
                    description="Automatically queue similar tracks when playing a single song."
                  />
                </section>
              </>
            )}

            {tab === "eq" && (
              <section className="rounded-xl bg-[#181818] border border-white/[0.06] p-4 sm:p-6 space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      5-Band Equalizer
                    </h2>
                    <p className="text-xs text-[#b3b3b3] mt-0.5">
                      Soft limiter keeps Bass Boost & Club distortion-free. Keep Flat/Off to hear maximum contrast during Crossfade warm mixing.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={resetEq}
                      aria-label="Reset equalizer"
                      className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[#b3b3b3] hover:text-white transition cursor-pointer"
                    >
                      <RotateCcw size={15} />
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={eqEnabled}
                      onClick={() => setEqEnabled(!eqEnabled)}
                      className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer ${
                        eqEnabled ? "bg-violet-500" : "bg-[#3a3a3a]"
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${
                          eqEnabled ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Presets */}
                <div className="flex flex-wrap gap-2">
                  {Object.entries(EQ_PRESETS).map(([key, preset]) => {
                    const active = eqPreset === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => applyEqPreset(key)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                          active
                            ? "bg-violet-500 text-white"
                            : "bg-[#262626] text-zinc-200 hover:bg-[#323232]"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  {eqPreset === "custom" && (
                    <span className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-violet-500/20 text-violet-300 border border-violet-500/35">
                      Custom
                    </span>
                  )}
                </div>

                {/* 5 Vertical Sliders */}
                <div
                  className={`grid grid-cols-5 gap-2 sm:gap-3.5 transition-opacity ${
                    eqEnabled ? "opacity-100" : "opacity-55"
                  }`}
                >
                  {EQ_BANDS.map((band, idx) => {
                    const val = Number(eqGains[idx]) || 0;
                    return (
                      <div
                        key={band.key}
                        className="flex flex-col items-center gap-2 bg-[#222222] rounded-xl py-4 px-1.5 border border-white/[0.06]"
                      >
                        <span className="text-[11px] sm:text-xs font-bold text-violet-300 tabular-nums">
                          {val > 0 ? `+${val}` : val}dB
                        </span>

                        <div className="relative h-36 sm:h-40 w-full flex items-center justify-center">
                          <input
                            type="range"
                            min="-12"
                            max="12"
                            step="1"
                            value={val}
                            aria-label={`${band.label} gain`}
                            onChange={(e) => {
                              if (!eqEnabled) setEqEnabled(true);
                              setEqBandGain(idx, Number(e.target.value));
                            }}
                            style={{ width: "126px" }}
                            className="shrink-0 -rotate-90 accent-violet-500 cursor-pointer"
                          />
                        </div>

                        <span className="text-[10px] sm:text-[11px] font-semibold text-[#b3b3b3] tabular-nums">
                          {band.label}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Visualizer Toggle */}
                <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Activity size={17} className="text-violet-400 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold text-white">
                        Beat-reactive visualizer
                      </p>
                      <p className="text-xs text-[#b3b3b3]">
                        Shows live bars & bass halo inside Fullscreen Player.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={visualizerEnabled}
                    onClick={() => setVisualizerEnabled(!visualizerEnabled)}
                    className={`relative w-11 h-6 rounded-full shrink-0 transition-colors cursor-pointer ${
                      visualizerEnabled ? "bg-violet-500" : "bg-[#3a3a3a]"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${
                        visualizerEnabled ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </section>
            )}

            {tab === "fx" && (
              <section className="rounded-xl bg-[#181818] border border-white/[0.06] p-4 sm:p-6 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      Slowed + Reverb
                    </h2>
                    <p className="text-xs text-[#b3b3b3] mt-1 leading-relaxed">
                      Authentic vinyl pitch-down slow-motion blended with a stereo studio convolution hall reverb — 100% browser-side.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={resetSlowedReverb}
                      aria-label="Reset Slowed and Reverb"
                      className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[#b3b3b3] hover:text-white transition cursor-pointer"
                    >
                      <RotateCcw size={15} />
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={slowedReverbEnabled}
                      onClick={() => {
                        if (
                          !slowedReverbEnabled &&
                          slowedReverbPreset === "normal" &&
                          playbackSpeed === 1 &&
                          reverbWet <= 0.01
                        ) {
                          applySlowedReverbPreset("classic");
                        } else {
                          setSlowedReverbEnabled(!slowedReverbEnabled);
                        }
                      }}
                      className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer ${
                        slowedReverbEnabled ? "bg-violet-500" : "bg-[#3a3a3a]"
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${
                          slowedReverbEnabled ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Presets */}
                <div className="flex flex-wrap gap-2">
                  {Object.entries(SLOWED_REVERB_PRESETS).map(([key, preset]) => {
                    const active = slowedReverbPreset === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => applySlowedReverbPreset(key)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                          active
                            ? "bg-violet-500 text-white"
                            : "bg-[#262626] text-zinc-200 hover:bg-[#323232]"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  {slowedReverbPreset === "custom" && (
                    <span className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-violet-500/20 text-violet-300 border border-violet-500/35">
                      Custom
                    </span>
                  )}
                </div>

                {/* Sliders */}
                <div
                  className={`space-y-4 transition-opacity ${
                    slowedReverbEnabled ? "opacity-100" : "opacity-60"
                  }`}
                >
                  <div className="bg-[#222222] rounded-xl p-4 border border-white/[0.06] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white">
                        Playback Speed
                      </span>
                      <span className="text-xs font-black text-violet-300 tabular-nums px-2.5 py-0.5 rounded-full bg-violet-500/15 border border-violet-500/30">
                        {playbackSpeed.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={SPEED_MIN}
                      max={SPEED_MAX}
                      step="0.01"
                      value={playbackSpeed}
                      aria-label="Playback speed"
                      onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                      className="w-full accent-violet-500 cursor-pointer"
                    />
                    <div className="flex justify-between text-[11px] font-medium text-[#b3b3b3] tabular-nums">
                      <span>0.65× Slow</span>
                      <span>1.00× Normal</span>
                      <span>1.35× Fast</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="bg-[#222222] rounded-xl p-4 border border-white/[0.06] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">
                          Reverb Mix
                        </span>
                        <span className="text-xs font-bold text-violet-300 tabular-nums">
                          {Math.round(reverbWet * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="0.85"
                        step="0.01"
                        value={reverbWet}
                        aria-label="Reverb mix"
                        onChange={(e) => setReverbWet(Number(e.target.value))}
                        className="w-full accent-violet-500 cursor-pointer"
                      />
                    </div>

                    <div className="bg-[#222222] rounded-xl p-4 border border-white/[0.06] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">
                          Room Decay
                        </span>
                        <span className="text-xs font-bold text-violet-300 tabular-nums">
                          {reverbDecay.toFixed(1)}s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={REVERB_DECAY_MIN}
                        max={REVERB_DECAY_MAX}
                        step="0.1"
                        value={reverbDecay}
                        aria-label="Reverb room decay seconds"
                        onChange={(e) => setReverbDecay(Number(e.target.value))}
                        className="w-full accent-violet-500 cursor-pointer"
                      />
                    </div>

                    <div className="bg-[#222222] rounded-xl p-4 border border-white/[0.06] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">
                          Warmth
                        </span>
                        <span className="text-xs font-bold text-violet-300 tabular-nums">
                          {(reverbToneHz / 1000).toFixed(1)}kHz
                        </span>
                      </div>
                      <input
                        type="range"
                        min={REVERB_TONE_MIN}
                        max={REVERB_TONE_MAX}
                        step="100"
                        value={reverbToneHz}
                        aria-label="Reverb warmth cutoff frequency"
                        onChange={(e) => setReverbToneHz(Number(e.target.value))}
                        className="w-full accent-violet-500 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                {/* Pitch behavior toggle */}
                <div className="rounded-xl bg-[#222222] px-4 py-1 border border-white/[0.06]">
                  <Toggle
                    checked={preservePitch}
                    onChange={setPreservePitch}
                    label="Preserve original pitch"
                    description="Keep Off for authentic dreamy slowed + reverb pitch-drop. Turn On for tempo-only speed changes."
                  />
                </div>

                <p className="text-xs text-zinc-400 bg-white/[0.04] border border-white/[0.06] rounded-lg px-4 py-3 leading-relaxed">
                  Tip: Click the <strong>Slowed + Reverb</strong> toggle button in Fullscreen Player to flip it on/off in one tap. Speed automatically pauses inside active <strong>Listen Together</strong> rooms so everyone stays synced.
                </p>
              </section>
            )}

            {tab === "crossfade" && (
              <section className="rounded-xl bg-[#181818] border border-white/[0.06] p-4 sm:p-6 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      Crossfade & Auto-Mixing
                    </h2>
                    <p className="text-xs text-[#b3b3b3] mt-1 leading-relaxed">
                      Psychoacoustic S-curve equal-power overlap with mix-only warm EQ + logarithmic low-pass sweep (`20kHz ↔ 550Hz`), silence trimming, album continuity, and Sound Check.
                    </p>
                  </div>
                  <span className="text-sm font-black text-violet-300 tabular-nums shrink-0 px-3 py-1 rounded-full bg-violet-500/15 border border-violet-500/30">
                    {crossfadeSec === 0 ? "Off" : `${crossfadeSec}s`}
                  </span>
                </div>

                {/* Crossfade Duration Slider (0–12s) */}
                <div className="space-y-2.5 bg-[#222222] rounded-xl p-4 border border-white/[0.06]">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[#b3b3b3] tabular-nums">
                    <span>Off</span>
                    <span>6s</span>
                    <span>12s</span>
                  </div>
                  <input
                    type="range"
                    min={CROSSFADE_MIN}
                    max={CROSSFADE_MAX}
                    step="1"
                    value={crossfadeSec}
                    aria-label="Crossfade duration in seconds"
                    onChange={(e) => setCrossfadeSec(Number(e.target.value))}
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {CROSSFADE_QUICK_PRESETS.map((sec) => {
                      const active = crossfadeSec === sec;
                      return (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setCrossfadeSec(sec)}
                          className={`px-3 py-1 rounded-full text-[11px] font-semibold tabular-nums transition cursor-pointer ${
                            active
                              ? "bg-white text-black"
                              : "bg-white/[0.08] text-zinc-300 hover:bg-white/[0.15]"
                          }`}
                        >
                          {sec === 0 ? "Off" : `${sec}s`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Next Song Mix-In Point Slider */}
                <div className="space-y-2.5 bg-[#222222] rounded-xl p-4 border border-white/[0.06]">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-white">
                        Next Song Mix-In Point
                      </p>
                      <p className="text-xs text-[#b3b3b3] mt-0.5 leading-relaxed">
                        Skips quiet intros during auto-crossfade (skipped on manual Play & tracks under 45s).
                      </p>
                    </div>
                    <span className="text-xs font-black text-violet-300 tabular-nums shrink-0 px-2.5 py-1 rounded-full bg-violet-500/15 border border-violet-500/30">
                      {introSkipSec === 0 ? "0:00" : `+${introSkipSec}s`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={INTRO_SKIP_MIN}
                    max={INTRO_SKIP_MAX}
                    step="1"
                    value={introSkipSec}
                    aria-label="Next song intro skip seconds"
                    onChange={(e) => setIntroSkipSec(Number(e.target.value))}
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {INTRO_SKIP_QUICK_PRESETS.map((sec) => {
                      const active = introSkipSec === sec;
                      return (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setIntroSkipSec(sec)}
                          className={`px-3 py-1 rounded-full text-[11px] font-semibold tabular-nums transition cursor-pointer ${
                            active
                              ? "bg-white text-black"
                              : "bg-white/[0.08] text-zinc-300 hover:bg-white/[0.15]"
                          }`}
                        >
                          {sec === 0 ? "0s" : `+${sec}s`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Audition Button */}
                <button
                  type="button"
                  onClick={() => previewMixNow?.()}
                  className="w-full py-3 rounded-full studio-gradient-btn text-xs sm:text-sm font-bold text-white cursor-pointer btn-press flex items-center justify-center gap-2"
                >
                  <Blend size={15} />
                  Preview Mix Now (Into Next Song)
                </button>

                {/* Smart Transition Toggles */}
                <div className="rounded-xl bg-[#222222] px-4 py-1 border border-white/[0.06]">
                  <Toggle
                    checked={bassSwapEnabled}
                    onChange={setBassSwapEnabled}
                    label="Mix-Only Warm EQ + Low-Pass Sweep"
                    description="Sweeps 20kHz ↔ 550Hz + [0..0] ↔ [+6, +3, -5, -10, -12] dB strictly during crossfade overlap."
                  />
                  <Toggle
                    checked={silenceTrimEnabled}
                    onChange={setSilenceTrimEnabled}
                    label="Silence Tail Trim"
                    description="Triggers crossfade early when a song drops below −40 dBFS near the end (no dead air)."
                  />
                  <Toggle
                    checked={albumGaplessEnabled}
                    onChange={setAlbumGaplessEnabled}
                    label="Gapless Same-Album Tracks"
                    description="Skips crossfade on consecutive tracks from the same album to keep original transitions."
                  />
                  <Toggle
                    checked={soundCheckEnabled}
                    onChange={setSoundCheckEnabled}
                    label="Sound Check (Auto Level)"
                    description="Gently matches RMS loudness between quiet and loud songs during transitions."
                  />
                </div>

                <p className="text-xs text-zinc-400 bg-white/[0.04] border border-white/[0.06] rounded-lg px-4 py-3 leading-relaxed">
                  Crossfade automatically pauses during <strong>Repeat One</strong>, manual skips, and active <strong>Listen Together</strong> rooms so sync stays exact.
                </p>
              </section>
            )}

            {tab === "sleep" && (
              <section className="rounded-xl bg-[#181818] border border-white/[0.06] p-4 sm:p-6 space-y-5">
                <div>
                  <h2 className="text-base font-bold text-white">Sleep Timer</h2>
                  <p className="text-xs text-[#b3b3b3] mt-1 leading-relaxed">
                    Smoothly fades out volume over the last 5 seconds before pausing, without changing your saved volume setting.
                  </p>
                </div>

                {sleepTimer.mode && (
                  <div className="flex items-center justify-between gap-3 p-4 rounded-xl bg-violet-500/15 border border-violet-500/35">
                    <div className="flex items-center gap-3 min-w-0">
                      <Moon size={20} className="text-violet-300 shrink-0" />
                      <div>
                        <p className="text-[11px] font-semibold text-violet-200 uppercase tracking-wider">
                          Timer Active
                        </p>
                        <p className="text-xl font-black text-white tabular-nums">
                          {sleepTimer.mode === "track"
                            ? "End of track"
                            : formatRemaining((sleepTimer.endsAt || now) - now)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => cancelSleepTimer()}
                      className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {SLEEP_TIMER_OPTIONS.map((opt) => {
                    const active =
                      (opt.value === "track" && sleepTimer.mode === "track") ||
                      (typeof opt.value === "number" &&
                        sleepTimer.mode === "time" &&
                        sleepTimer.minutes === opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => startSleepTimer(opt.value)}
                        className={`py-3.5 px-3 rounded-xl border text-xs sm:text-sm font-bold transition cursor-pointer ${
                          active
                            ? "border-violet-500 bg-violet-500/20 text-white"
                            : "border-white/[0.08] bg-[#222222] text-zinc-200 hover:bg-[#2a2a2a]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {tab === "appearance" && (
              <section className="rounded-xl bg-[#181818] border border-white/[0.06] px-4 sm:px-5 py-1">
                <Toggle
                  checked={settings.ambientColors}
                  onChange={(v) => updateSetting("ambientColors", v)}
                  label="Dynamic ambient colors"
                  description="Tint Home, Right Sidebar, and detail headers smoothly using album artwork colors."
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
                  description="Show the right-hand artwork, Canvas, lyrics preview, and queue sidebar on desktop."
                />
              </section>
            )}

            {tab === "storage" && (
              <div className="space-y-3">
                {(canInstall || isIOS || isInstalled) && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#181818] border border-violet-500/20">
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

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#181818] border border-white/[0.06]">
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
                    className="px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 btn-press"
                  >
                    <Trash2 size={13} />
                    Clear
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#181818] border border-white/[0.06]">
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
                    className="px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 btn-press"
                  >
                    <Trash2 size={13} />
                    Clear
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#181818] border border-white/[0.06]">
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
                    className="px-3.5 py-2 rounded-full border border-white/15 hover:bg-white/10 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 btn-press"
                  >
                    <RotateCcw size={13} />
                    Reset
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#181818] border border-red-500/20">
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
                    className="px-3.5 py-2 rounded-full bg-red-500/15 hover:bg-red-500/25 text-red-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60 btn-press"
                  >
                    <LogOut size={13} />
                    {loggingOutAll ? "Signing out..." : "Sign out all"}
                  </button>
                </div>
              </div>
            )}

            {tab === "shortcuts" && (
              <section className="rounded-xl bg-[#181818] border border-white/[0.06] px-4 sm:px-5 divide-y divide-white/[0.06]">
                {SHORTCUTS.map((s) => (
                  <div
                    key={s.keys}
                    className="flex items-center justify-between gap-4 py-3 text-sm"
                  >
                    <span className="text-[#d4d4d8]">{s.desc}</span>
                    <kbd className="px-2.5 py-1 rounded bg-[#2a2a2a] border border-white/10 text-[11px] font-semibold text-white shrink-0">
                      {s.keys}
                    </kbd>
                  </div>
                ))}
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
