import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  SlidersHorizontal,
  Sparkles,
  Blend,
  Moon,
  ChevronRight,
} from "lucide-react";
import { useAudio } from "@/context/AudioContext";
import Tooltip from "./Tooltip";

const FX_PRESETS = [
  { key: "normal", label: "Off" },
  { key: "classic", label: "Classic" },
  { key: "deep", label: "Deep" },
  { key: "hall", label: "Hall" },
  { key: "nightcore", label: "Nightcore" },
];

const SLEEP_OPTIONS = [
  { value: null, label: "Off" },
  { value: "track", label: "End of song" },
  { value: 15, label: "15m" },
  { value: 30, label: "30m" },
  { value: 60, label: "60m" },
];

export default function QuickAudioControls() {
  const {
    slowedReverbEnabled,
    slowedReverbPreset,
    applySlowedReverbPreset,
    crossfadeSec,
    setCrossfadeSec,
    sleepTimer,
    startSleepTimer,
    cancelSleepTimer,
  } = useAudio();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [countdown, setCountdown] = useState("");
  const wrapRef = useRef(null);

  const hasActive = Boolean(
    slowedReverbEnabled || crossfadeSec > 0 || sleepTimer?.mode
  );

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (sleepTimer?.mode !== "time" || !sleepTimer?.endsAt) {
      setCountdown("");
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((sleepTimer.endsAt - Date.now()) / 1000));
      const m = Math.floor(rem / 60);
      const s = String(rem % 60).padStart(2, "0");
      setCountdown(`${m}:${s}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [sleepTimer?.mode, sleepTimer?.endsAt]);

  const activeFxKey = slowedReverbEnabled ? slowedReverbPreset || "classic" : "normal";

  const handleSleepSelect = (val) => {
    if (val === null) cancelSleepTimer();
    else startSleepTimer(val);
  };

  const isSleepSelected = (val) => {
    if (val === null) return !sleepTimer?.mode;
    if (val === "track") return sleepTimer?.mode === "track";
    return sleepTimer?.mode === "time" && sleepTimer?.minutes === val;
  };

  return (
    <div ref={wrapRef} className="relative">
      <Tooltip content="Audio FX · Crossfade · Sleep Timer">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Audio effects, crossfade and sleep timer"
          className={`relative p-2 rounded-full transition cursor-pointer ${
            open || hasActive
              ? "text-violet-300 bg-violet-500/15"
              : "text-zinc-400 hover:text-white hover:bg-white/[0.08]"
          }`}
        >
          <SlidersHorizontal size={16} />
          {hasActive && !open && (
            <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-violet-400" />
          )}
        </button>
      </Tooltip>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="absolute right-0 bottom-[calc(100%+12px)] z-[95] w-[300px] rounded-2xl bg-[#1a1a22]/98 backdrop-blur-xl border border-white/12 shadow-[0_20px_60px_rgba(0,0,0,0.8)] p-4 space-y-4"
          >
            {/* Slowed + Reverb */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                  <Sparkles size={13} className="text-fuchsia-300" />
                  Slowed + Reverb
                </span>
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                    slowedReverbEnabled
                      ? "bg-fuchsia-500/20 text-fuchsia-200"
                      : "bg-white/[0.06] text-zinc-400"
                  }`}
                >
                  {slowedReverbEnabled ? activeFxKey : "Off"}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {FX_PRESETS.map((p) => {
                  const active = activeFxKey === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => applySlowedReverbPreset(p.key)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                        active
                          ? "bg-white text-black"
                          : "bg-white/[0.08] text-white/85 hover:bg-white/[0.15]"
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="h-px bg-white/[0.08]" />

            {/* Crossfade */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                  <Blend size={13} className="text-violet-300" />
                  Crossfade
                </span>
                <span className="text-[11px] font-mono tabular-nums text-violet-200 font-semibold">
                  {crossfadeSec > 0 ? `${crossfadeSec}s` : "Off"}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={12}
                step={1}
                value={crossfadeSec || 0}
                onChange={(e) => setCrossfadeSec(Number(e.target.value))}
                aria-label="Crossfade seconds"
                className="w-full accent-violet-400 h-1.5 bg-white/15 rounded-full cursor-pointer"
              />
            </div>

            <div className="h-px bg-white/[0.08]" />

            {/* Sleep Timer */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                  <Moon size={13} className="text-indigo-300" />
                  Sleep Timer
                </span>
                {sleepTimer?.mode && (
                  <span className="text-[11px] font-mono tabular-nums text-indigo-200 font-semibold">
                    {sleepTimer.mode === "track" ? "End of song" : countdown}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SLEEP_OPTIONS.map((opt) => {
                  const active = isSleepSelected(opt.value);
                  return (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onClick={() => handleSleepSelect(opt.value)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                        active
                          ? "bg-white text-black"
                          : "bg-white/[0.08] text-white/85 hover:bg-white/[0.15]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="h-px bg-white/[0.08]" />

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate("/settings?tab=audio");
              }}
              className="w-full flex items-center justify-between text-xs font-semibold text-zinc-300 hover:text-white transition cursor-pointer pt-0.5"
            >
              <span>Full EQ &amp; Audio Lab</span>
              <ChevronRight size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
