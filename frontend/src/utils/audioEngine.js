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

export const CROSSFADE_MIN = 0;
export const CROSSFADE_MAX = 12;
export const CROSSFADE_QUICK_PRESETS = [0, 3, 6, 9, 12];
export const INTRO_SKIP_MIN = 0;
export const INTRO_SKIP_MAX = 12;
export const INTRO_SKIP_QUICK_PRESETS = [0, 5, 8, 10];

export const SPEED_MIN = 0.65;
export const SPEED_MAX = 1.35;
export const REVERB_DECAY_MIN = 0.8;
export const REVERB_DECAY_MAX = 6.0;
export const REVERB_TONE_MIN = 1200;
export const REVERB_TONE_MAX = 8000;

export const SLOWED_REVERB_PRESETS = {
  normal: {
    label: "Normal",
    speed: 1.0,
    reverbWet: 0,
    reverbDecay: 2.4,
    reverbToneHz: 4200,
    preservePitch: true,
  },
  classic: {
    label: "Slowed + Reverb",
    speed: 0.84,
    reverbWet: 0.36,
    reverbDecay: 3.2,
    reverbToneHz: 3600,
    preservePitch: false,
  },
  deep: {
    label: "Deep Slowed",
    speed: 0.76,
    reverbWet: 0.48,
    reverbDecay: 4.2,
    reverbToneHz: 2800,
    preservePitch: false,
  },
  hall: {
    label: "Hall Reverb",
    speed: 1.0,
    reverbWet: 0.32,
    reverbDecay: 3.6,
    reverbToneHz: 4800,
    preservePitch: true,
  },
  nightcore: {
    label: "Nightcore",
    speed: 1.22,
    reverbWet: 0.08,
    reverbDecay: 1.6,
    reverbToneHz: 6200,
    preservePitch: false,
  },
};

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
  introSkipSec: 6,
  bassSwapEnabled: true,
  silenceTrimEnabled: true,
  albumGaplessEnabled: true,
  soundCheckEnabled: true,
  visualizerEnabled: true,
  slowedReverbEnabled: false,
  slowedReverbPreset: "normal",
  playbackSpeed: 1.0,
  reverbWet: 0,
  reverbDecay: 3.2,
  reverbToneHz: 3600,
  preservePitch: false,
};

function clampCrossfade(val) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return 0;
  return Math.max(CROSSFADE_MIN, Math.min(CROSSFADE_MAX, n));
}

function clampIntroSkip(val) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return 6;
  return Math.max(INTRO_SKIP_MIN, Math.min(INTRO_SKIP_MAX, n));
}

export function clampPlaybackSpeed(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 1.0;
  return Math.round(Math.max(SPEED_MIN, Math.min(SPEED_MAX, n)) * 100) / 100;
}

export function clampReverbWet(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round(Math.max(0, Math.min(0.85, n)) * 100) / 100;
}

export function clampReverbDecay(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 3.2;
  return Math.round(Math.max(REVERB_DECAY_MIN, Math.min(REVERB_DECAY_MAX, n)) * 10) / 10;
}

export function clampReverbToneHz(val) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return 3600;
  return Math.max(REVERB_TONE_MIN, Math.min(REVERB_TONE_MAX, n));
}

export function applyAudioElementSpeed(el, { speed = 1.0, preservePitch = true } = {}) {
  if (!el) return;
  const clamped = clampPlaybackSpeed(speed);
  const keepPitch = Boolean(preservePitch);
  try {
    if ("preservesPitch" in el) el.preservesPitch = keepPitch;
    if ("mozPreservesPitch" in el) el.mozPreservesPitch = keepPitch;
    if ("webkitPreservesPitch" in el) el.webkitPreservesPitch = keepPitch;
    if (Math.abs((el.playbackRate || 1) - clamped) > 0.001) {
      el.playbackRate = clamped;
    }
    el.defaultPlaybackRate = clamped;
  } catch {
    // Ignore unsupported pitch properties on older browsers
  }
}

