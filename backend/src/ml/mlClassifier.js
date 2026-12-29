import model from "./bot_model.json" with { type: "json" };

const {
  classes,
  wordNgramRange,
  charNgramRange,
  wordVocab,
  wordIdf,
  charVocab,
  charIdf,
  intercept,
  sparseCoef,
  meta,
} = model;

const WORD_OFFSET = wordIdf.length;

function tokenizeWords(text) {
  return String(text || "")
    .toLowerCase()
    .match(/[\p{L}\p{N}_+]+/gu) || [];
}

function l2NormalizeMap(counts, idf, offset = 0) {
  const vec = new Map();
  let sumSq = 0;
  for (const [idx, count] of counts) {
    const tf = 1 + Math.log(count);
    const val = tf * idf[idx];
    sumSq += val * val;
    vec.set(idx, val);
  }
  if (sumSq === 0) return [];
  const invNorm = 1 / Math.sqrt(sumSq);
  const out = [];
  for (const [idx, val] of vec) {
    out.push([idx + offset, val * invNorm]);
  }
  return out;
}

function vectorize(text) {
  const clean = String(text || "").toLowerCase().trim().replace(/\s+/g, " ");
  if (!clean) return new Map();

  const words = tokenizeWords(clean);
  const wordCounts = new Map();
  const [wMin, wMax] = wordNgramRange;
  for (let n = wMin; n <= wMax; n++) {
    for (let i = 0; i <= words.length - n; i++) {
      const gram = n === 1 ? words[i] : words.slice(i, i + n).join(" ");
      const idx = wordVocab[gram];
      if (idx !== undefined) {
        wordCounts.set(idx, (wordCounts.get(idx) || 0) + 1);
      }
    }
  }

  const charCounts = new Map();
  const [cMin, cMax] = charNgramRange;
  for (const w of words) {
    const padded = ` ${w} `;
    for (let n = cMin; n <= cMax; n++) {
      if (padded.length < n) continue;
      for (let i = 0; i <= padded.length - n; i++) {
        const gram = padded.slice(i, i + n);
        const idx = charVocab[gram];
        if (idx !== undefined) {
          charCounts.set(idx, (charCounts.get(idx) || 0) + 1);
        }
      }
    }
  }

  const combined = new Map();
  for (const [idx, val] of l2NormalizeMap(wordCounts, wordIdf, 0)) {
    combined.set(idx, val);
  }
  for (const [idx, val] of l2NormalizeMap(charCounts, charIdf, WORD_OFFSET)) {
    combined.set(idx, val);
  }
  return combined;
}

export function getModelMeta() {
  return meta || null;
}

// Predict top intent + calibrated softmax confidence in <1ms (zero external deps, ~1 MB RAM)
export function predictIntent(rawText) {
  const features = vectorize(rawText);
  if (features.size === 0) {
    return { intent: "general_chat", confidence: 0, top3: [] };
  }

  const logits = new Float64Array(classes.length);
  let maxLogit = -Infinity;
  for (let c = 0; c < classes.length; c++) {
    let score = intercept[c] || 0;
    const row = sparseCoef[c];
    for (let j = 0; j < row.length; j++) {
      const fVal = features.get(row[j][0]);
      if (fVal !== undefined) score += fVal * row[j][1];
    }
    logits[c] = score;
    if (score > maxLogit) maxLogit = score;
  }

  let expSum = 0;
  const probs = new Float64Array(classes.length);
  for (let c = 0; c < classes.length; c++) {
    const e = Math.exp(logits[c] - maxLogit);
    probs[c] = e;
    expSum += e;
  }

  const ranked = classes
    .map((intent, idx) => ({ intent, confidence: probs[idx] / expSum }))
    .sort((a, b) => b.confidence - a.confidence);

  return {
    intent: ranked[0].intent,
    confidence: Number(ranked[0].confidence.toFixed(4)),
    top3: ranked.slice(0, 3).map((r) => ({
      intent: r.intent,
      confidence: Number(r.confidence.toFixed(4)),
    })),
  };
}

function stripPlayFiller(text) {
  let out = String(text || "");
  const patterns = [
    /\b(please|pls|plz|yaar|bhai|bro|boss|dude|jara|zara|thoda|abhi|ek|koi|mujhe|mera|mere|ki|ka|ke|se|pe|par|ko)\b/gi,
    /\b(play|search|find|put on|queue|start|lagao|laga do|bajao|baja do|sunao|suna do|chalao|chala do|dhundo|nikalo|karo|kar do|kro)\b/gi,
    /\b(song|songs|gaana|gaane|gana|music|track|tracks)\b/gi,
  ];
  for (const re of patterns) out = out.replace(re, " ");
  return out.replace(/\s+/g, " ").trim();
}

const MUSIC_MOOD_INTENTS = new Set([
  "mood_sad_romantic",
  "mood_energy",
  "mood_chill_focus",
]);

