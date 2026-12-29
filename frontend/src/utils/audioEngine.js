export const AUDIO_LAB_STORAGE_KEY = "spodcast:audio-lab";

export const EQ_BANDS = [
  { key: "sub", freq: 60, label: "60Hz", type: "lowshelf", q: 0.7 },
  { key: "warm", freq: 230, label: "230Hz", type: "peaking", q: 1.0 },
  { key: "vocal", freq: 910, label: "910Hz", type: "peaking", q: 1.0 },
  { key: "presence", freq: 3600, label: "3.6kHz", type: "peaking", q: 1.0 },
  { key: "air", freq: 14000, label: "14kHz", type: "highshelf", q: 0.7 },
];

export const EQ_PRESETS = {
  flat: { label: "Flat", gains: [0, 0, 0, 0, 0] },
  bass: { label: "Bass Boost", gains: [7, 4, 0, -1, 1] },
  vocal: { label: "Vocal", gains: [-2, 1, 5, 4, 1] },
  lofi: { label: "Lo-fi", gains: [4, 2, -1, -5, -7] },
  club: { label: "Club", gains: [6, 3, -1, 3, 5] },
};

export const CROSSFADE_OPTIONS = [0, 2, 3, 5, 8];

export const SLEEP_TIMER_OPTIONS = [
  { value: 15, label: "15 min" },
  { value: 30, label: "30 min" },
  { value: 45, label: "45 min" },
  { value: 60, label: "60 min" },
  { value: "track", label: "End of track" },
];

export const DEFAULT_AUDIO_PREFS = {
  eqEnabled: false,
  eqPreset: "flat",
  eqGains: [0, 0, 0, 0, 0],
  crossfadeSec: 0,
  visualizerEnabled: true,
};

export function loadAudioPrefs() {
  if (typeof window === "undefined") return DEFAULT_AUDIO_PREFS;
  try {
    const raw = localStorage.getItem(AUDIO_LAB_STORAGE_KEY);
    if (!raw) return DEFAULT_AUDIO_PREFS;
    const parsed = JSON.parse(raw);
    const gains =
      Array.isArray(parsed.eqGains) && parsed.eqGains.length === 5
        ? parsed.eqGains.map((g) => Math.max(-12, Math.min(12, Number(g) || 0)))
        : [0, 0, 0, 0, 0];
    const crossfadeSec = CROSSFADE_OPTIONS.includes(Number(parsed.crossfadeSec))
      ? Number(parsed.crossfadeSec)
      : 0;
    const eqPreset =
      parsed.eqPreset === "custom" || EQ_PRESETS[parsed.eqPreset]
        ? parsed.eqPreset
        : "flat";
    return {
      eqEnabled: Boolean(parsed.eqEnabled),
      eqPreset,
      eqGains: gains,
      crossfadeSec,
      visualizerEnabled:
        parsed.visualizerEnabled === undefined
          ? true
          : Boolean(parsed.visualizerEnabled),
    };
  } catch {
    return DEFAULT_AUDIO_PREFS;
  }
}

