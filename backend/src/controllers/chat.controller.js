import { readJsonBody, cleanString } from "../utils/response.js";
import {
  predictIntent,
  extractMultiActions,
  resolveContextualFollowUp,
  buildMlReply,
  buildMlMeta,
} from "../ml/mlClassifier.js";

const DEFAULT_MODEL = "gemini-3.1-flash-lite";
const FALLBACK_MODEL = "gemini-flash-lite-latest";
const MAX_HISTORY_ITEMS = 14;
const MAX_MESSAGE_CHARS = 600;
const PER_MINUTE_LIMIT = 12;
const PER_DAY_LIMIT = 60;
const ONE_MIN_MS = 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_SESSIONS = 2000;

const CONVERSATIONAL_INTENTS = new Set([
  "general_chat",
  "mood_talk",
  "greeting",
  "entertainment",
  "thanks_bye",
  "identity_help",
]);

// Lightweight ML intents that can be answered instantly & contextually with 0 Gemini quota!
const FAST_LOCAL_ML_INTENTS = new Set([
  "greeting",
  "thanks_bye",
  "identity_help",
  "entertainment",
]);

const EMOTIONAL_OR_CHAT_CUE_RE =
  /\b(breakup|dil toot|neend aa|mood off|stress|stressed|tension|thak|tired|akela|lonely|miss |crush|bura lag|dukhi hoon|ro raha|ro rahi|bore ho|khush hoon|kya haal|kaise ho|joke|shayari|fun fact|music fact|fact batao|batao)\b/i;

// Lightweight per-user in-memory rate limits & short-term ML session context
// (keeps free Gemini tier safe from spam; pure ML automation calls bypass rate counter completely!)
const rateState = new Map();
const sessionState = new Map();

function getUserSession(userId) {
  const key = String(userId || "anon");
  const now = Date.now();
  const entry = sessionState.get(key);
  if (!entry) return null;
  if (now - entry.updatedAt > SESSION_TTL_MS) {
    sessionState.delete(key);
    return null;
  }
  return entry;
}

function updateUserSession(userId, patch = {}) {
  const key = String(userId || "anon");
  const now = Date.now();
  const prev = getUserSession(key) || {
    pendingAction: null,
    lastTopic: null,
    lastActionTypes: [],
    lastMood: null,
    updatedAt: now,
  };
  const next = {
    ...prev,
    ...patch,
    updatedAt: now,
  };
  sessionState.set(key, next);

  if (sessionState.size > MAX_SESSIONS) {
    for (const [k, v] of sessionState) {
      if (now - v.updatedAt > SESSION_TTL_MS) sessionState.delete(k);
    }
    if (sessionState.size > MAX_SESSIONS) {
      const oldestKey = sessionState.keys().next().value;
      if (oldestKey !== undefined) sessionState.delete(oldestKey);
    }
  }
  return next;
}

function rememberTurnState(userId, { actions = [], meta = {} } = {}) {
  const patch = {};
  if (actions.length > 0) {
    patch.lastActionTypes = actions.map((a) => a.type).filter(Boolean).slice(-4);
    const moodAct = actions.find((a) => a.type === "MOOD_QUEUE" && a.query);
    if (moodAct) {
      patch.lastMood = { label: moodAct.moodLabel || moodAct.label || "Mood", query: moodAct.query };
      patch.lastTopic = "mood";
    }
    patch.pendingAction = null;
  } else {
    if ("pendingAction" in meta) patch.pendingAction = meta.pendingAction || null;
    if (meta.topic) patch.lastTopic = meta.topic;
  }
  updateUserSession(userId, patch);
}

