import { readJsonBody, cleanString } from "../utils/response.js";

const DEFAULT_MODEL = "gemini-3.1-flash-lite";
const FALLBACK_MODEL = "gemini-flash-lite-latest";
const MAX_HISTORY_ITEMS = 6;
const MAX_MESSAGE_CHARS = 600;
const PER_MINUTE_LIMIT = 12;
const PER_DAY_LIMIT = 60;
const ONE_MIN_MS = 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// Lightweight per-user in-memory rate limits (keeps free Gemini tier safe from spam)
const rateState = new Map();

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

function buildSystemPrompt(context = {}) {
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
    "Honesty rule: NEVER claim you already changed playback, volume, timer, or played a song yourself — if the user wants an action, tell them to type a short command like 'sad songs lagao', 'slowed reverb on', '30m sleep timer', 'bass boost', or 'crossfade 6s'.",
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

async function callGemini({ apiKey, model, systemPrompt, contents }) {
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
      generationConfig: {
        temperature: 0.75,
        maxOutputTokens: 280,
      },
    }),
    signal: AbortSignal.timeout(12000),
  });

  return res;
}

export const sendChatMessage = async (c) => {
  const apiKey = String(c.env?.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return c.json(
      {
        success: false,
        code: "AI_NOT_CONFIGURED",
        message: "Gemini API key is not configured on backend",
      },
      503
    );
  }

  const user = c.get("user");
  const limit = checkRateLimit(user?.id);
  if (!limit.allowed) {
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

  const { data, errorResponse } = await readJsonBody(c);
  if (errorResponse) return errorResponse;

  const message = cleanString(data.message, MAX_MESSAGE_CHARS);
  if (!message) {
    return c.json({ success: false, message: "message is required" }, 400);
  }

  const primaryModel = String(c.env?.GEMINI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const systemPrompt = buildSystemPrompt({
    ...(data.context && typeof data.context === "object" ? data.context : {}),
    firstName: user?.name ? String(user.name).split(" ")[0] : "",
  });
  const contents = buildGeminiContents(data.history, message);

  try {
    let res = await callGemini({ apiKey, model: primaryModel, systemPrompt, contents });

    // If configured model name isn't available on this key, retry once with fallback model
    if (res.status === 404 && primaryModel !== FALLBACK_MODEL) {
      res = await callGemini({ apiKey, model: FALLBACK_MODEL, systemPrompt, contents });
    }

    if (res.status === 429) {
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
    const reply = parts
      .map((p) => (typeof p?.text === "string" ? p.text : ""))
      .join("")
      .trim();

    if (!reply) {
      return c.json(
        {
          success: false,
          code: "EMPTY_REPLY",
          message: "AI returned an empty reply",
        },
        502
      );
    }

    c.header("Cache-Control", "no-store");
    return c.json({ success: true, reply });
  } catch (err) {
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