export function saveAudioPrefs(prefs) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(AUDIO_LAB_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

// Precomputed equal-power curves (no volume dip at crossfade midpoint)
const CURVE_POINTS = 64;
const FADE_OUT_CURVE = new Float32Array(CURVE_POINTS);
const FADE_IN_CURVE = new Float32Array(CURVE_POINTS);
for (let i = 0; i < CURVE_POINTS; i++) {
  const t = i / (CURVE_POINTS - 1);
  FADE_OUT_CURVE[i] = Math.cos(t * Math.PI * 0.5);
  FADE_IN_CURVE[i] = Math.sin(t * Math.PI * 0.5);
}

class SpodcastAudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.failed = false;
    this.sourceA = null;
    this.sourceB = null;
    this.gainA = null;
    this.gainB = null;
    this.filters = [];
    this.limiter = null;
    this.masterGain = null;
    this.analyser = null;
  }

  init(audioA, audioB) {
    if (this.ready) return true;
    if (this.failed || !audioA || !audioB) return false;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      this.failed = true;
      return false;
    }

    try {
      const ctx = new AudioCtx();
      const sourceA = ctx.createMediaElementSource(audioA);
      const sourceB = ctx.createMediaElementSource(audioB);

      const gainA = ctx.createGain();
      const gainB = ctx.createGain();
      gainA.gain.value = 1;
      gainB.gain.value = 0;

      sourceA.connect(gainA);
      sourceB.connect(gainB);

      // 5-band EQ chain
      const filters = EQ_BANDS.map((band) => {
        const f = ctx.createBiquadFilter();
        f.type = band.type;
        f.frequency.value = band.freq;
        f.Q.value = band.q;
        f.gain.value = 0;
        return f;
      });

      gainA.connect(filters[0]);
      gainB.connect(filters[0]);
      for (let i = 0; i < filters.length - 1; i++) {
        filters[i].connect(filters[i + 1]);
      }

      // Gentle soft-limiter to prevent digital clipping on Bass Boost / Club presets
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 12;
      limiter.ratio.value = 4;
      limiter.attack.value = 0.005;
      limiter.release.value = 0.15;

      const masterGain = ctx.createGain();
      masterGain.gain.value = 1;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      analyser.minDecibels = -85;
      analyser.maxDecibels = -18;

      filters[filters.length - 1].connect(limiter);
      limiter.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      this.ctx = ctx;
      this.sourceA = sourceA;
      this.sourceB = sourceB;
      this.gainA = gainA;
      this.gainB = gainB;
      this.filters = filters;
      this.limiter = limiter;
      this.masterGain = masterGain;
      this.analyser = analyser;
      this.ready = true;
      return true;
    } catch {
      this.failed = true;
      return false;
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  getDeckGain(deck) {
    return deck === "B" ? this.gainB : this.gainA;
  }

  setActiveDeckImmediate(activeDeck) {
    if (!this.ready || !this.ctx) return;
    const now = this.ctx.currentTime;
    const gA = this.gainA.gain;
    const gB = this.gainB.gain;
    gA.cancelScheduledValues(now);
    gB.cancelScheduledValues(now);
    gA.setValueAtTime(activeDeck === "A" ? 1 : 0, now);
    gB.setValueAtTime(activeDeck === "B" ? 1 : 0, now);
  }

  rampEqualPowerCrossfade(fromDeck, toDeck, durationSec) {
    if (!this.ready || !this.ctx || durationSec <= 0) return;
    const fromGain = this.getDeckGain(fromDeck)?.gain;
    const toGain = this.getDeckGain(toDeck)?.gain;
    if (!fromGain || !toGain) return;

    const now = this.ctx.currentTime;
    fromGain.cancelScheduledValues(now);
    toGain.cancelScheduledValues(now);
    fromGain.setValueCurveAtTime(FADE_OUT_CURVE, now, durationSec);
    toGain.setValueCurveAtTime(FADE_IN_CURVE, now, durationSec);
  }

  setEqGains(gains, enabled = true) {
    if (!this.ready || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.filters.forEach((filter, idx) => {
      const target = enabled
        ? Math.max(-12, Math.min(12, Number(gains?.[idx]) || 0))
        : 0;
      filter.gain.setTargetAtTime(target, now, 0.04);
    });
  }

  setMasterVolume(vol01) {
    if (!this.ready || !this.ctx) return;
    const clamped = Math.max(0, Math.min(1, Number(vol01) || 0));
    const g = this.masterGain.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(clamped, now, 0.02);
  }

  fadeMasterTo(target01, durationSec) {
    if (!this.ready || !this.ctx) return;
    const g = this.masterGain.gain;
    const now = this.ctx.currentTime;
    const currentVal = Math.max(0.0001, g.value);
    g.cancelScheduledValues(now);
    g.setValueAtTime(currentVal, now);
    g.linearRampToValueAtTime(
      Math.max(0, Math.min(1, Number(target01) || 0)),
      now + Math.max(0.1, durationSec)
    );
  }

  cancelMasterFade(restoreVol01) {
    if (!this.ready || !this.ctx) return;
    const g = this.masterGain.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0, Math.min(1, Number(restoreVol01) || 0)), now);
  }

  getAnalyser() {
    return this.ready ? this.analyser : null;
  }
}

export const audioEngine = new SpodcastAudioEngine();