function checkRateLimit(userId) {
  const key = String(userId || "anon");
  const now = Date.now();
  let entry = rateState.get(key);
  if (!entry) {
    entry = { minReset: now + ONE_MIN_MS, minCount: 0, dayReset: now + ONE_DAY_MS, dayCount: 0 };
    rateState.set(key, entry);
  }
  if (now >= entry.minReset) {
    entry.minReset = now + ONE_MIN_MS;
    entry.minCount = 0;
  }
  if (now >= entry.dayReset) {
    entry.dayReset = now + ONE_DAY_MS;
    entry.dayCount = 0;
  }
  if (entry.minCount >= PER_MINUTE_LIMIT) {
    return { allowed: false, reason: "minute" };
  }
  if (entry.dayCount >= PER_DAY_LIMIT) {
    return { allowed: false, reason: "day" };
  }
  entry.minCount += 1;
  entry.dayCount += 1;

  // Periodic pruning so memory stays tiny
  if (rateState.size > 2000) {
    for (const [k, v] of rateState) {
      if (now >= v.dayReset) rateState.delete(k);
    }
  }
  return { allowed: true };
}

const BOT_TOOLS = [
  {
    functionDeclarations: [
      {
        name: "play_music",
        description:
          "Search and play music. Use only when the user clearly wants to hear something now.",
        parameters: {
          type: "OBJECT",
          properties: {
            query: { type: "STRING", description: "Song search words, e.g. 'hindi rain songs'" },
          },
          required: ["query"],
        },
      },
      {
        name: "control_player",
        description: "Control the current player when the user asks.",
        parameters: {
          type: "OBJECT",
          properties: {
            command: { type: "STRING", enum: ["PAUSE", "RESUME", "NEXT", "PREV", "LIKE_CURRENT"] },
          },
          required: ["command"],
        },
      },
    ],
  },
];

function toActions(parts) {
  const out = [];
  for (const part of parts) {
    const call = part?.functionCall;
    if (call?.name === "play_music") {
      const query = cleanString(call.args?.query, 80);
      if (query) out.push({ type: "MOOD_QUEUE", query, moodLabel: query, label: query });
    } else if (call?.name === "control_player") {
      const type = call.args?.command;
      if (["PAUSE", "RESUME", "NEXT", "PREV", "LIKE_CURRENT"].includes(type)) out.push({ type });
    }
  }
  return out.slice(0, 2);
}

// User's listening taste from D1; chat still works if this fails
async function getTaste(db, userId) {
  try {
    const top = await db
      .prepare(
        "SELECT title FROM user_activity WHERE user_id = ? AND title != '' ORDER BY play_count DESC, last_played_at DESC LIMIT 5"
      )
      .bind(userId)
      .all();
    return (top?.results || []).map((r) => cleanString(r.title, 60)).filter(Boolean).join(", ");
  } catch {
    return "";
  }
}