export function sanitizeAudioPrefs(parsed) {
  if (!parsed || typeof parsed !== "object") return { ...DEFAULT_AUDIO_PREFS };
  const gains =
    Array.isArray(parsed.eqGains) && parsed.eqGains.length === 5
      ? parsed.eqGains.map((g) => Math.max(-12, Math.min(12, Number(g) || 0)))
      : [0, 0, 0, 0, 0];
  const eqPreset =
    parsed.eqPreset === "custom" || EQ_PRESETS[parsed.eqPreset]
      ? parsed.eqPreset
      : "flat";
  const slowedReverbPreset =
    parsed.slowedReverbPreset === "custom" ||
    SLOWED_REVERB_PRESETS[parsed.slowedReverbPreset]
      ? parsed.slowedReverbPreset
      : "normal";
  return {
    eqEnabled: Boolean(parsed.eqEnabled),
    eqPreset,
    eqGains: gains,
    crossfadeSec: clampCrossfade(parsed.crossfadeSec),
    introSkipSec:
      parsed.introSkipSec === undefined
        ? 6
        : clampIntroSkip(parsed.introSkipSec),
    bassSwapEnabled:
      parsed.bassSwapEnabled === undefined
        ? true
        : Boolean(parsed.bassSwapEnabled),
    silenceTrimEnabled:
      parsed.silenceTrimEnabled === undefined
        ? true
        : Boolean(parsed.silenceTrimEnabled),
    albumGaplessEnabled:
      parsed.albumGaplessEnabled === undefined
        ? true
        : Boolean(parsed.albumGaplessEnabled),
    soundCheckEnabled:
      parsed.soundCheckEnabled === undefined
        ? true
        : Boolean(parsed.soundCheckEnabled),
    visualizerEnabled:
      parsed.visualizerEnabled === undefined
        ? true
        : Boolean(parsed.visualizerEnabled),
    slowedReverbEnabled: Boolean(parsed.slowedReverbEnabled),
    slowedReverbPreset,
    playbackSpeed: clampPlaybackSpeed(parsed.playbackSpeed),
    reverbWet: clampReverbWet(parsed.reverbWet),
    reverbDecay: clampReverbDecay(parsed.reverbDecay),
    reverbToneHz: clampReverbToneHz(parsed.reverbToneHz),
    preservePitch: Boolean(parsed.preservePitch),
  };
}

// Audio Lab prefs are strictly synced with backend /api/user-data/preferences (never stored in browser localStorage)
export function loadAudioPrefs() {
  return { ...DEFAULT_AUDIO_PREFS };
}

export function saveAudioPrefs() {
  // No-op: persisted via SettingsContext -> backend database
}

// Compute gentle Sound Check gain trim from observed RMS dBFS toward -16 dBFS target
export const SOUND_CHECK_TARGET_DBFS = -16;
export function computeSoundCheckGain(rmsDbfs) {
  if (!Number.isFinite(rmsDbfs) || rmsDbfs < -45) return 1;
  const deltaDb = Math.max(-6, Math.min(4, SOUND_CHECK_TARGET_DBFS - rmsDbfs));
  return Math.pow(10, deltaDb / 20);
}

// Precomputed 128-point psychoacoustic S-curve equal-power crossfade + true low-pass sweep + 5-band warm mix EQ
// Exact mix sound ONLY during crossfade overlap (both decks stay strictly flat 0 dB & 20 kHz everywhere else):
//   60Hz: +6dB, 230Hz: +3dB, 910Hz: -5dB, 3.6kHz: -10dB, 14kHz: -12dB + logarithmic low-pass 20kHz <-> 550Hz
const CURVE_POINTS = 128;
export const MIX_EQ_TARGET_DB = [6, 3, -5, -10, -12];
export const MIX_LPF_OPEN_HZ = 20000;
export const MIX_LPF_WARM_HZ = 550;
export const FADE_OUT_CURVE = new Float32Array(CURVE_POINTS);
export const FADE_IN_CURVE = new Float32Array(CURVE_POINTS);
export const MIX_LPF_OUT_HZ = new Float32Array(CURVE_POINTS);
export const MIX_LPF_IN_HZ = new Float32Array(CURVE_POINTS);

// Outgoing (old) song: [0, 0, 0, 0, 0] -> [+6, +3, -5, -10, -12] EARLY (0% -> 50%) while volume is still strong!
export const MIX_OUT_CURVES_DB = EQ_BANDS.map(() => new Float32Array(CURVE_POINTS));
// Incoming (new) song: [+6, +3, -5, -10, -12] -> [0, 0, 0, 0, 0] LATE (35% -> 92%) so warm entry is clearly audible!
export const MIX_IN_CURVES_DB = EQ_BANDS.map(() => new Float32Array(CURVE_POINTS));