function splitClauses(text) {
  return String(text || "")
    .toLowerCase()
    .split(/\s*(?:,|;|\+|\band\b|\baur\b|\bphir\b|\bfir\b|\bthen\b|\bkrke\b|\bkarke\b|\bke baad\b|\balso\b|\bbhi\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

function findClause(clauses, re) {
  return clauses.find((c) => re.test(c)) || "";
}

// Multi-action slot extractor: pulls ALL simultaneous automation actions from one natural Hinglish sentence!
export function extractMultiActions(rawText, predicted) {
  const lower = String(rawText || "").toLowerCase();
  const clauses = splitClauses(lower);
  const actions = [];

  // 1. Slowed + Reverb / Nightcore (clause-scoped so "30m baad off krna" never turns off FX!)
  const fxRe = /\b(slowed|slwd|reverb|rvrb|rebrb|nightcore|audio fx|normal speed)\b/;
  const fxClause = findClause(clauses, fxRe);
  if (fxClause) {
    if (/\b(off|band|bnd|disable|stop|normal|reset|hatao|hatado)\b/.test(fxClause)) {
      actions.push({ type: "SLOWED_REVERB", preset: "normal", enabled: false, label: "FX Off" });
    } else if (/\bdeep\b/.test(fxClause)) {
      actions.push({ type: "SLOWED_REVERB", preset: "deep", enabled: true, label: "Deep Slowed" });
    } else if (/\bhall\b/.test(fxClause)) {
      actions.push({ type: "SLOWED_REVERB", preset: "hall", enabled: true, label: "Hall Reverb" });
    } else if (/\bnightcore\b/.test(fxClause)) {
      actions.push({ type: "SLOWED_REVERB", preset: "nightcore", enabled: true, label: "Nightcore" });
    } else {
      actions.push({ type: "SLOWED_REVERB", preset: "classic", enabled: true, label: "Slowed + Reverb" });
    }
  }

  // 2. Sleep Timer (supports "30m", "30 min", "45 minutes baad band", "end of track")
  const timerRe = /\b(sleep|timer|baad off|baad band|off krna|off karna|bnd krna|band krna|band karna|so jana)\b|\b\d{1,3}\s*(?:m|min|mins|minute|minutes)\b/;
  const timerClause = findClause(clauses, timerRe);
  if (timerClause) {
    if (
      /\b(cancel|clear|hatao|hatado)\b/.test(timerClause) ||
      (/\btimer\b/.test(timerClause) && /\b(off|band|bnd|stop)\b/.test(timerClause) && !/\b\d/.test(timerClause))
    ) {
      actions.push({ type: "SLEEP_TIMER", mode: "cancel", label: "Timer Off" });
    } else if (/\b(end of track|track end|gaana khatam|song end)\b/.test(timerClause)) {
      actions.push({ type: "SLEEP_TIMER", mode: "track", label: "End of Track Timer" });
    } else {
      const m =
        lower.match(/\b(\d{1,3})\s*(?:m|min|mins|minute|minutes)\b/) ||
        (/\b(sleep|timer)\b/.test(timerClause) ? timerClause.match(/\b(\d{1,3})\b/) : null);
      if (m) {
        const mins = Math.max(1, Math.min(180, Number(m[1])));
        actions.push({ type: "SLEEP_TIMER", mode: "time", minutes: mins, label: `${mins}m Timer` });
      }
    }
  }

  // 3. Volume / Mute (clause-scoped)
  const volClause = findClause(clauses, /\b(mute|unmute|chup|silent|volume|vol|awaaz|awaz)\b/);
  if (volClause) {
    if (/\bunmute\b/.test(volClause)) {
      actions.push({ type: "MUTE", muted: false, label: "Unmuted" });
    } else if (/\b(mute|chup|silent)\b/.test(volClause)) {
      actions.push({ type: "MUTE", muted: true, label: "Muted" });
    } else if (/\b(volume|vol|awaaz|awaz)\b/.test(volClause)) {
      const vm =
        volClause.match(/\b(?:volume|vol|awaaz|awaz)\D{0,10}(\d{1,3})\b/) ||
        volClause.match(/\b(\d{1,3})\s*(?:%|percent)?\s*(?:volume|vol|awaaz|awaz)\b/) ||
        volClause.match(/\b(\d{1,3})\s*(?:%|percent)\b/);
      if (vm) {
        const val = Math.max(0, Math.min(100, Number(vm[1])));
        actions.push({ type: "VOLUME", value: val, label: `Vol ${val}%` });
      } else if (/\b(up|badhao|badha|zyada|high|loud|full|max|tez)\b/.test(volClause)) {
        const delta = /\b(full|max)\b/.test(volClause) ? 100 : 15;
        actions.push({ type: "VOLUME_DELTA", delta, label: delta === 100 ? "Vol 100%" : "Vol +" });
      } else if (/\b(down|kam|km|low|dheere|quiet)\b/.test(volClause)) {
        actions.push({ type: "VOLUME_DELTA", delta: -15, label: "Vol -" });
      }
    }
  }

  // 4. EQ Presets (clause-scoped so "bass boost aur 45m baad off krna" keeps Bass Boost!)
  const eqClause = findClause(clauses, /\b(bass boost|bass|equalizer|eq|vocal eq|lofi eq|club eq)\b/);
  if (eqClause) {
    if (/\b(off|band|bnd|flat|reset|disable)\b/.test(eqClause)) {
      actions.push({ type: "EQ_PRESET", preset: "flat", label: "EQ Flat" });
    } else if (/\bbass\b/.test(eqClause)) {
      actions.push({ type: "EQ_PRESET", preset: "bass", label: "Bass Boost" });
    } else if (/\bvocal\b/.test(eqClause)) {
      actions.push({ type: "EQ_PRESET", preset: "vocal", label: "Vocal EQ" });
    } else if (/\blofi|lo-fi\b/.test(eqClause)) {
      actions.push({ type: "EQ_PRESET", preset: "lofi", label: "Lo-Fi EQ" });
    } else if (/\bclub\b/.test(eqClause)) {
      actions.push({ type: "EQ_PRESET", preset: "club", label: "Club EQ" });
    }
  }

  // 5. Crossfade (clause-scoped — never steal numbers from volume/timer clauses!)
  const cfClause = findClause(clauses, /\b(crossfade|cross fade|fade)\b/);
  if (cfClause) {
    if (/\b(off|band|bnd|disable|0s?)\b/.test(cfClause)) {
      actions.push({ type: "CROSSFADE", seconds: 0, label: "Crossfade Off" });
    } else {
      const cm =
        cfClause.match(/\b(\d{1,2})\s*(?:s|sec|secs|second|seconds)\b/) ||
        cfClause.match(/\b(?:crossfade|cross fade|fade)\D{0,8}(\d{1,2})\b/);
      if (cm) {
        const sec = Math.max(0, Math.min(12, Number(cm[1])));
        actions.push({ type: "CROSSFADE", seconds: sec, label: `Crossfade ${sec}s` });
      }
    }
  }

  // 6. Mood Queue (ONLY when user actually asks for music — never hijack pure "mood_talk" like "breakup ho gaya mood off hai"!)
  const moodRules = [
    { re: /\b(sad|dukhi|heartbreak|bewafa|dard|tanha|breakup|dil toot)\b/, label: "Sad / Heartbreak", query: "sad hindi songs" },
    { re: /\b(romantic|romntic|love|pyaar|pyar|ishq|couple|date)\b/, label: "Romantic", query: "romantic hindi songs" },
    { re: /\b(party|dance|club|dj|bhangra|nach)\b/, label: "Party & Dance", query: "bollywood party dance hits" },
    { re: /\b(gym|workout|running|cardio|pump|fitness)\b/, label: "Workout", query: "gym workout energetic songs" },
    { re: /\b(lofi|lo-fi|chill|sukoon|calm|relax|peace|shaant|barish|baarish|late night)\b/, label: "Lo-Fi & Chill", query: "lofi chill hindi" },
    { re: /\b(study|focus|coding|padhai|concentration|exam)\b/, label: "Focus & Study", query: "instrumental lofi study beats" },
    { re: /\b(punjabi)\b/, label: "Punjabi Hits", query: "latest punjabi hits" },
    { re: /\b(90s|retro|purane|classic|kishore|kumar sanu)\b/, label: "90s Retro", query: "90s bollywood classics" },
  ];
  const wantsMusic =
    /\b(song|songs|gaana|gaane|gana|music|lagao|laga|bajao|chalao|sunao|play|mix|playlist|vibe|vibes|beats)\b/.test(lower) ||
    MUSIC_MOOD_INTENTS.has(predicted.intent);
  const moodText = lower.replace(/\b(lofi|lo-fi|club|vocal|bass)\s+(eq|equalizer)\b/g, " ");
  if (wantsMusic && !/\b(create playlist|playlist banao|new playlist|playlist banani)\b/.test(lower)) {
    for (const rule of moodRules) {
      if (rule.re.test(moodText)) {
        actions.push({ type: "MOOD_QUEUE", label: `${rule.label} Queue`, moodLabel: rule.label, query: rule.query });
        break;
      }
    }
  }

  // 7. Fallback single-intent actions when ML is confident and no conflicting multi-action covered it
  if (actions.length === 0 && predicted.confidence >= 0.45) {
    switch (predicted.intent) {
      case "playback_pause":
        actions.push({ type: "PAUSE", label: "Paused" });
        break;
      case "playback_resume":
        actions.push({ type: "RESUME", label: "Resumed" });
        break;
      case "playback_next":
        actions.push({ type: "NEXT", label: "Next Track" });
        break;
      case "playback_prev":
        actions.push({ type: "PREV", label: "Previous Track" });
        break;
      case "like_song":
        actions.push({ type: "LIKE_CURRENT", label: "Like Track" });
        break;
      case "now_playing":
        actions.push({ type: "NOW_PLAYING", label: "Now Playing" });
        break;
      case "play_liked":
        actions.push({ type: "PLAY_LIKED", label: "Liked Songs" });
        break;
      case "wrapped_stats":
        actions.push({ type: "WRAPPED", label: "Wrapped" });
        break;
      case "play_song": {
        const q = stripPlayFiller(rawText);
        if (q.length >= 2) {
          actions.push({ type: "SEARCH_PLAY", query: q, autoPlayFirst: true, label: `Play ${q}` });
        }
        break;
      }
      case "app_actions":
        if (/\b(create|banao|new|make|nayi|naya)\b.*\bplaylist\b|\bplaylist\b.*\b(banao|create|new|make)\b/.test(lower)) {
          actions.push({ type: "CREATE_PLAYLIST", label: "Create Playlist" });
        } else if (/\bclear queue|queue saaf\b/.test(lower)) {
          actions.push({ type: "CLEAR_QUEUE", label: "Queue Cleared" });
        } else if (/\bqueue\b/.test(lower)) {
          actions.push({ type: "SHOW_QUEUE", label: "Queue" });
        } else if (/\bsettings|shortcut\b/.test(lower)) {
          actions.push({ type: "OPEN_SETTINGS", tab: /\bshortcut/.test(lower) ? "shortcuts" : "playback", label: "Settings" });
        } else if (/\blibrary|liked\b/.test(lower)) {
          actions.push({ type: "NAVIGATE", path: "/library", label: "Library" });
        }
        break;
      default:
        break;
    }
  }

  return actions;
}

const JOKES = [
  "Teacher: Music class me sabse sad note kaunsa hai?\nStudent: Exam ka **zero** — par tension mat lo, ek mast gana sunte hain!",
  "Dost bola: 'Mujhe sleep timer nahi chahiye, main gaana sunte hi so jata hoon.'\nMaine kaha: Bhai, **Slowed + Reverb** on karke dekha kya?",
  "Bluetooth speaker ki life ka sabse bada darr: 'Connected to… MOM'S phone' jab party song full volume pe ho!",
  "Ek DJ ne chai wale ko kya bola?\n'Bhai, adrak thoda **bass boost** daalna!'",
];

const SHAYARIS = [
  "Kuch baatein lafzon se zyada dhun me banti hain,\nAur kuch yaadein sirf **Slowed + Reverb** pe hi sajti hain.",
  "Raat gehri ho aur kaano me ek purana gana ho,\nBas itna hi kaafi hai dil ko sambhalne ke liye.",
  "Khamoshi bhi kabhi kabhi sabse accha gaana hoti hai,\nPar ek pyaara track usse aur haseen bana deta hai.",
  "Waqt badalta hai, log badalte hain,\nBas kuch favourite tracks **Repeat One** pe reh jaate hain.",
];

const MUSIC_FACTS = [
  "Fast-tempo songs (120–140 BPM) workout ke dauran stamina aur focus naturally badha dete hain!",
  "Jab aap **Slowed + Reverb** sunte ho (`preservesPitch: false`), sirf speed nahi — pitch bhi neeche jaati hai, isliye vocals extra dreamy & emotional lagte hain.",
  "Equal-power crossfade me dono songs ki combined acoustic power constant (`cos² + sin² = 1`) rehti hai, taaki beech me awaaz kabhi dip na kare.",
  "Same favourite track repeat sunne par brain dopamine release karta hai — bilkul waise jaise favourite dish dobara khane par.",
];

function pickVariant(list, seed = 0) {
  if (!Array.isArray(list) || list.length === 0) return "";
  const idx = Math.abs(Math.floor(Date.now() / 1000) + seed) % list.length;
  return list[idx];
}

function getTimeVibe(timeHour) {
  const hour = Number.isFinite(Number(timeHour)) ? Number(timeHour) : new Date().getHours();
  if (hour >= 5 && hour < 12) {
    return {
      period: "morning",
      greeting: "Good morning",
      moodLabel: "Feel Good",
      query: "morning fresh bollywood songs",
      pendingAction: {
        type: "ACTIONS",
        label: "Morning Fresh Queue",
        actions: [{ type: "MOOD_QUEUE", label: "Feel Good Queue", moodLabel: "Feel Good", query: "morning fresh bollywood songs" }],
      },
    };
  }
  if (hour >= 12 && hour < 17) {
    return {
      period: "afternoon",
      greeting: "Good afternoon",
      moodLabel: "Midday Chill",
      query: "lofi chill hindi",
      pendingAction: {
        type: "ACTIONS",
        label: "Midday Chill Queue",
        actions: [{ type: "MOOD_QUEUE", label: "Midday Chill Queue", moodLabel: "Midday Chill", query: "lofi chill hindi" }],
      },
    };
  }
  if (hour >= 17 && hour < 21) {
    return {
      period: "evening",
      greeting: "Good evening",
      moodLabel: "Golden Hour",
      query: "evening acoustic bollywood",
      pendingAction: {
        type: "ACTIONS",
        label: "Evening Acoustic Queue",
        actions: [{ type: "MOOD_QUEUE", label: "Evening Acoustic Queue", moodLabel: "Golden Hour", query: "evening acoustic bollywood" }],
      },
    };
  }
  return {
    period: "night",
    greeting: "Hey night owl",
    moodLabel: "Late Night Slowed",
    query: "late night chill hindi songs",
    pendingAction: {
      type: "ACTIONS",
      label: "Late Night Slowed + 30m Timer",
      actions: [
        { type: "SLOWED_REVERB", preset: "classic", enabled: true, label: "Slowed + Reverb" },
        { type: "SLEEP_TIMER", mode: "time", minutes: 30, label: "30m Timer" },
        { type: "MOOD_QUEUE", label: "Late Night Chill Queue", moodLabel: "Late Night Chill", query: "late night chill hindi songs" },
      ],
    },
  };
}

function shortSongName(raw = "") {
  const clean = String(raw || "").trim();
  if (!clean) return "";
  return clean.split(" - ")[0].trim();
}

function normalizePendingActions(pendingAction) {
  if (!pendingAction || typeof pendingAction !== "object") return [];
  if (Array.isArray(pendingAction.actions) && pendingAction.actions.length > 0) {
    return pendingAction.actions.filter((a) => a && typeof a.type === "string");
  }
  if (pendingAction.type === "MOOD_QUEUE" && pendingAction.query) {
    return [
      {
        type: "MOOD_QUEUE",
        label: `${pendingAction.label || "Mood"} Queue`,
        moodLabel: pendingAction.label || "Mood",
        query: pendingAction.query,
      },
    ];
  }
  if (pendingAction.type === "NIGHT_COMBO") {
    return [
      { type: "SLOWED_REVERB", preset: "classic", enabled: true, label: "Slowed + Reverb" },
      { type: "SLEEP_TIMER", mode: "time", minutes: 30, label: "30m Timer" },
      { type: "MOOD_QUEUE", label: "Late Night Chill Queue", moodLabel: "Late Night Chill", query: "lofi chill hindi" },
    ];
  }
  if (pendingAction.type === "GYM_COMBO") {
    return [
      { type: "EQ_PRESET", preset: "bass", label: "Bass Boost" },
      { type: "MOOD_QUEUE", label: "Workout Pump Queue", moodLabel: "Workout Pump", query: "gym workout energetic songs" },
    ];
  }
  return [];
}

const AFFIRMATIVE_RE =
  /^(?:haan|han|ha|haa|hanji|haan ji|yes|yep|yup|yeah|sure|ok|okay|done|chalu|chalu karo|laga do|lagao|kar do|kr do|kro|banao|chalega|bilkul|please|pls|plz)(?:\s+(?:bhai|yaar|bro|please|pls|plz|na|karo|kr do|kar do|laga do|lagao|chalu|bhai))?$/i;

const NEGATIVE_RE =
  /^(?:nahi|nhi|na|no|nope|rehne do|rhne do|baad me|skip|not now|mat karo|mt karo|leave it)(?:\s+(?:bhai|yaar|bro|thanks|shukriya))?$/i;

const MORE_FOLLOWUP_RE =
  /^(?:aur|aur sunao|aur batao|aur songs?|ek aur|more|another|next one)(?:\s+(?:sunao|batao|do|lagao|please|bhai|yaar))?$/i;

// Resolves context-dependent follow-ups using short-term session state + live player context (<1ms, 0 API cost)
export function resolveContextualFollowUp(rawText, { session = null, context = {}, firstName = "" } = {}) {
  const lower = String(rawText || "").toLowerCase().trim().replace(/[^\p{L}\p{N}\s]+/gu, " ").replace(/\s+/g, " ");
  if (!lower) return null;

  const words = lower.split(" ");
  const tag = firstName ? ` ${firstName}` : "";
  const pending = context?.pendingAction || session?.pendingAction || null;
  const lastTopic = context?.lastTopic || session?.lastTopic || null;
  const lastActionTypes = Array.isArray(session?.lastActionTypes) ? session.lastActionTypes : [];
  const lastMood =
    context?.lastMoodQuery
      ? { label: context.lastMoodLabel || "More Vibes", query: context.lastMoodQuery }
      : session?.lastMood || null;

  // 1. User confirmed SpodBot's previous suggestion ("haan", "kr do", "laga do", "yes")
  if (pending && words.length <= 4 && AFFIRMATIVE_RE.test(lower)) {
    const resolvedActions = normalizePendingActions(pending);
    if (resolvedActions.length > 0) {
      const names = resolvedActions.map((a) => `**${a.label}**`).join(" · ");
      return {
        intent: "confirm_pending",
        confidence: 1,
        actions: resolvedActions,
        reply: `Done${tag}! ${names} start kar diya.`,
        clearPending: true,
        chips: ["Aur songs", "Slowed + Reverb off"],
      };
    }
  }

  // 2. User declined previous suggestion ("nahi", "rehne do")
  if (pending && words.length <= 4 && NEGATIVE_RE.test(lower)) {
    return {
      intent: "decline_pending",
      confidence: 1,
      actions: [],
      reply: `Koi baat nahi${tag}! Jab mood bane tab bol dena.`,
      clearPending: true,
      chips: ["Help", "Kya haal hai?"],
    };
  }

  // 3. "Aur / Ek aur / More" continuation from last joke, shayari, fact, or mood queue
  if (words.length <= 3 && MORE_FOLLOWUP_RE.test(lower)) {
    if (lastTopic === "joke") {
      return {
        intent: "entertainment",
        confidence: 1,
        actions: [],
        reply: pickVariant(JOKES, Math.floor(Math.random() * 100)),
        topic: "joke",
        chips: ["Ek aur joke", "Shayari sunao", "Party songs lagao"],
      };
    }
    if (lastTopic === "shayari") {
      return {
        intent: "entertainment",
        confidence: 1,
        actions: [],
        reply: pickVariant(SHAYARIS, Math.floor(Math.random() * 100)),
        topic: "shayari",
        chips: ["Ek aur shayari", "Slowed + Reverb on", "Sad songs lagao"],
      };
    }
    if (lastTopic === "fact") {
      return {
        intent: "entertainment",
        confidence: 1,
        actions: [],
        reply: `Music Fact: ${pickVariant(MUSIC_FACTS, Math.floor(Math.random() * 100))}`,
        topic: "fact",
        chips: ["Ek aur fact", "Crossfade 6s", "Slowed + Reverb on"],
      };
    }
    if (lastMood?.query) {
      return {
        intent: "mood_followup",
        confidence: 1,
        actions: [
          {
            type: "MOOD_QUEUE",
            label: `${lastMood.label} Queue`,
            moodLabel: lastMood.label,
            query: lastMood.query,
          },
        ],
        reply: `Aur **${lastMood.label}** tracks queue kar diye${tag}!`,
        chips: ["Aur songs", "Slowed + Reverb on"],
      };
    }
  }

  // 4. Relative volume tweak ("thoda aur kam karo", "aur tez", "aur badhao")
  if (/\b(?:aur|thoda aur|zara aur|jara aur|little)\s+(?:kam|km|low|dheere|down|quiet)\b/.test(lower)) {
    return {
      intent: "volume_control",
      confidence: 0.96,
      actions: [{ type: "VOLUME_DELTA", delta: -15, label: "Vol -15%" }],
      reply: `Volume thoda aur kam kar diya${tag}.`,
      chips: ["Aur kam karo", "Mute", "Volume 50"],
    };
  }
  if (/\b(?:aur|thoda aur|zara aur|jara aur|little)\s+(?:badhao|badha|zyada|high|loud|tez|up)\b/.test(lower)) {
    return {
      intent: "volume_control",
      confidence: 0.96,
      actions: [{ type: "VOLUME_DELTA", delta: 15, label: "Vol +15%" }],
      reply: `Volume thoda aur badha diya${tag}!`,
      chips: ["Aur badhao", "Bass boost", "Volume 80"],
    };
  }

  // 5. Anaphoric "isko / ye gana like karo" or "isko save karo"
  if (/\b(?:isko|isse|is gane ko|is gaane ko|ye wala|yeh wala|ye song|ye gana)\s+(?:like|heart|fav|favorite|favourite|save)\b/.test(lower)) {
    const songName = shortSongName(context?.currentSong);
    return {
      intent: "like_song",
      confidence: 0.98,
      actions: [{ type: "LIKE_CURRENT", label: songName ? `Like ${songName}` : "Like Track" }],
      reply: songName ? `**${songName}** ko Liked Songs me add kar raha hoon!` : `Current track ko like kar raha hoon!`,
    };
  }

  // 6. Ambiguous "band karo / off kar do / wahi hatao" resolved from previous bot action!
  if (
    /^(?:isko|isse|ye|yeh|wahi|wo|use)?\s*(?:band|bnd|off|hatao|hatado|stop|disable)\s*(?:karo|kar do|kr do|kro|de)?$/.test(lower) &&
    !/\b(song|gaana|gana|music)\b/.test(lower)
  ) {
    const lastType = lastActionTypes[lastActionTypes.length - 1] || "";
    if (lastType === "SLEEP_TIMER") {
      return {
        intent: "sleep_timer",
        confidence: 0.95,
        actions: [{ type: "SLEEP_TIMER", mode: "cancel", label: "Timer Off" }],
        reply: `Sleep timer cancel kar diya${tag}.`,
      };
    }
    if (lastType === "SLOWED_REVERB") {
      return {
        intent: "slowed_reverb",
        confidence: 0.95,
        actions: [{ type: "SLOWED_REVERB", preset: "normal", enabled: false, label: "FX Off" }],
        reply: `Slowed + Reverb off — wapas normal speed pe!`,
      };
    }
    if (lastType === "CROSSFADE") {
      return {
        intent: "crossfade_set",
        confidence: 0.95,
        actions: [{ type: "CROSSFADE", seconds: 0, label: "Crossfade Off" }],
        reply: `Crossfade off kar diya${tag}.`,
      };
    }
    if (lastType === "EQ_PRESET") {
      return {
        intent: "eq_preset",
        confidence: 0.95,
        actions: [{ type: "EQ_PRESET", preset: "flat", label: "EQ Flat" }],
        reply: `Equalizer wapas **Flat** kar diya${tag}.`,
      };
    }
    if (lastType === "MUTE") {
      return {
        intent: "volume_control",
        confidence: 0.95,
        actions: [{ type: "MUTE", muted: false, label: "Unmuted" }],
        reply: `Unmute kar diya${tag}.`,
      };
    }
  }

  return null;
}

export function buildMlReply(predicted, actions, firstNameOrOpts = "") {
  const opts =
    typeof firstNameOrOpts === "string"
      ? { firstName: firstNameOrOpts }
      : firstNameOrOpts || {};

  const firstName = String(opts.firstName || "").trim();
  const context = opts.context && typeof opts.context === "object" ? opts.context : {};
  const rawMessage = String(opts.message || "").toLowerCase();
  const tag = firstName ? ` ${firstName}` : "";
  const songName = shortSongName(context.currentSong);
  const timeInfo = getTimeVibe(context.timeHour);

  if (actions.length > 0) {
    const names = actions.map((a) => `**${a.label}**`).join(" · ");
    const hasFx = actions.some((a) => a.type === "SLOWED_REVERB" && a.enabled);
    if (hasFx && songName && actions.length === 1) {
      return `Done${tag}! **${songName}** par ${names} on kar diya — vibe check karo.`;
    }
    const hasWrapped = actions.some((a) => a.type === "WRAPPED");
    if (hasWrapped && context.topSong) {
      return `Yeh raha tera Spodcast snapshot${tag} — #1 track: **${context.topSong}**${Number.isFinite(Number(context.likedCount)) ? ` (${Number(context.likedCount)} liked)` : ""}.`;
    }
    const hasNowPlaying = actions.some((a) => a.type === "NOW_PLAYING");
    if (hasNowPlaying && songName) {
      const fxBits = [];
      if (context.slowedReverbEnabled) fxBits.push("Slowed + Reverb");
      if (context.eqEnabled && context.eqPreset && context.eqPreset !== "flat") fxBits.push(`${context.eqPreset.toUpperCase()} EQ`);
      if (Number(context.crossfadeSec) > 0) fxBits.push(`${Number(context.crossfadeSec)}s crossfade`);
      return fxBits.length
        ? `Abhi **${context.currentSong}** chal raha hai (${fxBits.join(" · ")} active).`
        : `Abhi **${context.currentSong}** ${context.isPlaying ? "play ho raha hai" : "paused hai"}.`;
    }
    return `Done${tag}! ${names} set kar diya.`;
  }

  switch (predicted.intent) {
    case "greeting": {
      if (songName && context.isPlaying) {
        return `${timeInfo.greeting}${tag}! **${songName}** sun rahe ho abhi — koi FX/timer chahiye ya mood change karein?`;
      }
      return `${timeInfo.greeting}${tag}! Kya haal hain? Iss time **${timeInfo.moodLabel}** vibe mast lagegi — lagau kya?`;
    }
    case "identity_help":
      return `Main **SpodBot** hoon — custom ML + Gemini powered **Spodcast** assistant! Ek hi sentence me multi-commands de sakte ho, jaise: *"sad songs lagao, slowed reverb on karo, aur 30m baad band kar dena"* — aur main pichhle message ka context bhi samajhta hoon.`;
    case "thanks_bye": {
      if (/\b(bye|goodbye|alvida|tata|see you|good night|gn|shubh ratri|chalta|chalti)\b/.test(rawMessage)) {
        if (timeInfo.period === "night" || /\b(good night|gn|shubh ratri)\b/.test(rawMessage)) {
          return `Good night${tag}! Sone se pehle **30m sleep timer + Slowed Lo-Fi** laga du kya?`;
        }
        return `Bye${tag}! Jab bhi music ya chill chahiye, ping kar dena.`;
      }
      return pickVariant(
        [
          `Anytime${tag}! Enjoy the vibes — koi aur track ya mood chahiye to bolo.`,
          `Hamesha ready${tag}! Bas ek command aur playlist set.`,
        ],
        rawMessage.length
      );
    }
    case "mood_talk": {
      if (/\b(neend|sleepy|thak|tired|exhausted|so jana)\b/.test(rawMessage)) {
        return `Lagta hai lamba din tha${tag}. Soft **Lo-Fi + Slowed & Reverb + 30m sleep timer** laga du?`;
      }
      if (/\b(bore|bored|boring|timepass)\b/.test(rawMessage)) {
        return `Boredom hataate hain${tag}! **Latest Punjabi Hits** chala du ya koi joke sunau?`;
      }
      if (/\b(khush|happy|excited|maza|mazaa|great day)\b/.test(rawMessage)) {
        return `Arey waah${tag}! Iss energy pe **Party & Dance** hits chala du kya?`;
      }
      return `Samajh sakta hoon${tag}. Agar thoda halka feel karna ho to **Lo-Fi & Slowed + Reverb + 30m timer** laga du?`;
    }
    case "entertainment": {
      if (/\b(joke|chutkula|hasao|funny|comedy)\b/.test(rawMessage)) {
        return pickVariant(JOKES, rawMessage.length);
      }
      if (/\b(fact|trivia)\b/.test(rawMessage)) {
        return `Music Fact: ${pickVariant(MUSIC_FACTS, rawMessage.length)}`;
      }
      return pickVariant(SHAYARIS, rawMessage.length);
    }
    case "wrapped_stats": {
      if (context.topSong || Number.isFinite(Number(context.likedCount))) {
        const parts = [];
        if (context.topSong) parts.push(`#1 song: **${context.topSong}**`);
        if (Number.isFinite(Number(context.likedCount))) parts.push(`**${Number(context.likedCount)}** liked tracks`);
        return `Tera Spodcast snapshot${tag}: ${parts.join(" · ")}.`;
      }
      return null;
    }
    case "app_actions": {
      if (/\b(kitne liked|how many liked|library stats|liked songs hai)\b/.test(rawMessage) && Number.isFinite(Number(context.likedCount))) {
        return `Teri Library me abhi **${Number(context.likedCount)} liked songs** hain${tag}. Chaho to unhe play kar du?`;
      }
      return null;
    }
    default:
      return null;
  }
}

// Returns extra metadata (pendingAction, topic, chips) so both backend session state and UI stay in sync
export function buildMlMeta(predicted, actions, { context = {}, message = "" } = {}) {
  const lower = String(message || "").toLowerCase();
  const timeInfo = getTimeVibe(context.timeHour);

  if (actions.length > 0) {
    const hasMood = actions.some((a) => a.type === "MOOD_QUEUE");
    return {
      pendingAction: null,
      topic: hasMood ? "mood" : null,
      chips: hasMood ? ["Aur songs", "Slowed + Reverb on", "30m sleep timer"] : [],
    };
  }

  switch (predicted.intent) {
    case "greeting":
      return {
        pendingAction: context.isPlaying ? null : timeInfo.pendingAction,
        topic: "greeting",
        chips: ["Haan laga do", "Kya haal hai?", "Slowed + Reverb on"],
      };
    case "thanks_bye":
      if (/\b(good night|gn|shubh ratri)\b/.test(lower) || (timeInfo.period === "night" && /\b(bye|alvida|tata)\b/.test(lower))) {
        return {
          pendingAction: {
            type: "ACTIONS",
            label: "Late Night Combo",
            actions: [
              { type: "SLOWED_REVERB", preset: "classic", enabled: true, label: "Slowed + Reverb" },
              { type: "SLEEP_TIMER", mode: "time", minutes: 30, label: "30m Timer" },
              { type: "MOOD_QUEUE", label: "Lo-Fi Chill Queue", moodLabel: "Lo-Fi Chill", query: "lofi chill hindi" },
            ],
          },
          topic: "night",
          chips: ["Haan laga do", "30m sleep timer"],
        };
      }
      return { pendingAction: null, topic: null, chips: [] };
    case "mood_talk":
      if (/\b(neend|sleepy|thak|tired|exhausted|so jana)\b/.test(lower)) {
        return {
          pendingAction: {
            type: "ACTIONS",
            label: "Sleep Chill Combo",
            actions: [
              { type: "SLOWED_REVERB", preset: "classic", enabled: true, label: "Slowed + Reverb" },
              { type: "SLEEP_TIMER", mode: "time", minutes: 30, label: "30m Timer" },
              { type: "MOOD_QUEUE", label: "Lo-Fi Chill Queue", moodLabel: "Lo-Fi Chill", query: "lofi chill hindi" },
            ],
          },
          topic: "mood_talk",
          chips: ["Haan laga do", "Lo-Fi chill lagao", "30m sleep timer"],
        };
      }
      if (/\b(bore|bored|boring|timepass)\b/.test(lower)) {
        return {
          pendingAction: {
            type: "ACTIONS",
            label: "Punjabi Hits Queue",
            actions: [{ type: "MOOD_QUEUE", label: "Punjabi Hits Queue", moodLabel: "Punjabi Hits", query: "latest punjabi hits" }],
          },
          topic: "mood_talk",
          chips: ["Haan laga do", "Joke sunao", "Party songs lagao"],
        };
      }
      if (/\b(khush|happy|excited|maza|mazaa|great day)\b/.test(lower)) {
        return {
          pendingAction: {
            type: "ACTIONS",
            label: "Party & Dance Queue",
            actions: [{ type: "MOOD_QUEUE", label: "Party & Dance Queue", moodLabel: "Party & Dance", query: "bollywood party dance hits" }],
          },
          topic: "mood_talk",
          chips: ["Haan laga do", "Bass boost", "Punjabi hits"],
        };
      }
      return {
        pendingAction: {
          type: "ACTIONS",
          label: "Calm Lo-Fi Combo",
          actions: [
            { type: "SLOWED_REVERB", preset: "classic", enabled: true, label: "Slowed + Reverb" },
            { type: "SLEEP_TIMER", mode: "time", minutes: 30, label: "30m Timer" },
            { type: "MOOD_QUEUE", label: "Lo-Fi & Chill Queue", moodLabel: "Lo-Fi & Chill", query: "lofi chill hindi" },
          ],
        },
        topic: "mood_talk",
        chips: ["Haan laga do", "Sad songs lagao", "Shayari sunao"],
      };
    case "entertainment": {
      if (/\b(joke|chutkula|hasao|funny|comedy)\b/.test(lower)) {
        return { pendingAction: null, topic: "joke", chips: ["Ek aur joke", "Shayari sunao", "Party songs lagao"] };
      }
      if (/\b(fact|trivia)\b/.test(lower)) {
        return { pendingAction: null, topic: "fact", chips: ["Ek aur fact", "Crossfade 6s", "Slowed + Reverb on"] };
      }
      return { pendingAction: null, topic: "shayari", chips: ["Ek aur shayari", "Slowed + Reverb on", "Sad songs lagao"] };
    }
    case "app_actions":
      if (/\b(kitne liked|how many liked|library stats|liked songs hai)\b/.test(lower) && Number(context.likedCount) > 0) {
        return {
          pendingAction: {
            type: "ACTIONS",
            label: "Liked Songs",
            actions: [{ type: "PLAY_LIKED", label: "Liked Songs" }],
          },
          topic: "library",
          chips: ["Haan laga do", "Open Wrapped"],
        };
      }
      return { pendingAction: null, topic: null, chips: [] };
    default:
      return { pendingAction: null, topic: null, chips: [] };
  }
}