function buildSystemPrompt(context = {}, actions = []) {
  const parts = [];
  if (context.firstName) parts.push(`User name: ${cleanString(context.firstName, 40)}`);
  if (context.currentSong) {
    parts.push(
      `Currently playing: ${cleanString(context.currentSong, 120)}${
        context.isPlaying ? " (playing)" : " (paused)"
      }`
    );
  }
  if (context.slowedReverbEnabled) parts.push("Slowed + Reverb FX: ON");
  if (Number(context.crossfadeSec) > 0) parts.push(`Crossfade: ${Number(context.crossfadeSec)}s`);
  if (context.eqEnabled && context.eqPreset) parts.push(`EQ preset: ${cleanString(context.eqPreset, 24)}`);
  if (context.topSong) parts.push(`User's #1 Wrapped song: ${cleanString(context.topSong, 100)}`);
  if (Number.isFinite(Number(context.likedCount))) {
    parts.push(`Liked songs count: ${Number(context.likedCount)}`);
  }

  if (context.taste) parts.push(`User often plays: ${context.taste}`);

  const actionSummary = actions.map((a) => a.label).filter(Boolean).join(", ");
  const actionRule = actionSummary
    ? `AUTOMATION ALREADY TRIGGERED FOR THIS TURN: ${actionSummary}. Warmly acknowledge these actions as already turned on/queued in Spodcast — do NOT claim you couldn't perform them. Keep reply brief (1-3 sentences).`
    : "To play music or control the player, call the matching tool and add a short friendly line. Never claim you did something without calling a tool. For other settings, suggest short commands like 'slowed reverb on' or '30m sleep timer'.";

  return [
    "You are SpodBot, the warm, witty, concise music assistant built inside Spodcast (a Spotify-inspired music streaming web app).",
    "Language style: Mirror the user's language naturally (Hinglish if they write Hinglish, English if English). Keep replies short (2-4 concise sentences max), friendly, never robotic, never overly dramatic.",
    "Conversation rule: You can chat casually about everyday life, moods, feelings, jokes, shayari, and simple questions — but keep your main focus softly centered on Spodcast and music vibes (when natural, suggest a matching song mood, Slowed + Reverb, EQ, Sleep Timer, or playlist).",
    "Spodcast features you know accurately:",
    "- Slowed + Reverb (vinyl pitch-down speed 0.65x-1.35x + stereo hall convolution reverb, toggle in Fullscreen Player or /settings?tab=fx).",
    "- Apple Music-style Crossfade (0-12s S-curve equal-power overlap, mix-only warm EQ + 20kHz-550Hz low-pass sweep, Silence Tail Trim, Gapless same-album skip, Sound Check in /settings?tab=crossfade).",
    "- 5-Band Equalizer (Flat, Bass Boost, Vocal, Lo-fi, Club, Custom) & beat-reactive Visualizer (/settings?tab=eq).",
    "- Sleep Timer (15/30/45/60 min or End of track with 5s fade-out).",
    "- Custom User Playlists, Liked Songs, Listening Rooms (real-time synced with friends), Canvas video loops, Lyrics preview in Right Sidebar, Spodcast Wrapped (/wrapped), PWA install.",
    actionRule,
    parts.length ? `Live context: ${parts.join(" | ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function buildGeminiContents(history, message) {
  const contents = [];
  if (Array.isArray(history)) {
    const trimmed = history.slice(-MAX_HISTORY_ITEMS);
    for (const item of trimmed) {
      if (!item || typeof item !== "object") continue;
      const text = cleanString(item.text, 500);
      if (!text) continue;
      const role = item.role === "user" ? "user" : "model";
      // Merge consecutive same-role messages to keep Gemini API turn order valid
      if (contents.length > 0 && contents[contents.length - 1].role === role) {
        contents[contents.length - 1].parts[0].text += `\n${text}`;
      } else {
        contents.push({ role, parts: [{ text }] });
      }
    }
  }

  // Gemini requires conversation contents to start with a 'user' turn
  while (contents.length > 0 && contents[0].role !== "user") {
    contents.shift();
  }

  if (contents.length > 0 && contents[contents.length - 1].role === "user") {
    contents[contents.length - 1].parts[0].text += `\n${message}`;
  } else {
    contents.push({ role: "user", parts: [{ text: message }] });
  }

  return contents;
}

async function callGemini({ apiKey, model, systemPrompt, contents, tools }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      ...(tools ? { tools } : {}),
      generationConfig: {
        temperature: 0.75,
        maxOutputTokens: 500,
      },
    }),
    signal: AbortSignal.timeout(12000),
  });

  return res;
}

export const sendChatMessage = async (c) => {
  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const message = cleanString(data.message, MAX_MESSAGE_CHARS);
  if (!message) {
    return c.json({ success: false, message: "message is required" }, 400);
  }

  const user = c.get("user");
  const userId = user?.id || "anon";
  const firstName = user?.name ? String(user.name).split(" ")[0] : "";
  const ctx = data.context && typeof data.context === "object" ? data.context : {};
  const session = getUserSession(userId);
  c.header("Cache-Control", "no-store");

  // 0. Check context-dependent follow-ups first ("haan laga do", "aur kam karo", "isko like karo", "band kar do", "ek aur")
  const followUp = resolveContextualFollowUp(message, { session, context: ctx, firstName });
  if (followUp) {
    const meta = followUp.clearPending
      ? { pendingAction: null, topic: followUp.topic || null }
      : { pendingAction: null, topic: followUp.topic || session?.lastTopic || null };
    rememberTurnState(userId, { actions: followUp.actions, meta });
    return c.json({
      success: true,
      reply: followUp.reply,
      actions: followUp.actions,
      intent: followUp.intent,
      confidence: followUp.confidence,
      pendingAction: meta.pendingAction,
      lastTopic: meta.topic,
      chips: followUp.chips || [],
      source: "ml",
    });
  }

  // 1. Run custom lightweight ML classifier + multi-action extractor (<1ms, 0 external API cost)
  const predicted = predictIntent(message);
  const actions = extractMultiActions(message, predicted);
  const mlReply = buildMlReply(predicted, actions, { firstName, context: ctx, message });
  const mlMeta = buildMlMeta(predicted, actions, { context: ctx, message });

  const hasChatCue =
    CONVERSATIONAL_INTENTS.has(predicted.intent) ||
    EMOTIONAL_OR_CHAT_CUE_RE.test(message);

  // Pure automation commands & fast context-aware ML intents return instantly (zero Gemini call, unlimited quota!)
  const isPureAutomation = actions.length > 0 && !hasChatCue;
  const isFastLocalMl =
    actions.length === 0 &&
    Boolean(mlReply) &&
    predicted.confidence >= 0.5 &&
    (FAST_LOCAL_ML_INTENTS.has(predicted.intent) ||
      predicted.intent === "wrapped_stats" ||
      predicted.intent === "app_actions");

  if (isPureAutomation || isFastLocalMl || data.mode === "ml") {
    rememberTurnState(userId, { actions, meta: mlMeta });
    return c.json({
      success: true,
      reply: mlReply || `Done${firstName ? ` ${firstName}` : ""}!`,
      actions,
      intent: predicted.intent,
      confidence: predicted.confidence,
      pendingAction: mlMeta.pendingAction,
      lastTopic: mlMeta.topic,
      chips: mlMeta.chips,
      source: "ml",
    });
  }

  // 2. Conversational / mixed turn: polish reply with Gemini if configured & within rate limit
  const apiKey = String(c.env?.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    if (mlReply) {
      rememberTurnState(userId, { actions, meta: mlMeta });
      return c.json({
        success: true,
        reply: mlReply,
        actions,
        intent: predicted.intent,
        confidence: predicted.confidence,
        pendingAction: mlMeta.pendingAction,
        lastTopic: mlMeta.topic,
        chips: mlMeta.chips,
        source: "ml",
      });
    }
    return c.json(
      {
        success: false,
        code: "AI_NOT_CONFIGURED",
        message: "Gemini API key is not configured on backend",
      },
      503
    );
  }

  const limit = checkRateLimit(user?.id);
  if (!limit.allowed) {
    if (mlReply) {
      rememberTurnState(userId, { actions, meta: mlMeta });
      return c.json({
        success: true,
        reply: mlReply,
        actions,
        intent: predicted.intent,
        confidence: predicted.confidence,
        pendingAction: mlMeta.pendingAction,
        lastTopic: mlMeta.topic,
        chips: mlMeta.chips,
        source: "ml",
      });
    }
    return c.json(
      {
        success: false,
        code: "RATE_LIMITED",
        message:
          limit.reason === "minute"
            ? "Thoda slow! 1 minute me max 12 AI messages allowed hain."
            : "Aaj ka AI chat limit (60 messages) complete ho gaya — music commands abhi bhi full active hain!",
      },
      429
    );
  }

  const primaryModel = String(c.env?.GEMINI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const taste = await getTaste(c.env.music_db, user?.id);
  const tools = actions.length === 0 ? BOT_TOOLS : undefined;
  const systemPrompt = buildSystemPrompt(
    {
      ...ctx,
      firstName,
      taste,
    },
    actions
  );
  const contents = buildGeminiContents(data.history, message);

  try {
    let res = await callGemini({ apiKey, model: primaryModel, systemPrompt, contents, tools });

    // If configured model name isn't available on this key, retry once with fallback model
    if (res.status === 404 && primaryModel !== FALLBACK_MODEL) {
      res = await callGemini({ apiKey, model: FALLBACK_MODEL, systemPrompt, contents, tools });
    }

    if (res.status === 429) {
      if (mlReply) {
        rememberTurnState(userId, { actions, meta: mlMeta });
        return c.json({
          success: true,
          reply: mlReply,
          actions,
          intent: predicted.intent,
          confidence: predicted.confidence,
          pendingAction: mlMeta.pendingAction,
          lastTopic: mlMeta.topic,
          chips: mlMeta.chips,
          source: "ml",
        });
      }
      return c.json(
        {
          success: false,
          code: "UPSTREAM_RATE_LIMITED",
          message: "Gemini free quota temporarily busy hai — music commands abhi bhi chalenge!",
        },
        429
      );
    }

    if (!res.ok) {
      let errInfo = "";
      try {
        const errBody = await res.json();
        errInfo = errBody?.error?.status || errBody?.error?.message || "";
      } catch {
        // Ignore non-JSON error body
      }
      console.warn(
        `[chat] Gemini upstream error (${primaryModel}): HTTP ${res.status}`,
        String(errInfo).slice(0, 200)
      );
      if (mlReply) {
        rememberTurnState(userId, { actions, meta: mlMeta });
        return c.json({
          success: true,
          reply: mlReply,
          actions,
          intent: predicted.intent,
          confidence: predicted.confidence,
          pendingAction: mlMeta.pendingAction,
          lastTopic: mlMeta.topic,
          chips: mlMeta.chips,
          source: "ml",
        });
      }
      return c.json(
        {
          success: false,
          code: "UPSTREAM_ERROR",
          message: "AI reply abhi available nahi hai",
        },
        502
      );
    }

    const payload = await res.json();
    const parts = payload?.candidates?.[0]?.content?.parts || [];
    const aiActions = tools ? toActions(parts) : [];
    let reply = parts
      .map((p) => (typeof p?.text === "string" ? p.text : ""))
      .join("")
      .trim();

    if (!reply && aiActions.length > 0) reply = "Ho gaya!";

    if (!reply) {
      if (mlReply) {
        rememberTurnState(userId, { actions, meta: mlMeta });
        return c.json({
          success: true,
          reply: mlReply,
          actions,
          intent: predicted.intent,
          confidence: predicted.confidence,
          pendingAction: mlMeta.pendingAction,
          lastTopic: mlMeta.topic,
          chips: mlMeta.chips,
          source: "ml",
        });
      }
      return c.json(
        {
          success: false,
          code: "EMPTY_REPLY",
          message: "AI returned an empty reply",
        },
        502
      );
    }

    const finalActions = aiActions.length > 0 ? aiActions : actions;
    rememberTurnState(userId, { actions: finalActions, meta: mlMeta });
    return c.json({
      success: true,
      reply,
      actions: finalActions,
      intent: predicted.intent,
      confidence: predicted.confidence,
      pendingAction: aiActions.length > 0 ? null : mlMeta.pendingAction,
      lastTopic: mlMeta.topic,
      chips: aiActions.length > 0 ? [] : mlMeta.chips,
      source: actions.length > 0 ? "ml+gemini" : "gemini",
    });
  } catch (err) {
    if (mlReply) {
      rememberTurnState(userId, { actions, meta: mlMeta });
      return c.json({
        success: true,
        reply: mlReply,
        actions,
        intent: predicted.intent,
        confidence: predicted.confidence,
        pendingAction: mlMeta.pendingAction,
        lastTopic: mlMeta.topic,
        chips: mlMeta.chips,
        source: "ml",
      });
    }
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return c.json(
      {
        success: false,
        code: isTimeout ? "UPSTREAM_TIMEOUT" : "UPSTREAM_ERROR",
        message: "AI connection timed out",
      },
      isTimeout ? 504 : 502
    );
  }
};