function smoothWindow(t, start, end) {
  const p = Math.max(0, Math.min(1, (t - start) / (end - start)));
  return p * p * (3 - 2 * p);
}

for (let i = 0; i < CURVE_POINTS; i++) {
  const t = i / (CURVE_POINTS - 1);
  const s = t * t * (3 - 2 * t);
  FADE_OUT_CURVE[i] = Math.cos(s * Math.PI * 0.5);
  FADE_IN_CURVE[i] = Math.sin(s * Math.PI * 0.5);

  // Shifted phase windows so BOTH songs' warm EQ sweeps happen while clearly audible
  const outMorph = smoothWindow(t, 0.0, 0.52);
  const inMorph = 1 - smoothWindow(t, 0.35, 0.92);

  // Logarithmic frequency sweep (human hearing perceives pitch/cutoff logarithmically)
  MIX_LPF_OUT_HZ[i] =
    MIX_LPF_OPEN_HZ * Math.pow(MIX_LPF_WARM_HZ / MIX_LPF_OPEN_HZ, outMorph);
  MIX_LPF_IN_HZ[i] =
    MIX_LPF_OPEN_HZ * Math.pow(MIX_LPF_WARM_HZ / MIX_LPF_OPEN_HZ, inMorph);

  for (let b = 0; b < EQ_BANDS.length; b++) {
    const target = MIX_EQ_TARGET_DB[b];
    MIX_OUT_CURVES_DB[b][i] = target * outMorph || 0;
    MIX_IN_CURVES_DB[b][i] = target * inMorph || 0;
  }
}

class SpodcastAudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.failed = false;
    this.sourceA = null;
    this.sourceB = null;
    this.trimA = null;
    this.trimB = null;
    this.mixEqA = null; // 5 BiquadFilterNodes matching EQ_BANDS (0 dB outside crossfade)
    this.mixEqB = null; // 5 BiquadFilterNodes matching EQ_BANDS (0 dB outside crossfade)
    this.meterA = null;
    this.meterB = null;
    this.meterBuf = null;
    this.gainA = null;
    this.gainB = null;
    this.filters = [];
    this.dryGain = null;
    this.wetGain = null;
    this.reverbTone = null;
    this.convolver = null;
    this.irCache = new Map();
    this.currentIrKey = null;
    this.limiter = null;
    this.masterGain = null;
    this.analyser = null;
  }

  // Synthesize a smooth stereo hall/plate impulse response with 18ms pre-delay & gentle high-frequency damping
  getOrCreateReverbImpulse(decaySec) {
    if (!this.ctx) return null;
    const bucket = Math.max(
      REVERB_DECAY_MIN,
      Math.min(REVERB_DECAY_MAX, Math.round(decaySec * 2) / 2)
    );
    const key = bucket.toFixed(1);
    const cached = this.irCache.get(key);
    if (cached) return { key, buffer: cached };

    const sampleRate = this.ctx.sampleRate;
    const preDelaySamples = Math.floor(sampleRate * 0.018);
    const tailSamples = Math.floor(sampleRate * bucket);
    const length = preDelaySamples + tailSamples;
    const buffer = this.ctx.createBuffer(2, length, sampleRate);

    // Deterministic pseudo-random seed for consistent studio character across sessions
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let seed = ch === 0 ? 133791 : 492817;
      let lp = 0;
      for (let i = 0; i < tailSamples; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const white = (seed / 0xffffffff) * 2 - 1;
        const t = i / tailSamples;
        // Fade-in micro ramp prevents click at pre-delay boundary; tail progressively darkens
        const env = Math.min(1, i / 120) * Math.pow(1 - t, 2.6);
        const damp = 0.55 - t * 0.32;
        lp += (white - lp) * Math.max(0.08, damp);
        data[preDelaySamples + i] = lp * env;
      }
    }

    if (this.irCache.size >= 12) {
      const oldest = this.irCache.keys().next().value;
      this.irCache.delete(oldest);
    }
    this.irCache.set(key, buffer);
    return { key, buffer };
  }

  createMixEqStrip(ctx) {
    const nodes = EQ_BANDS.map((band) => {
      const f = ctx.createBiquadFilter();
      f.type = band.type;
      f.frequency.value = band.freq;
      f.Q.value = band.q;
      f.gain.value = 0;
      return f;
    });
    for (let i = 0; i < nodes.length - 1; i++) {
      nodes[i].connect(nodes[i + 1]);
    }
    const lpf = ctx.createBiquadFilter();
    lpf.type = "lowpass";
    lpf.frequency.value = MIX_LPF_OPEN_HZ;
    lpf.Q.value = 1.1;
    nodes[nodes.length - 1].connect(lpf);
    return { eq: nodes, lpf };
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

      // Raw pre-gain meters so silence tail & Sound Check work identically at ANY volume level
      const meterA = ctx.createAnalyser();
      meterA.fftSize = 512;
      const meterB = ctx.createAnalyser();
      meterB.fftSize = 512;
      sourceA.connect(meterA);
      sourceB.connect(meterB);

      // Per-deck Sound Check trim nodes
      const trimA = ctx.createGain();
      const trimB = ctx.createGain();
      trimA.gain.value = 1;
      trimB.gain.value = 1;

      // Per-deck 5-band mix EQ strips (strictly 0 dB except during crossfade overlap)
      const mixEqA = this.createMixEqStrip(ctx);
      const mixEqB = this.createMixEqStrip(ctx);

      const gainA = ctx.createGain();
      const gainB = ctx.createGain();
      gainA.gain.value = 1;
      gainB.gain.value = 0;

      sourceA.connect(trimA);
      trimA.connect(mixEqA.eq[0]);
      mixEqA.lpf.connect(gainA);

      sourceB.connect(trimB);
      trimB.connect(mixEqB.eq[0]);
      mixEqB.lpf.connect(gainB);

      // Shared 5-band user EQ chain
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

      // Parallel dry/wet studio convolution reverb bus (bypassed cleanly at dry=1, wet=0 by default)
      const dryGain = ctx.createGain();
      dryGain.gain.value = 1;
      const wetGain = ctx.createGain();
      wetGain.gain.value = 0;
      const reverbTone = ctx.createBiquadFilter();
      reverbTone.type = "lowpass";
      reverbTone.frequency.value = 3600;
      reverbTone.Q.value = 0.7;
      const convolver = ctx.createConvolver();
      convolver.normalize = true;

      // Gentle soft-limiter to prevent digital clipping on Bass Boost / Club / Sound Check / Reverb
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

      const lastFilter = filters[filters.length - 1];
      lastFilter.connect(dryGain);
      dryGain.connect(limiter);
      lastFilter.connect(reverbTone);
      reverbTone.connect(convolver);
      convolver.connect(wetGain);
      wetGain.connect(limiter);
      limiter.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      this.ctx = ctx;
      this.sourceA = sourceA;
      this.sourceB = sourceB;
      this.trimA = trimA;
      this.trimB = trimB;
      this.mixEqA = mixEqA;
      this.mixEqB = mixEqB;
      this.meterA = meterA;
      this.meterB = meterB;
      this.meterBuf = new Float32Array(meterA.fftSize);
      this.gainA = gainA;
      this.gainB = gainB;
      this.filters = filters;
      this.dryGain = dryGain;
      this.wetGain = wetGain;
      this.reverbTone = reverbTone;
      this.convolver = convolver;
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

  getDeckTrim(deck) {
    return deck === "B" ? this.trimB : this.trimA;
  }

  getDeckMixEq(deck) {
    return deck === "B" ? this.mixEqB : this.mixEqA;
  }

  getDeckMeter(deck) {
    return deck === "B" ? this.meterB : this.meterA;
  }

  // Returns raw pre-volume RMS loudness of the deck in dBFS (e.g. -14 dBFS loud, -50 dBFS silent)
  getDeckRmsDbfs(deck) {
    if (!this.ready || !this.meterBuf) return null;
    const meter = this.getDeckMeter(deck);
    if (!meter) return null;
    meter.getFloatTimeDomainData(this.meterBuf);
    let sumSq = 0;
    for (let i = 0; i < this.meterBuf.length; i++) {
      const sample = this.meterBuf[i];
      sumSq += sample * sample;
    }
    const rms = Math.sqrt(sumSq / this.meterBuf.length);
    if (rms < 0.00001) return -100;
    return 20 * Math.log10(rms);
  }

  setDeckTrim(deck, gainLinear, timeConstant = 0.25) {
    if (!this.ready || !this.ctx) return;
    const node = this.getDeckTrim(deck)?.gain;
    if (!node) return;
    const clamped = Math.max(0.45, Math.min(1.65, Number(gainLinear) || 1));
    node.setTargetAtTime(clamped, this.ctx.currentTime, timeConstant);
  }

  resetMixEqStrip(deck, now) {
    const strip = this.getDeckMixEq(deck);
    if (!strip) return;
    for (const node of strip.eq) {
      node.gain.cancelScheduledValues(now);
      node.gain.setValueAtTime(0, now);
    }
    strip.lpf.frequency.cancelScheduledValues(now);
    strip.lpf.frequency.setValueAtTime(MIX_LPF_OPEN_HZ, now);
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
    this.resetMixEqStrip("A", now);
    this.resetMixEqStrip("B", now);
  }

  // Smooth S-curve equal-power crossfade + 5-band warm mix EQ morph ONLY during overlap
  rampEqualPowerCrossfade(
    fromDeck,
    toDeck,
    durationSec,
    { bassSwap = true } = {}
  ) {
    if (!this.ready || !this.ctx || durationSec <= 0) return;
    const fromGain = this.getDeckGain(fromDeck)?.gain;
    const toGain = this.getDeckGain(toDeck)?.gain;
    const fromStrip = this.getDeckMixEq(fromDeck);
    const toStrip = this.getDeckMixEq(toDeck);
    if (!fromGain || !toGain) return;

    const now = this.ctx.currentTime;
    fromGain.cancelScheduledValues(now);
    toGain.cancelScheduledValues(now);
    fromGain.setValueCurveAtTime(FADE_OUT_CURVE, now, durationSec);
    toGain.setValueCurveAtTime(FADE_IN_CURVE, now, durationSec);

    if (fromStrip && toStrip) {
      if (bassSwap) {
        fromStrip.lpf.frequency.cancelScheduledValues(now);
        toStrip.lpf.frequency.cancelScheduledValues(now);
        fromStrip.lpf.frequency.setValueCurveAtTime(
          MIX_LPF_OUT_HZ,
          now,
          durationSec
        );
        toStrip.lpf.frequency.setValueCurveAtTime(
          MIX_LPF_IN_HZ,
          now,
          durationSec
        );

        for (let b = 0; b < EQ_BANDS.length; b++) {
          fromStrip.eq[b].gain.cancelScheduledValues(now);
          toStrip.eq[b].gain.cancelScheduledValues(now);
          fromStrip.eq[b].gain.setValueCurveAtTime(
            MIX_OUT_CURVES_DB[b],
            now,
            durationSec
          );
          toStrip.eq[b].gain.setValueCurveAtTime(
            MIX_IN_CURVES_DB[b],
            now,
            durationSec
          );
        }
      } else {
        this.resetMixEqStrip(fromDeck, now);
        this.resetMixEqStrip(toDeck, now);
      }
    }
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

  setReverb({ enabled = false, wet = 0, decay = 3.2, toneHz = 3600 } = {}) {
    if (!this.ready || !this.ctx || !this.dryGain || !this.wetGain) return;
    const now = this.ctx.currentTime;
    const clampedWet = enabled ? clampReverbWet(wet) : 0;

    if (clampedWet <= 0.001) {
      this.dryGain.gain.setTargetAtTime(1, now, 0.06);
      this.wetGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const impulse = this.getOrCreateReverbImpulse(clampReverbDecay(decay));
    if (impulse && this.currentIrKey !== impulse.key) {
      this.convolver.buffer = impulse.buffer;
      this.currentIrKey = impulse.key;
    }
    this.reverbTone.frequency.setTargetAtTime(
      clampReverbToneHz(toneHz),
      now,
      0.06
    );
    // Keep dry signal punchy while gently blending in lush stereo reverb tail
    const dryTarget = Math.cos(clampedWet * 0.32 * Math.PI * 0.5);
    const wetTarget = clampedWet * 0.92;
    this.dryGain.gain.setTargetAtTime(dryTarget, now, 0.06);
    this.wetGain.gain.setTargetAtTime(wetTarget, now, 0.06);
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
