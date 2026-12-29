// Conversational Hinglish + English brain for SpodBot
// 100% browser-side, zero API key — supports natural small talk + full Spodcast mastery

const MOOD_QUERY_MAP = [
  { keys: ["sad", "dukhi", "rona", "broken", "heartbreak", "dard", "bewafa", "tanha", "alone"], label: "Sad / Heartbreak", query: "sad hindi songs" },
  { keys: ["romantic", "love", "pyaar", "pyar", "ishq", "couple", "date"], label: "Romantic", query: "romantic hindi songs" },
  { keys: ["party", "dance", "club", "dj", "bhangra", "nach"], label: "Party & Dance", query: "bollywood party dance hits" },
  { keys: ["workout", "gym", "fitness", "running", "run", "pump", "energy", "energetic"], label: "Workout", query: "gym workout energetic songs" },
  { keys: ["lofi", "lo-fi", "chill", "relax", "sukoon", "calm", "peace", "shaant"], label: "Lo-Fi & Chill", query: "lofi chill hindi" },
  { keys: ["study", "focus", "coding", "padhai", "concentration"], label: "Focus & Study", query: "instrumental lofi study beats" },
  { keys: ["rain", "barish", "baarish", "monsoon"], label: "Rainy Mood", query: "baarish romantic hindi songs" },
  { keys: ["late night", "midnight", "raat"], label: "Late Night", query: "late night chill hindi songs" },
  { keys: ["drive", "car", "roadtrip", "long drive", "travel", "safar"], label: "Long Drive", query: "long drive bollywood songs" },
  { keys: ["punjabi"], label: "Punjabi Hits", query: "latest punjabi hits" },
  { keys: ["90s", "retro", "purane", "classic", "kumar sanu", "kishore"], label: "90s Retro Classics", query: "90s bollywood classics" },
  { keys: ["hip hop", "hiphop", "rap", "desi hip hop", "dhh"], label: "Desi Hip-Hop", query: "desi hip hop rap" },
  { keys: ["bhajan", "devotional", "bhakti", "aarti", "mandir", "krishna", "shiva", "hanuman"], label: "Devotional", query: "hindi bhajan devotional" },
  { keys: ["acoustic", "unplugged", "guitar"], label: "Acoustic Unplugged", query: "hindi acoustic unplugged" },
  { keys: ["happy", "khush", "fresh", "morning", "subah", "feel good", "good vibes"], label: "Feel Good", query: "feel good bollywood songs" },
  { keys: ["english", "pop", "global", "trending"], label: "Trending Pop", query: "english pop hits" },
];

const JOKES = [
  "Teacher: Music class me sabse sad note kaunsa hai?\nStudent: Sir, exam ka **zero** — par tension mat lo, ek mast gana sunte hain!",
  "Mera friend bola: 'Mujhe sleep timer nahi chahiye, main gaana sunte hi so jata hoon.'\nMaine kaha: Bhai, Slowed + Reverb on karke dekha kya?",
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
  "Same music repeat sunne par brain dopamine release karta hai — bilkul waise jaise favourite dish dobara khane par.",
];

// Casual chat words that strongly signal a sentence is conversation, NOT a song search
const CHAT_SIGNAL_WORDS = new Set([
  "kya", "kyun", "kyu", "kaise", "kaisa", "kaisi", "kaun", "kahan", "kab",
  "hai", "hain", "hoon", "hu", "tha", "thi", "the", "ho", "hoga", "rahi", "raha", "rahe",
  "nahi", "nhi", "na", "mat", "bhi", "toh", "aur", "par", "lekin", "matlab",
  "mera", "meri", "mere", "tera", "teri", "mere", "tum", "aap", "main", "mai", "hum", "mujhe", "tujhe",
  "aaj", "kal", "abhi", "bahut", "bohot", "bhot", "zyada", "thoda", "accha", "acha", "bura", "sahi", "galat",
  "what", "why", "how", "who", "when", "where", "is", "are", "was", "were", "am",
  "you", "your", "i", "im", "me", "my", "we", "dont", "cant", "should", "would", "could",
  "about", "tell", "say", "think", "feel", "feeling", "just", "really", "very", "because",
]);

function pickRandom(arr, seedOffset = 0) {
  if (!arr?.length) return "";
  const idx = (Math.floor(Date.now() / 700) + seedOffset + Math.floor(Math.random() * arr.length)) % arr.length;
  return arr[idx];
}

