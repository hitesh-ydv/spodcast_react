import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  X,
  SlidersHorizontal,
  Moon,
  Blend,
  RotateCcw,
  Activity,
} from "lucide-react";
import { useAudio } from "@/context/AudioContext";
import {
  EQ_BANDS,
  EQ_PRESETS,
  CROSSFADE_OPTIONS,
  SLEEP_TIMER_OPTIONS,
} from "@/utils/audioEngine";

const TABS = [
  { id: "eq", label: "Equalizer", icon: SlidersHorizontal },
  { id: "crossfade", label: "Crossfade", icon: Blend },
  { id: "sleep", label: "Sleep Timer", icon: Moon },
];

function formatRemaining(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = String(totalSec % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

export default function AudioLabModal() {
  const {
    isAudioLabOpen,
    closeAudioLab,
    audioLabTab,
    setAudioLabTab,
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
  } = useAudio();

  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!isAudioLabOpen) return;
    const onKey = (e) => {
      if (e.key === "Escape") closeAudioLab();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isAudioLabOpen, closeAudioLab]);

  // Isolated 1s countdown only while modal is open with an active timed sleep timer
  useEffect(() => {
    if (!isAudioLabOpen || sleepTimer.mode !== "time" || !sleepTimer.endsAt) {
      return;
    }
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isAudioLabOpen, sleepTimer.mode, sleepTimer.endsAt]);

  return (
    <AnimatePresence>
      {isAudioLabOpen && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeAudioLab}
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="relative w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#181818] text-white shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-white/[0.08] shrink-0">
              <div>
                <h2 className="text-base font-bold tracking-tight">Audio Lab</h2>
                <p className="text-[11px] text-[#b3b3b3] mt-0.5">
                  100% browser-side · Equalizer, Crossfade & Sleep Timer
                </p>
              </div>
              <button
                type="button"
                onClick={closeAudioLab}
                aria-label="Close Audio Lab"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#b3b3b3] hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex gap-1 px-4 sm:px-6 pt-3 pb-2 border-b border-white/[0.06] overflow-x-auto scrollbar-hide shrink-0">
              {TABS.map(({ id, label, icon: Icon }) => {
                const active = audioLabTab === id;
                const badge =
                  (id === "eq" && eqEnabled) ||
                  (id === "crossfade" && crossfadeSec > 0) ||
                  (id === "sleep" && sleepTimer.mode);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAudioLabTab(id)}
                    className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer shrink-0 ${
                      active
                        ? "bg-white text-black"
                        : "bg-white/[0.06] text-[#d4d4d8] hover:bg-white/[0.12]"
                    }`}
                  >
                    <Icon size={13} />
                    <span>{label}</span>
                    {badge && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          active ? "bg-violet-600" : "bg-violet-400"
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto studio-scroll p-4 sm:p-6 space-y-5">
              {audioLabTab === "eq" && (
                <>
                  {/* Enable switch + reset */}
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-white">
                        5-Band Equalizer
                      </p>
                      <p className="text-xs text-[#b3b3b3] mt-0.5">
                        Soft limiter keeps Bass Boost & Club distortion-free.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={resetEq}
                        aria-label="Reset equalizer"
                        className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[#b3b3b3] hover:text-white transition cursor-pointer"
                      >
                        <RotateCcw size={14} />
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
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(EQ_PRESETS).map(([key, preset]) => {
                      const active = eqPreset === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => applyEqPreset(key)}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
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
                      <span className="px-3 py-1.5 rounded-full text-xs font-semibold bg-violet-500/20 text-violet-300 border border-violet-500/35">
                        Custom
                      </span>
                    )}
                  </div>

                  {/* 5-Band Sliders */}
                  <div
                    className={`grid grid-cols-5 gap-2 sm:gap-3 pt-2 transition-opacity ${
                      eqEnabled ? "opacity-100" : "opacity-50"
                    }`}
                  >
                    {EQ_BANDS.map((band, idx) => {
                      const val = Number(eqGains[idx]) || 0;
                      return (
                        <div
                          key={band.key}
                          className="flex flex-col items-center gap-2 bg-[#222222] rounded-xl py-3 px-1.5 border border-white/[0.06]"
                        >
                          <span className="text-[11px] font-bold text-violet-300 tabular-nums">
                            {val > 0 ? `+${val}` : val}dB
                          </span>

                          <div className="relative h-32 w-full flex items-center justify-center">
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
                              style={{ width: "112px" }}
                              className="shrink-0 -rotate-90 accent-violet-500 cursor-pointer"
                            />
                          </div>

                          <span className="text-[10px] font-semibold text-[#b3b3b3] tabular-nums">
                            {band.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Fullscreen Visualizer Toggle */}
                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Activity size={16} className="text-violet-400 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-white">
                          Beat-reactive visualizer
                        </p>
                        <p className="text-xs text-[#b3b3b3]">
                          Shows live bars & bass halo in Fullscreen Player.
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
                </>
              )}

              {audioLabTab === "crossfade" && (
                <div className="space-y-4">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Crossfade songs
                    </p>
                    <p className="text-xs text-[#b3b3b3] mt-1 leading-relaxed">
                      Dual-deck equal-power fade blends the next track seamlessly before the current track ends.
                    </p>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {CROSSFADE_OPTIONS.map((sec) => {
                      const active = crossfadeSec === sec;
                      return (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setCrossfadeSec(sec)}
                          className={`py-3 rounded-xl border text-center transition cursor-pointer ${
                            active
                              ? "border-violet-500 bg-violet-500/20 text-white"
                              : "border-white/[0.08] bg-[#222222] text-zinc-300 hover:bg-[#2a2a2a]"
                          }`}
                        >
                          <p className="text-sm font-bold tabular-nums">
                            {sec === 0 ? "Off" : `${sec}s`}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  <p className="text-[11px] text-zinc-400 bg-white/[0.04] border border-white/[0.06] rounded-lg px-3.5 py-2.5 leading-relaxed">
                    Crossfade automatically pauses during <strong>Repeat One</strong>, manual skips, and active <strong>Listen Together</strong> rooms so sync stays exact.
                  </p>
                </div>
              )}

              {audioLabTab === "sleep" && (
                <div className="space-y-4">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Sleep Timer
                    </p>
                    <p className="text-xs text-[#b3b3b3] mt-1 leading-relaxed">
                      Smoothly fades out volume over the last 5 seconds before pausing, without changing your saved volume setting.
                    </p>
                  </div>

                  {sleepTimer.mode && (
                    <div className="flex items-center justify-between gap-3 p-4 rounded-xl bg-violet-500/15 border border-violet-500/35">
                      <div className="flex items-center gap-3 min-w-0">
                        <Moon size={18} className="text-violet-300 shrink-0" />
                        <div>
                          <p className="text-xs font-semibold text-violet-200 uppercase tracking-wider">
                            Timer Active
                          </p>
                          <p className="text-lg font-black text-white tabular-nums">
                            {sleepTimer.mode === "track"
                              ? "End of track"
                              : formatRemaining((sleepTimer.endsAt || now) - now)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={cancelSleepTimer}
                        className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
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
                          className={`py-3 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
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
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