function cleanSpaces(text) {
  return String(text || "")
    .replace(/[^\p{L}\p{N}\s:+\-']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripCommandWords(text) {
  const stopPatterns = [
    /\b(please|pls|plz|yaar|bhai|bro|boss|dude|jara|zara|thoda|abhi|ek|koi|mujhe|mera|mere|ki|ka|ke|se|pe|par|ko)\b/gi,
    /\b(play|search|find|put on|queue|start|open|show|give|suggest|recommend)\b/gi,
    /\b(lagao|laga do|bajao|baja do|sunao|suna do|chalao|chala do|dhundo|dhundh|nikalo|dikhao|karo|kar do|kro)\b/gi,
    /\b(song|songs|gaana|gaane|gana|music|track|tracks|audio)\b/gi,
  ];
  let out = text;
  for (const re of stopPatterns) {
    out = out.replace(re, " ");
  }
  return out.replace(/\s+/g, " ").trim();
}

function hasAny(text, phrases) {
  return phrases.some((p) => {
    const escaped = p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, "i").test(text);
  });
}

function hasPlayVerb(lower) {
  return /\b(play|lagao|laga do|bajao|baja do|sunao|suna do|chalao|chala do|search|find|dhundo|nikalo)\b/.test(lower);
}

export function getTimeGreeting(firstName = "") {
  const hour = new Date().getHours();
  const nameSuffix = firstName ? ` ${firstName}` : "";
  if (hour >= 5 && hour < 12) return { greeting: `Good morning${nameSuffix}!`, vibe: "Feel Good", query: "morning fresh bollywood songs" };
  if (hour >= 12 && hour < 17) return { greeting: `Good afternoon${nameSuffix}!`, vibe: "Midday Chill", query: "lofi chill hindi" };
  if (hour >= 17 && hour < 21) return { greeting: `Good evening${nameSuffix}!`, vibe: "Golden Hour", query: "evening acoustic bollywood" };
  return { greeting: `Hey night owl${nameSuffix}!`, vibe: "Late Night Slowed", query: "late night chill hindi songs" };
}

export function parseChatbotIntent(rawInput, context = {}) {
  const cleaned = cleanSpaces(rawInput);
  const lower = cleaned.toLowerCase();
  const words = lower ? lower.split(" ") : [];

  if (!lower) return { type: "EMPTY" };

  // 0. Conversational follow-up confirmations when SpodBot just suggested something!
  if (context?.pendingAction && words.length <= 4) {
    if (hasAny(lower, ["haan", "han", "ha", "yes", "yup", "yeah", "sure", "ok", "okay", "done", "chalu", "laga do", "lagao", "kar do", "banao", "chalega"])) {
      return { type: "CONFIRM_PENDING", pending: context.pendingAction };
    }
    if (hasAny(lower, ["nahi", "nhi", "no", "nope", "rehne do", "baad me", "skip", "not now"])) {
      return { type: "DECLINE_PENDING" };
    }
  }

  // 1. "More / Aur" follow-up when user just listened to a mood queue or got a joke/shayari
  if (words.length <= 3 && hasAny(lower, ["aur", "more", "another", "ek aur", "next one"])) {
    if (context?.lastTopic === "joke") return { type: "SMALL_TALK", topic: "joke" };
    if (context?.lastTopic === "shayari") return { type: "SMALL_TALK", topic: "shayari" };
    if (context?.lastTopic === "fact") return { type: "SMALL_TALK", topic: "fact" };
    if (context?.lastMoodQuery) {
      return { type: "MOOD_QUEUE", label: context.lastMoodLabel || "More Vibes", query: context.lastMoodQuery };
    }
  }

  // 2. Help / Capabilities (avoid hijacking specific how-to questions like "room kaise use kare")
  if (
    hasAny(lower, ["help", "commands", "what can you do", "kya kar sakte", "kya kr skte", "features"]) ||
    /\b(app|spodcast|bot|spodbot)\s+kaise\s+use\b/.test(lower) ||
    /^(kaise use kare|kaise use karu|how to use)$/.test(lower)
  ) {
    return { type: "HELP" };
  }

  // 3. About SpodBot / Identity
  if (
    /\b(who are you|tum kaun|kon ho|tera naam|your name|what are you|who made you|kisne banaya|real human|ai ho|bot ho)\b/.test(lower)
  ) {
    return { type: "SMALL_TALK", topic: "identity" };
  }

  // 4. How are you / casual check-in
  if (
    /\b(how are you|kaise ho|kaisa hai|kya haal|kya chal raha|whats up|what's up|sab badiya|sab theek|aur batao|kuch naya)\b/.test(lower)
  ) {
    return { type: "SMALL_TALK", topic: "how_are_you" };
  }

  // 5. Greetings (short)
  if (
    words.length <= 3 &&
    hasAny(lower, ["hi", "hello", "hey", "hlo", "namaste", "yo", "sup", "hola", "heyy", "hii", "hiii"])
  ) {
    return { type: "GREETING" };
  }

  // 6. Time-of-day greetings
  if (/\b(good morning|gm|suprabhat)\b/.test(lower)) {
    return { type: "SMALL_TALK", topic: "morning" };
  }
  if (/\b(good night|gn|shubh ratri|sone ja raha|sone ja rahi)\b/.test(lower)) {
    return { type: "SMALL_TALK", topic: "night" };
  }
  if (/\b(good evening|good afternoon)\b/.test(lower)) {
    return { type: "SMALL_TALK", topic: "evening" };
  }

  // 7. Time / Date / Day
  if (/\b(time kya|kitne baje|what time|aaj kya din|what day|today's date|aaj ki date|date kya)\b/.test(lower)) {
    return { type: "SMALL_TALK", topic: "clock" };
  }

  // 8. Jokes / Shayari / Fun facts
  if (/\b(joke|chutkula|hasao|funny|comedy)\b/.test(lower)) {
    return { type: "SMALL_TALK", topic: "joke" };
  }
  if (/\b(shayari|sher|poem|poetry|lines)\b/.test(lower)) {
    return { type: "SMALL_TALK", topic: "shayari" };
  }
  if (/\b(fun fact|music fact|fact batao|fact sunao|trivia)\b/.test(lower)) {
    return { type: "SMALL_TALK", topic: "fact" };
  }

  // 9. Thanks / Bye / Playful compliments & banter
  if (
    words.length <= 5 &&
    hasAny(lower, ["thanks", "thank you", "ty", "shukriya", "dhanyawad", "awesome", "mast", "op", "great", "amazing", "best"])
  ) {
    return { type: "THANKS" };
  }
  if (words.length <= 4 && hasAny(lower, ["bye", "goodbye", "alvida", "tata", "see you", "chalta hoon", "chalti hoon"])) {
    return { type: "SMALL_TALK", topic: "bye" };
  }
  if (/\b(love you|i like you|cute ho|smart ho|shadi|marry me|miss you)\b/.test(lower)) {
    return { type: "SMALL_TALK", topic: "compliment" };
  }
  if (/\b(pagal|bewakoof|stupid|dumb|bakwas|bekar)\b/.test(lower)) {
    return { type: "SMALL_TALK", topic: "roast" };
  }

  // 10. Wrapped / Stats / Library summary
  if (
    /\b(wrapped|recap|top song|top songs|top artist|top artists|stats|listening time|peak hour|most played|mera top)\b/.test(lower)
  ) {
    return { type: "WRAPPED" };
  }
  if (/\b(kitne liked|how many liked|library stats|meri library me kitne|kitne playlist|kitni playlist)\b/.test(lower)) {
    return { type: "LIBRARY_STATS" };
  }

  // 11. Spodcast Queue Inspection & Management
  if (/\b(queue me kya|what's in queue|whats in queue|show queue|queue dikhao|next kya hai|aage kaunsa|kitne song queue)\b/.test(lower)) {
    return { type: "SHOW_QUEUE" };
  }
  if (/\b(clear queue|queue clear|queue saaf|queue hatao|empty queue)\b/.test(lower)) {
    return { type: "CLEAR_QUEUE" };
  }

  // 12. Create Custom Playlist & Feature How-To Guide (Spodcast mastery!)
  if (/\b(create playlist|new playlist|playlist banao|playlist banani|naya playlist|playlist kaise banay|playlist kaise bana)\b/.test(lower)) {
    return { type: "CREATE_PLAYLIST" };
  }
  if (/\b(listening room|listen together|room kaise|dost ke saath|friends ke saath|party room|room feature)\b/.test(lower)) {
    return { type: "SPODCAST_INFO", topic: "rooms" };
  }
  if (/\b(pwa|install app|app install|home screen|offline use|offline mode)\b/.test(lower)) {
    return { type: "SPODCAST_INFO", topic: "pwa" };
  }
  if (/\b(lyrics kahan|where is lyrics|lyrics kaise|lyrics feature|lyrics)\b/.test(lower) && !hasPlayVerb(lower)) {
    return { type: "SPODCAST_INFO", topic: "lyrics" };
  }
  if (/\b(download kaise|how to download|mp3 download|save song offline)\b/.test(lower)) {
    return { type: "SPODCAST_INFO", topic: "download" };
  }
  if (/\b(canvas kaise|canvas on|canvas off|canvas video|canvas feature)\b/.test(lower)) {
    if (/\b(off|band|disable)\b/.test(lower)) return { type: "TOGGLE_CANVAS", value: false };
    if (/\b(on|chalu|enable)\b/.test(lower)) return { type: "TOGGLE_CANVAS", value: true };
    return { type: "SPODCAST_INFO", topic: "canvas" };
  }
  if (/\b(visualizer)\b/.test(lower)) {
    if (/\b(off|band|disable|hide)\b/.test(lower)) return { type: "TOGGLE_VISUALIZER", value: false };
    if (/\b(on|chalu|enable|show)\b/.test(lower)) return { type: "TOGGLE_VISUALIZER", value: true };
    return { type: "SPODCAST_INFO", topic: "visualizer" };
  }
  if (/\b(shortcut|shortcuts|keyboard key|hotkey)\b/.test(lower)) {
    return { type: "OPEN_SETTINGS", tab: "shortcuts" };
  }

  // 13. Slowed + Reverb / Nightcore FX
  if (/\b(slowed|reverb|nightcore|hall reverb|deep slowed|audio fx|fx)\b/.test(lower)) {
    if (/\b(kaise|how|what is|kya hota|explain)\b/.test(lower)) {
      return { type: "SPODCAST_INFO", topic: "slowed_reverb" };
    }
    if (/\b(off|band|disable|stop|normal|reset|hatao|hatado)\b/.test(lower)) {
      return { type: "SLOWED_REVERB", preset: "normal", enabled: false };
    }
    if (/\bdeep\b/.test(lower)) {
      return { type: "SLOWED_REVERB", preset: "deep", enabled: true };
    }
    if (/\bhall\b/.test(lower)) {
      return { type: "SLOWED_REVERB", preset: "hall", enabled: true };
    }
    if (/\bnightcore\b/.test(lower)) {
      return { type: "SLOWED_REVERB", preset: "nightcore", enabled: true };
    }
    return { type: "SLOWED_REVERB", preset: "classic", enabled: true };
  }

  // 14. Sleep Timer
  if (/\b(sleep|timer|band kar dena)\b/.test(lower) || /\b(15|30|45|60)\s*(m|min|mins|minute|minutes)\b/.test(lower)) {
    if (/\b(off|cancel|stop|band|hatao|hatado|clear)\b/.test(lower)) {
      return { type: "SLEEP_TIMER", mode: "cancel" };
    }
    if (/\b(end of track|track end|gaana khatam|song end|last song|current song end)\b/.test(lower)) {
      return { type: "SLEEP_TIMER", mode: "track" };
    }
    const minMatch = lower.match(/\b(\d{1,3})\s*(m|min|mins|minute|minutes)?\b/);
    const minutes = minMatch ? Number(minMatch[1]) : 30;
    if (Number.isFinite(minutes) && minutes >= 1 && minutes <= 180) {
      return { type: "SLEEP_TIMER", mode: "time", minutes };
    }
    return { type: "SLEEP_TIMER", mode: "open" };
  }

  // 15. Crossfade
  if (/\b(crossfade|cross fade|fade|mixing|mix)\b/.test(lower) && !/\b(remix|mixtape)\b/.test(lower)) {
    if (/\b(kaise|how|what is|kya hota|explain|apple music)\b/.test(lower)) {
      return { type: "SPODCAST_INFO", topic: "crossfade" };
    }
    if (/\b(off|band|disable|0s?)\b/.test(lower)) {
      return { type: "CROSSFADE", seconds: 0 };
    }
    if (/\b(preview|test|check|try)\b/.test(lower)) {
      return { type: "PREVIEW_MIX" };
    }
    const secMatch = lower.match(/\b(\d{1,2})\s*(s|sec|secs|second|seconds)?\b/);
    if (secMatch) {
      const sec = Math.max(0, Math.min(12, Number(secMatch[1])));
      return { type: "CROSSFADE", seconds: sec };
    }
    return { type: "OPEN_SETTINGS", tab: "crossfade" };
  }

  // 16. Equalizer presets
  if (/\b(bass boost|bass|equalizer|eq|vocal eq|lofi eq|club eq)\b/.test(lower)) {
    if (/\b(off|band|flat|reset|disable)\b/.test(lower)) {
      return { type: "EQ_PRESET", preset: "flat" };
    }
    if (/\bbass\b/.test(lower)) return { type: "EQ_PRESET", preset: "bass" };
    if (/\bvocal\b/.test(lower)) return { type: "EQ_PRESET", preset: "vocal" };
    if (/\blofi|lo-fi\b/.test(lower)) return { type: "EQ_PRESET", preset: "lofi" };
    if (/\bclub\b/.test(lower)) return { type: "EQ_PRESET", preset: "club" };
    return { type: "OPEN_SETTINGS", tab: "eq" };
  }

  // 17. Volume / Mute
  if (/\b(mute|chup|silent)\b/.test(lower) && !/\bunmute\b/.test(lower)) {
    return { type: "MUTE", muted: true };
  }
  if (/\bunmute\b/.test(lower)) {
    return { type: "MUTE", muted: false };
  }
  if (/\b(volume|vol|awaaz|awaz|sound)\b/.test(lower)) {
    const numMatch = lower.match(/\b(\d{1,3})\b/);
    if (numMatch) {
      return { type: "VOLUME", value: Math.max(0, Math.min(100, Number(numMatch[1]))) };
    }
    if (/\b(up|badhao|badha|zyada|high|loud|full|max|tez)\b/.test(lower)) {
      return { type: "VOLUME_DELTA", delta: /\b(full|max)\b/.test(lower) ? 100 : 15 };
    }
    if (/\b(down|kam|low|dheere|quiet)\b/.test(lower)) {
      return { type: "VOLUME_DELTA", delta: -15 };
    }
  }

  // 18. Shuffle & Repeat
  if (/\bshuffle\b/.test(lower)) {
    if (/\b(off|band|disable)\b/.test(lower)) return { type: "SHUFFLE", value: false };
    if (/\b(on|chalu|enable)\b/.test(lower)) return { type: "SHUFFLE", value: true };
    return { type: "SHUFFLE", value: null };
  }
  if (/\b(repeat|loop)\b/.test(lower)) {
    if (/\b(off|band)\b/.test(lower)) return { type: "REPEAT", mode: "off" };
    if (/\b(one|ek|this|single|current)\b/.test(lower)) return { type: "REPEAT", mode: "one" };
    if (/\b(all|sab|queue)\b/.test(lower)) return { type: "REPEAT", mode: "all" };
    return { type: "REPEAT", mode: "cycle" };
  }

  // 19. Like current song / Now Playing info
  if (/\b(like this|like song|ye like|heart this|save song|favorite)\b/.test(lower)) {
    return { type: "LIKE_CURRENT" };
  }
  if (/\b(now playing|current song|kaunsa gana|kaunsa gaana|what song|which song|playing right now)\b/.test(lower)) {
    return { type: "NOW_PLAYING" };
  }

  // 20. Liked songs & Navigation
  if (/\b(liked songs|liked song|favorites|favourites)\b/.test(lower)) {
    if (hasPlayVerb(lower)) return { type: "PLAY_LIKED" };
    return { type: "NAVIGATE", path: "/liked", label: "Liked Songs" };
  }
  if (/\b(open library|my library|library kholo|my playlists|library)\b/.test(lower) && words.length <= 4) {
    return { type: "NAVIGATE", path: "/library", label: "Library" };
  }
  if (/\b(open settings|settings kholo|settings)\b/.test(lower) && words.length <= 4) {
    return { type: "OPEN_SETTINGS", tab: "playback" };
  }
  if (/\b(open home|home page|home jao|home)\b/.test(lower) && words.length <= 3) {
    return { type: "NAVIGATE", path: "/", label: "Home" };
  }
  if (/\b(open search|search page|browse)\b/.test(lower) && words.length <= 3) {
    return { type: "NAVIGATE", path: "/search", label: "Search" };
  }
  if (/\b(open profile|my profile|profile dikhao|profile)\b/.test(lower) && words.length <= 3) {
    return { type: "NAVIGATE", path: "/user/me", label: "Profile" };
  }

  // 21. Simple Playback Transport Controls
  if (words.length <= 3) {
    if (hasAny(lower, ["pause", "stop", "ruk", "roko", "band karo", "hold"])) {
      return { type: "PAUSE" };
    }
    if (hasAny(lower, ["resume", "continue", "unpause", "chalu karo", "start"]) || lower === "play") {
      return { type: "RESUME" };
    }
    if (hasAny(lower, ["next", "skip", "agla", "aage", "next song"])) {
      return { type: "NEXT" };
    }
    if (hasAny(lower, ["prev", "previous", "pichla", "back", "last song"])) {
      return { type: "PREV" };
    }
  }

  // 22. Conversational Emotional / Life Vibe talk (WITHOUT forcing auto-play — warm reply + offer!)
  if (!hasPlayVerb(lower)) {
    if (/\b(bore|bored|boring|mann nahi lag|kuch karne ko nahi|timepass)\b/.test(lower)) {
      return { type: "SMALL_TALK", topic: "bored" };
    }
    if (/\b(thak|tired|exhausted|neend aa|sleepy|so jana)\b/.test(lower)) {
      return { type: "SMALL_TALK", topic: "tired" };
    }
    if (/\b(mood off|stress|stressed|tension|breakup|dil toot|ro raha|ro rahi|depressed|low feel|upset|akela|lonely|anxious)\b/.test(lower)) {
      return { type: "SMALL_TALK", topic: "mood_low" };
    }
    if (/\b(khush|excited|mazaa|maza aa|happy today|great day|celebrate|party mood|good day)\b/.test(lower)) {
      return { type: "SMALL_TALK", topic: "happy" };
    }
    if (/\b(crush|pyaar ho|date pe|miss kar raha|miss kar rahi|miss her|miss him|gf|bf|in love)\b/.test(lower)) {
      return { type: "SMALL_TALK", topic: "crush" };
    }
    if (/\b(chai|coffee|barish ho|baarish ho|weather|thandi|garmi|bhookh|khana|dinner|lunch)\b/.test(lower)) {
      return { type: "SMALL_TALK", topic: "cozy" };
    }
    if (/\b(exam|padhai|study kar|coding kar|office|kaam bahut|assignment|work load)\b/.test(lower)) {
      return { type: "SMALL_TALK", topic: "focus" };
    }
    if (/\b(gym ja|workout kar|running ja|cardio)\b/.test(lower)) {
      return { type: "SMALL_TALK", topic: "gym" };
    }
  }

  // 23. Mood / Vibe smart queue match
  const explicitPlay = hasPlayVerb(lower);
  for (const mood of MOOD_QUERY_MAP) {
    if (mood.keys.some((k) => hasAny(lower, [k]))) {
      const leftover = stripCommandWords(lower)
        .replace(new RegExp(`\\b(${mood.keys.join("|")})\\b`, "gi"), " ")
        .replace(/\b(mood|vibe|vibes|hits|latest|best|playlist|mix|hindi|ke|wali|wala)\b/gi, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (leftover.length <= 2) {
        return {
          type: "MOOD_QUEUE",
          label: mood.label,
          query: mood.query,
        };
      }
    }
  }

  // 24. Explicit Play / Search query
  if (explicitPlay) {
    const query = stripCommandWords(cleaned);
    if (query.length >= 2) {
      return {
        type: "SEARCH_PLAY",
        query,
        autoPlayFirst: /\b(play|lagao|laga do|bajao|baja do|sunao|suna do|chalao|chala do)\b/.test(lower),
      };
    }
  }

  // 25. Anti-false-search guard: if the message sounds like a conversational sentence or general question,
  // respond warmly instead of searching JioSaavn for random prose!
  const chatHits = words.filter((w) => CHAT_SIGNAL_WORDS.has(w)).length;
  const looksLikeQuestion =
    rawInput.includes("?") ||
    /^(what|why|how|who|when|where|kya|kyun|kyu|kaise|kaun|kahan|kab|batao|tell me|can you|do you)\b/.test(lower);

  if (looksLikeQuestion || chatHits >= 2 || words.length >= 5) {
    return { type: "GENERAL_CHAT", raw: cleaned };
  }

  // 26. Short song / artist name lookup (e.g. "kesariya", "arijit singh", "diljit")
  const fallback = stripCommandWords(cleaned);
  if (fallback.length >= 2 && words.length <= 4 && chatHits === 0) {
    return { type: "SEARCH_PLAY", query: fallback, autoPlayFirst: false };
  }

  return { type: "GENERAL_CHAT", raw: cleaned };
}

export function buildSmallTalkResponse(topic, { firstName = "" } = {}) {
  const nameTag = firstName ? ` ${firstName}` : "";

  switch (topic) {
    case "identity":
      return {
        text: `Main **SpodBot** hoon — tumhara personal **Spodcast** music buddy! Normal chitchat bhi kar sakta hoon, par asli magic mera music control me hai: songs play karna, Slowed + Reverb, EQ, Crossfade, Sleep Timer, custom playlists aur Wrapped.`,
        chips: ["Sad songs lagao", "Slowed + Reverb on", "Mera top song kya hai?"],
      };

    case "how_are_you":
      return {
        text: pickRandom([
          `Mast hoon${nameTag}, bas beats ke saath ready baitha hoon! Tum batao, aaj kaisa chal raha hai?`,
          `Ekdum solid${nameTag}! Volume check kar raha tha — tumhara mood kaisa hai aaj?`,
          `Badhiya hoon yaar! Bas wait kar raha tha koi accha track lagane ka. Tum kaise ho?`,
        ]),
        chips: ["Bore ho raha hoon", "Mood off hai", "Feel good songs lagao"],
      };

    case "morning": {
      const { greeting } = getTimeGreeting(firstName);
      return {
        text: `${greeting} Chai/coffee ready? Din ki shuruaat ek fresh playlist ke saath karein?`,
        chips: ["Feel good songs lagao", "Bhajan lagao", "Open Wrapped"],
        pendingAction: { type: "MOOD_QUEUE", label: "Feel Good", query: "morning fresh bollywood songs" },
      };
    }

    case "evening":
      return {
        text: `Good evening${nameTag}! Din kaisa gaya? Sham ki vibe ke liye acoustic ya chill lo-fi lagau?`,
        chips: ["Lo-Fi & Chill", "Acoustic unplugged", "Long drive songs"],
        pendingAction: { type: "MOOD_QUEUE", label: "Evening Chill", query: "evening acoustic bollywood" },
      };

    case "night":
      return {
        text: `Good night${nameTag}! Sone se pehle **30m sleep timer** aur soft lo-fi / Slowed + Reverb laga du?`,
        chips: ["30m sleep timer", "Slowed + Reverb on", "Lo-Fi chill lagao"],
        pendingAction: { type: "NIGHT_COMBO" },
      };

    case "clock": {
      const now = new Date();
      const timeStr = now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
      const dayStr = now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
      const { vibe, query } = getTimeGreeting(firstName);
      return {
        text: `Abhi **${timeStr}** ho rahe hain (**${dayStr}**). Iss time ke liye **${vibe}** vibe best lagegi — lagau kya?`,
        chips: [`Play ${vibe}`, "Open Wrapped"],
        pendingAction: { type: "MOOD_QUEUE", label: vibe, query },
      };
    }

    case "joke":
      return {
        text: pickRandom(JOKES),
        chips: ["Ek aur joke", "Shayari sunao", "Party songs lagao"],
        lastTopic: "joke",
      };

    case "shayari":
      return {
        text: pickRandom(SHAYARIS),
        chips: ["Ek aur shayari", "Slowed + Reverb on", "Sad songs lagao"],
        lastTopic: "shayari",
      };

    case "fact":
      return {
        text: `Music Fact: ${pickRandom(MUSIC_FACTS)}`,
        chips: ["Ek aur fact", "Crossfade 6s", "Slowed + Reverb on"],
        lastTopic: "fact",
      };

    case "bored":
      return {
        text: pickRandom([
          `Bore ho rahe ho? Chalo vibe switch karte hain! Punjabi beats, Desi Hip-Hop, ya kuch naya discover karein?`,
          `Boredom ka best ilaaj: high-energy tracks ya ek mast **Listen Together** room! Kya try karein?`,
        ]),
        chips: ["Punjabi hits", "Desi hip hop", "Party songs lagao", "Joke sunao"],
        pendingAction: { type: "MOOD_QUEUE", label: "Punjabi Hits", query: "latest punjabi hits" },
      };

    case "tired":
      return {
        text: `Lagta hai kaafi lamba din tha${nameTag}. Thoda aaram karo — soft Lo-Fi + **30m sleep timer** chalu kar du?`,
        chips: ["30m sleep timer", "Lo-Fi chill lagao", "Deep slowed"],
        pendingAction: { type: "NIGHT_COMBO" },
      };

    case "mood_low":
      return {
        text: pickRandom([
          `Samajh sakta hoon${nameTag}, kabhi kabhi bas mood heavy ho jata hai. Agar bolna ho to yahan hoon — aur agar halkapan chahiye to sukoon bhare **Slowed + Reverb** ya soft songs laga du?`,
          `Arre yaar, tension thodi side rakho. Chaaho to bas relax karo, main calm **Lo-Fi & Chill** queue ya emotional classics laga sakta hoon. Lagau kya?`,
        ]),
        chips: ["Lo-Fi chill lagao", "Sad songs lagao", "Slowed + Reverb on", "Shayari sunao"],
        pendingAction: { type: "MOOD_QUEUE", label: "Sukoon & Lo-Fi", query: "lofi chill hindi" },
      };

    case "happy":
      return {
        text: pickRandom([
          `Arey waah${nameTag}! Ye energy toh maintain rehni chahiye! Party ya feel-good hits chala du?`,
          `Mast vibe hai aaj! Celebration ke liye upbeat Bollywood/Punjabi queue lagau?`,
        ]),
        chips: ["Party songs lagao", "Feel good songs", "Punjabi hits"],
        pendingAction: { type: "MOOD_QUEUE", label: "Party & Dance", query: "bollywood party dance hits" },
      };

    case "crush":
      return {
        text: `Oho${nameTag}, romantic vibes chal rahi hain! Ek dreamy **Romantic** playlist aur halka reverb lagau kya?`,
        chips: ["Romantic lagao", "Slowed + Reverb on", "Shayari sunao"],
        pendingAction: { type: "MOOD_QUEUE", label: "Romantic", query: "romantic hindi songs" },
      };

    case "cozy":
      return {
        text: `Uff, ekdum cozy setup hai! Chai/baarish aur mellow tracks ka combo unbeatable hota hai — acoustic ya rainy mood queue lagau?`,
        chips: ["Rainy mood songs", "Acoustic unplugged", "Lo-Fi chill"],
        pendingAction: { type: "MOOD_QUEUE", label: "Rainy / Cozy", query: "baarish romantic hindi songs" },
      };

    case "focus":
      return {
        text: `Full focus mode on${nameTag}! Bina distraction wale instrumental **Lo-Fi study beats** lagau?`,
        chips: ["Focus & study beats", "EQ Vocal", "25m sleep timer"],
        pendingAction: { type: "MOOD_QUEUE", label: "Focus & Study", query: "instrumental lofi study beats" },
      };

    case "gym":
      return {
        text: `Let's go${nameTag}! Pump up ke liye **Workout hits + Bass Boost** lagau kya?`,
        chips: ["Workout songs lagao", "Bass boost", "Punjabi hits"],
        pendingAction: { type: "GYM_COMBO" },
      };

    case "compliment":
      return {
        text: pickRandom([
          `Hehe shukriya${nameTag}! Main hamesha tumhari playlist ke liye hazir hoon. Ab batao kaunsa track lagau?`,
          `Aww, main to sirf **Spodcast** ka humble bot hoon — par tumhara music taste sach me top-tier hai!`,
        ]),
        chips: ["Mera top song kya hai?", "Romantic lagao"],
      };

    case "roast":
      return {
        text: `Ouch! Main to sirf accha music sunane ki koshish kar raha tha — ek zabardast track lagwa ke mood fix karu?`,
        chips: ["Punjabi hits", "Bass boost", "Joke sunao"],
      };

    case "bye":
      return {
        text: `Bye${nameTag}! Jab bhi gaane sunne hon ya mood change karna ho, wapas ping kar dena. Take care!`,
        chips: ["30m sleep timer", "Open Wrapped"],
      };

    default:
      return {
        text: `Main yahan hoon! Batao kaise help karu — casual baat ya koi badhiya music vibe?`,
        chips: ["Help", "Sad songs lagao", "Slowed + Reverb on"],
      };
  }
}

export function buildSpodcastInfoResponse(topic) {
  switch (topic) {
    case "rooms":
      return {
        text: "**Listening Rooms (Listen Together):** Top Navbar me **Users icon** par click karke room create ya join karo. Room code share karo — sabka Play, Pause, aur Seek real-time sync rehta hai! (Room active hone par Crossfade & Speed auto-pause rehte hain.)",
        chips: ["Crossfade 6s", "Slowed + Reverb on"],
      };
    case "pwa":
      return {
        text: "**Install Spodcast App (PWA):** Chrome/Edge me Profile menu → **Install App** (ya Settings → Data & Storage). iPhone Safari par **Share → Add to Home Screen** tap karo.",
        actions: [{ label: "Open Storage Settings", path: "/settings?tab=storage" }],
      };
    case "lyrics":
      return {
        text: "**Lyrics Preview:** Right Sidebar (Now Playing panel) me neeche scroll karke song ke lyrics dekh sakte ho. Phone par Footer/Top button se Right drawer khol lo!",
        chips: ["Kaunsa gana chal raha hai", "Now Playing"],
      };
    case "download":
      return {
        text: "Song page ya Track menu (⋮) me **Download** option milta hai. Default download quality (48–320 kbps) **Settings → Playback** me badal sakte ho.",
        actions: [{ label: "Playback Settings", path: "/settings" }],
      };
    case "canvas":
      return {
        text: "**Canvas Video Loops:** Jin songs ka looping video available hai wo Right Sidebar aur **FullScreenPlayer** me `Artwork / Canvas` toggle se play hote hain. Data bachane ke liye Appearance settings se band kar sakte ho.",
        actions: [{ label: "Appearance Settings", path: "/settings?tab=appearance" }],
      };
    case "visualizer":
      return {
        text: "**Beat-Reactive Visualizer:** FullScreenPlayer me top bar ke wave/activity icon se live frequency bars aur bass halo on/off hota hai.",
        chips: ["Visualizer off", "Visualizer on"],
      };
    case "slowed_reverb":
      return {
        text: "**Slowed + Reverb:** Pure browser-side! Speed (`0.65×–1.35×`) + vinyl pitch-drop (`preservesPitch: false`) aur stereo hall convolution reverb (`Mix`, `Decay`, `Warmth`). FullScreenPlayer me 1-tap toggle bhi hai!",
        actions: [{ label: "Open Slowed + Reverb", path: "/settings?tab=fx" }],
        chips: ["Slowed + Reverb on", "Deep slowed", "Nightcore"],
      };
    case "crossfade":
      return {
        text: "**Apple Music-style Crossfade:** `0–12s` S-curve equal-power overlap, mix-only warm EQ + `20kHz ↔ 550Hz` low-pass sweep (strictly overlap ke dauran), silence tail trim, gapless same-album skip, aur Sound Check auto-leveling!",
        actions: [{ label: "Open Crossfade Settings", path: "/settings?tab=crossfade" }],
        chips: ["Crossfade 6s", "Preview mix"],
      };
    default:
      return {
        text: "Spodcast ke saare controls yahan se directly chal jaate hain — EQ, Slowed + Reverb, Crossfade, Sleep Timer, Playlists, Wrapped aur Rooms!",
        chips: ["Help", "Open Wrapped"],
      };
  }
}
