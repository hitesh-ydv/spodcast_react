import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Send,
  X,
  Play,
  Plus,
  Sparkles,
  RotateCcw,
  Loader2,
  Disc3,
  ArrowUpRight,
  Check,
} from "lucide-react";
import api from "@/api/api";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { useActivity } from "@/context/ActivityContext";
import { useRecent } from "@/context/RecentContext";
import { useUserPlaylists } from "@/context/UserPlaylistsContext";
import { useSettings } from "@/context/SettingsContext";
import { useCurrentUser } from "@/hooks/service";
import {
  buildSmallTalkResponse,
  buildSpodcastInfoResponse,
  getTimeGreeting,
  parseChatbotIntent,
} from "@/utils/chatbotEngine";
import { computeWrappedStats } from "@/utils/wrappedStats";
import { getArtistNames, getImageUrl, getSongId, getSongTitle } from "@/utils/media";

const API_URL2 = import.meta.env.VITE_API_URL2;

const WELCOME_SUGGESTIONS = [
  "Sad songs lagao",
  "Slowed + Reverb on",
  "Mera top song kya hai?",
  "Kya haal hai?",
];

function createWelcomeMessage(firstName = "") {
  const { greeting } = getTimeGreeting(firstName);
  return {
    id: "welcome",
    role: "bot",
    text: `${greeting} Main **SpodBot** hoon — baat karo, koi mood ya song bolo, ya Spodcast control karwao.`,
    chips: WELCOME_SUGGESTIONS,
    ts: Date.now(),
  };
}

// Chat stays strictly in React memory — nothing written to localStorage or sessionStorage

function renderBoldText(text) {
  const parts = String(text || "").split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function pickRandomFallback(firstName = "") {
  const nameTag = firstName ? ` ${firstName}` : "";
  const lines = [
    `Interesting baat hai${nameTag}! Waise main **Spodcast** buddy hoon — zyada focus songs, playlists, Slowed + Reverb, Crossfade aur Wrapped par rehta hai. Koi vibe lagau?`,
    `Haha fair point! General web mere scope ke bahar hai, par music aur **Spodcast** ke har control me full ready hoon. Mood kaisa hai abhi?`,
    `Main primarily **Spodcast** ke liye bana hoon — thodi casual chitchat chal jaati hai, par asli mazaa ek mast queue me hai!`,
  ];
  return lines[Math.floor(Math.random() * lines.length)];
}

const BOT_POS_STORAGE_KEY = "spodbot_fab_pos";
const FAB_MARGIN = 12;

function getFabSize() {
  return typeof window !== "undefined" && window.innerWidth >= 640 ? 48 : 44;
}

function getDefaultFabPos() {
  if (typeof window === "undefined") return { x: 20, y: 20 };
  const size = getFabSize();
  const right = window.innerWidth >= 640 ? 20 : 12;
  const bottom = window.innerWidth >= 768 ? 98 : 86;
  return {
    x: Math.max(FAB_MARGIN, window.innerWidth - size - right),
    y: Math.max(FAB_MARGIN, window.innerHeight - size - bottom),
  };
}

function clampFabPos(pos) {
  if (typeof window === "undefined") return pos;
  const size = getFabSize();
  return {
    x: Math.max(FAB_MARGIN, Math.min(window.innerWidth - size - FAB_MARGIN, pos.x)),
    y: Math.max(FAB_MARGIN, Math.min(window.innerHeight - size - FAB_MARGIN, pos.y)),
  };
}

function loadInitialFabPos() {
  if (typeof window === "undefined") return { x: 20, y: 20 };
  try {
    const saved = localStorage.getItem(BOT_POS_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Number.isFinite(parsed?.x) && Number.isFinite(parsed?.y)) {
        return clampFabPos(parsed);
      }
    }
  } catch {
    // ignore storage errors
  }
  return getDefaultFabPos();
}

export default function SpodcastChatbot() {
  const navigate = useNavigate();
  const { data: user } = useCurrentUser();
  const firstName = (user?.name || "").trim().split(" ")[0] || "";

  const [open, setOpen] = useState(false);
  const [fabPos, setFabPos] = useState(loadInitialFabPos);
  const [isDragging, setIsDragging] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState(() => [createWelcomeMessage(firstName)]);
  const [pendingAction, setPendingAction] = useState(null);
  const [lastTopic, setLastTopic] = useState(null);
  const [lastMood, setLastMood] = useState({ label: "", query: "" });
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const panelRef = useRef(null);
  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    pointerId: null,
  });

  const {
    currentSong,
    isPlaying,
    togglePlayPause,
    playSong,
    playNext,
    playPrevious,
    playlistSongs,
    setPlaylistSongs,
    addToQueue,
    clearQueue,
    volume,
    setVolume,
    isMuted,
    toggleMute,
    isShuffle,
    toggleShuffle,
    cycleRepeat,
    setCrossfadeSec,
    previewMixNow,
    applyEqPreset,
    applySlowedReverbPreset,
    slowedReverbEnabled,
    crossfadeSec,
    eqEnabled,
    eqPreset,
    visualizerEnabled,
    setVisualizerEnabled,
    startSleepTimer,
    cancelSleepTimer,
    rightDrawerOpen,
  } = useAudio();

  const { likedSongs, library, toggleLike, isLiked } = useLibrary();
  const { activity } = useActivity();
  const { recentPlayed } = useRecent();
  const { playlists: customPlaylists, openCreatePlaylistModal } = useUserPlaylists();
  const { recentSearches, updateSetting } = useSettings();

  const wrappedStats = useMemo(
    () =>
      computeWrappedStats({
        activity,
        recentPlayed,
        likedSongs,
        library,
        customPlaylists,
        recentSearches,
        audioPrefs: {
          slowedReverbEnabled,
          crossfadeSec,
          eqEnabled,
          eqPreset,
          visualizerEnabled,
        },
      }),
    [
      activity,
      recentPlayed,
      likedSongs,
      library,
      customPlaylists,
      recentSearches,
      slowedReverbEnabled,
      crossfadeSec,
      eqEnabled,
      eqPreset,
      visualizerEnabled,
    ]
  );

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      inputRef.current?.focus();
    });
  }, [open, messages.length, busy]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Close chat when clicking/tapping anywhere outside the chat panel
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown, { passive: true });
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [open]);

  // Keep draggable FAB safely inside viewport on resize
  useEffect(() => {
    const onResize = () => setFabPos((prev) => clampFabPos(prev));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const handleFabPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      originX: fabPos.x,
      originY: fabPos.y,
      pointerId: e.pointerId,
    };
    setIsDragging(true);
  };

  const handleFabPointerMove = (e) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (!dragRef.current.moved && Math.hypot(dx, dy) < 6) return;
    dragRef.current.moved = true;
    setFabPos(clampFabPos({ x: dragRef.current.originX + dx, y: dragRef.current.originY + dy }));
  };

  const handleFabPointerUp = (e) => {
    if (!dragRef.current.active) return;
    try {
      e.currentTarget.releasePointerCapture?.(dragRef.current.pointerId);
    } catch {
      // ignore if already released
    }
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    setIsDragging(false);

    if (wasMoved) {
      const finalPos = clampFabPos({
        x: dragRef.current.originX + (e.clientX - dragRef.current.startX),
        y: dragRef.current.originY + (e.clientY - dragRef.current.startY),
      });
      setFabPos(finalPos);
      try {
        localStorage.setItem(BOT_POS_STORAGE_KEY, JSON.stringify(finalPos));
      } catch {
        // ignore storage errors
      }
    } else {
      setOpen(true);
    }
  };

  const getDesktopPanelStyle = () => {
    if (typeof window === "undefined" || window.innerWidth < 640) return undefined;
    const panelW = 390;
    const panelH = Math.min(window.innerHeight * 0.68, 560);
    const size = getFabSize();
    const pad = 16;

    const preferLeft = fabPos.x + size / 2 > window.innerWidth / 2;
    const rawLeft = preferLeft ? fabPos.x + size - panelW : fabPos.x;
    const left = Math.max(pad, Math.min(window.innerWidth - panelW - pad, rawLeft));

    const preferUp = fabPos.y + size / 2 > window.innerHeight / 2;
    const rawTop = preferUp ? fabPos.y + size - panelH : fabPos.y;
    const top = Math.max(pad, Math.min(window.innerHeight - panelH - pad, rawTop));

    return { left, top, width: panelW, height: panelH };
  };

  const pushBot = (payload) => {
    setMessages((prev) => [
      ...prev.slice(-29),
      {
        id: `bot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: "bot",
        ts: Date.now(),
        ...payload,
      },
    ]);
  };

  const fetchSongs = async (query, limit = 6) => {
    const { data } = await api.get(
      `/api/search/songs?query=${encodeURIComponent(query)}&limit=${limit}`
    );
    return Array.isArray(data?.data?.results) ? data.data.results : [];
  };

  // Call backend ML + Gemini hybrid endpoint (zero Python on VPS; Gemini key stays strictly on server)
  const askBackendBot = async (userText, currentMessages) => {
    const token = localStorage.getItem("token");
    if (!token || !API_URL2) return { ok: false, code: "AI_NOT_CONFIGURED" };

    const history = currentMessages
      .filter((m) => m.id !== "welcome" && (m.role === "user" || m.role === "bot") && m.text)
      .slice(-14)
      .map((m) => ({ role: m.role, text: m.text }));

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    try {
      const res = await fetch(`${API_URL2}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: userText,
          history,
          context: {
            currentSong: currentSong ? `${currentSong.name} - ${getArtistNames(currentSong)}` : "",
            isPlaying,
            slowedReverbEnabled,
            crossfadeSec,
            eqEnabled,
            eqPreset,
            volume,
            queueLength: playlistSongs.length,
            timeHour: new Date().getHours(),
            topSong: wrappedStats.topSong?.title || "",
            likedCount: wrappedStats.librarySummary.likedCount,
            pendingAction,
            lastTopic,
            lastMoodLabel: lastMood.label,
            lastMoodQuery: lastMood.query,
          },
        }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && (data.reply || Array.isArray(data.actions))) {
        return {
          ok: true,
          reply: data.reply || "",
          actions: Array.isArray(data.actions) ? data.actions : [],
          intent: data.intent || "",
          confidence: Number(data.confidence || 0),
          pendingAction: "pendingAction" in data ? data.pendingAction : undefined,
          lastTopic: data.lastTopic || "",
          chips: Array.isArray(data.chips) ? data.chips : [],
          source: data.source || "gemini",
        };
      }
      return { ok: false, code: data?.code || `HTTP_${res.status}`, message: data?.message };
    } catch {
      return { ok: false, code: "NETWORK_ERROR" };
    } finally {
      clearTimeout(timer);
    }
  };

  // Executes every structured action returned by the backend ML multi-action extractor
  const executeActionList = async (actionList = []) => {
    const badges = [];
    const linkActions = [];
    let songs = [];
    let queueLabel = "";
    let extraText = "";
    let chips = null;
    const seenLinks = new Set();
    const pushLink = (label, path) => {
      if (!label || !path || seenLinks.has(path)) return;
      seenLinks.add(path);
      linkActions.push({ label, path });
    };

    let runningVol = volume;
    let runningMuted = isMuted;
    const singleNav = actionList.length === 1;

    for (const act of actionList) {
      if (!act || !act.type) continue;

      switch (act.type) {
        case "SLOWED_REVERB":
          applySlowedReverbPreset(act.preset || (act.enabled ? "classic" : "normal"));
          badges.push(act.label || (act.enabled ? "Slowed + Reverb" : "FX Off"));
          if (actionList.length <= 2) pushLink("Tune FX", "/settings?tab=fx");
          break;

        case "SLEEP_TIMER":
          if (act.mode === "cancel") {
            cancelSleepTimer();
            badges.push("Timer Off");
          } else if (act.mode === "track") {
            startSleepTimer("track");
            badges.push("End of Track Timer");
          } else if (act.mode === "time" && Number.isFinite(Number(act.minutes))) {
            const mins = Math.max(1, Math.min(180, Number(act.minutes)));
            startSleepTimer(mins);
            badges.push(`${mins}m Timer`);
          }
          break;

        case "MUTE":
          if (Boolean(act.muted) !== runningMuted) {
            toggleMute();
            runningMuted = Boolean(act.muted);
          }
          badges.push(act.muted ? "Muted" : "Unmuted");
          break;

        case "VOLUME": {
          const val = Math.max(0, Math.min(100, Number(act.value)));
          if (Number.isFinite(val)) {
            setVolume(val);
            runningVol = val;
            badges.push(`Vol ${val}%`);
          }
          break;
        }

        case "VOLUME_DELTA": {
          const delta = Number(act.delta || 0);
          const nextVol = delta === 100 ? 100 : Math.max(0, Math.min(100, runningVol + delta));
          setVolume(nextVol);
          runningVol = nextVol;
          badges.push(`Vol ${nextVol}%`);
          break;
        }

        case "EQ_PRESET":
          if (act.preset) {
            applyEqPreset(act.preset);
            badges.push(act.label || (act.preset === "flat" ? "EQ Flat" : `EQ ${act.preset.toUpperCase()}`));
            if (actionList.length <= 2) pushLink("Open EQ", "/settings?tab=eq");
          }
          break;

        case "CROSSFADE": {
          const sec = Math.max(0, Math.min(12, Number(act.seconds || 0)));
          setCrossfadeSec(sec);
          badges.push(sec === 0 ? "Crossfade Off" : `Crossfade ${sec}s`);
          if (actionList.length <= 2) pushLink("Mix Settings", "/settings?tab=crossfade");
          break;
        }

        case "MOOD_QUEUE":
          if (act.query) {
            const fetched = await fetchSongs(act.query, 6);
            if (fetched.length > 0) {
              setLastMood({ label: act.moodLabel || act.label, query: act.query });
              setLastTopic("mood");
              playTrackFromBot(fetched[0], fetched);
              songs = fetched.slice(0, 4);
              queueLabel = `Play all · ${fetched.length} songs`;
              badges.push(act.label || `${act.moodLabel || "Mood"} Queue`);
              chips = ["Aur songs", "Slowed + Reverb on"];
            }
          }
          break;

        case "SEARCH_PLAY":
          if (act.query) {
            const fetched = await fetchSongs(act.query, 6);
            if (fetched.length > 0) {
              if (act.autoPlayFirst !== false) {
                playTrackFromBot(fetched[0], fetched);
              }
              songs = fetched.slice(0, 4);
              queueLabel = "Play all";
              badges.push(act.label || `Play ${getSongTitle(fetched[0])}`);
            } else {
              extraText = `"**${act.query}**" ke liye songs nahi mile.`;
            }
          }
          break;

        case "PAUSE":
          if (currentSong && isPlaying) togglePlayPause();
          badges.push("Paused");
          break;

        case "RESUME":
          if (currentSong && !isPlaying) togglePlayPause();
          badges.push(currentSong ? "Resumed" : "Nothing to resume");
          break;

        case "NEXT":
          playNext();
          badges.push("Next Track");
          break;

        case "PREV":
          playPrevious();
          badges.push("Previous Track");
          break;

        case "LIKE_CURRENT":
          if (currentSong) {
            if (!isLiked(currentSong.id)) toggleLike(currentSong);
            badges.push(isLiked(currentSong.id) ? "Already Liked" : `Liked ${getSongTitle(currentSong)}`);
          } else {
            extraText = "Abhi koi song play nahi ho raha.";
          }
          break;

        case "NOW_PLAYING":
          if (currentSong) {
            extraText = `**${currentSong.name}** · ${getArtistNames(currentSong)}${isPlaying ? "" : " (Paused)"}`;
            badges.push("Now Playing");
          } else {
            extraText = "Abhi kuch play nahi ho raha.";
          }
          break;

        case "PLAY_LIKED":
          if (likedSongs.length > 0) {
            const normalized = likedSongs.map((s) => ({
              ...s,
              id: String(s.song_id || s.id),
              name: s.name || s.title || "",
            }));
            setPlaylistSongs(normalized);
            playSong(normalized[0].id, normalized, true);
            badges.push(`${normalized.length} Liked Songs`);
          } else {
            extraText = "Liked Songs abhi empty hai.";
          }
          break;

        case "WRAPPED":
          if (wrappedStats.hasEnoughData) {
            extraText = `**${wrappedStats.year} Snapshot** — #1: **${wrappedStats.topSong?.title || "—"}** · ${wrappedStats.totalTrackedPlays} plays · ~${wrappedStats.estimatedMinutes} est. mins`;
            pushLink("Open Wrapped", "/wrapped");
            badges.push("Wrapped");
          } else {
            extraText = "Wrapped abhi warm-up ho raha hai — pehle kuch songs play ya like karo.";
            pushLink("Explore Home", "/");
          }
          break;

        case "CREATE_PLAYLIST":
          openCreatePlaylistModal();
          pushLink("View Library", "/library");
          badges.push("Create Playlist");
          break;

        case "CLEAR_QUEUE":
          clearQueue();
          badges.push("Queue Cleared");
          break;

        case "SHOW_QUEUE":
          if (playlistSongs.length > 0) {
            const currIdx = currentSong
              ? playlistSongs.findIndex((s) => getSongId(s) === getSongId(currentSong))
              : -1;
            const upcoming =
              currIdx >= 0
                ? playlistSongs.slice(currIdx + 1, currIdx + 5)
                : playlistSongs.slice(0, 4);
            if (upcoming.length > 0) {
              extraText = `**Up Next** (${playlistSongs.length} total)\n${upcoming.map((s, i) => `${i + 1}. **${getSongTitle(s)}**`).join("\n")}`;
            } else {
              extraText = `Last track chal raha hai (${playlistSongs.length} in queue).`;
            }
            badges.push("Queue");
          } else {
            extraText = "Queue abhi khaali hai.";
          }
          break;

        case "OPEN_SETTINGS": {
          const tab = act.tab || "playback";
          const path = tab === "playback" ? "/settings" : `/settings?tab=${tab}`;
          if (singleNav) {
            setOpen(false);
            navigate(path);
          } else {
            pushLink(`Settings (${tab})`, path);
          }
          badges.push("Settings");
          break;
        }

        case "NAVIGATE":
          if (act.path) {
            if (singleNav) {
              setOpen(false);
              navigate(act.path);
            } else {
              pushLink(act.label || "Open", act.path);
            }
            badges.push(act.label || "Opened");
          }
          break;

        default:
          break;
      }
    }

    return {
      badges: [...new Set(badges)],
      songs,
      queueLabel,
      linkActions,
      extraText,
      chips,
    };
  };

  const playTrackFromBot = async (song, list = []) => {
    const id = getSongId(song);
    if (!id) return;
    if (list.length > 0) {
      setPlaylistSongs(list);
      playSong(id, list, true);
      return;
    }
    try {
      const { data } = await api.get(`/api/songs/${id}/suggestions?limit=12`);
      const suggestions = Array.isArray(data?.data) ? data.data : [];
      const queue = [song, ...suggestions.filter((s) => getSongId(s) !== id)];
      setPlaylistSongs(queue);
      playSong(id, queue, true);
    } catch {
      playSong(id, [song], true);
    }
  };

  const runMoodQueue = async (label, query) => {
    setBusy(true);
    const songs = await fetchSongs(query, 6);
    setBusy(false);

    if (!songs.length) {
      pushBot({
        text: `"**${query}**" ke liye songs nahi mile. Thoda alag naam ya mood try karo.`,
      });
      return;
    }

    setLastMood({ label, query });
    setLastTopic("mood");
    playTrackFromBot(songs[0], songs);
    pushBot({
      text: `**${label}** vibe play kar di hai.`,
      songs: songs.slice(0, 4),
      queueLabel: `Play all · ${songs.length} songs`,
      chips: ["Aur songs", "Slowed + Reverb on"],
    });
  };

  const executePendingAction = async (pending) => {
    if (!pending) return;
    setPendingAction(null);

    if (pending.type === "ACTIONS" && Array.isArray(pending.actions) && pending.actions.length > 0) {
      setBusy(true);
      const execRes = await executeActionList(pending.actions);
      setBusy(false);
      pushBot({
        text: execRes.extraText || `Done${firstName ? ` ${firstName}` : ""}! **${pending.label || execRes.badges.join(" · ")}** active hai.`,
        badges: execRes.badges,
        songs: execRes.songs,
        queueLabel: execRes.queueLabel,
        actions: execRes.linkActions,
        chips: execRes.chips || ["Aur songs", "Slowed + Reverb off"],
        source: "ml",
      });
      return;
    }

    if (pending.type === "MOOD_QUEUE") {
      await runMoodQueue(pending.label, pending.query);
      return;
    }
    if (pending.type === "NIGHT_COMBO") {
      startSleepTimer(30);
      applySlowedReverbPreset("classic");
      await runMoodQueue("Late Night Chill", "lofi chill hindi");
      pushBot({ text: "**30m sleep timer** aur **Slowed + Reverb** bhi on hain." });
      return;
    }
    if (pending.type === "GYM_COMBO") {
      applyEqPreset("bass");
      await runMoodQueue("Workout Pump", "gym workout energetic songs");
      pushBot({ text: "**Bass Boost EQ** bhi active hai." });
    }
  };

  const handleSend = async (rawText) => {
    const text = String(rawText ?? input).trim();
    if (!text || busy) return;

    setInput("");
    const userMsg = {
      id: `usr-${Date.now()}`,
      role: "user",
      text,
      ts: Date.now(),
    };
    const nextHistory = [...messages.slice(-29), userMsg];
    setMessages(nextHistory);

    const intent = parseChatbotIntent(text, {
      pendingAction,
      lastTopic,
      lastMoodLabel: lastMood.label,
      lastMoodQuery: lastMood.query,
      firstName,
    });

    try {
      if (intent.type !== "CONFIRM_PENDING" && intent.type !== "DECLINE_PENDING") {
        setPendingAction(null);
      }

      // Route multi-clause sentences, typos/slang, and longer natural language through the
      // custom Python-trained ML classifier + Gemini hybrid endpoint first!
      const words = text.split(/\s+/).filter(Boolean);
      const hasMultiClause =
        /\b(aur|and|phir|fir|then|krke|karke|also|bhi)\b|[,;+]/i.test(text);
      const hasTypoOrSlang =
        /\b(slwd|rvrb|rebrb|bnd|krna|kr\s+do|kro|awaz|romntic)\b/i.test(text);
      const hasContextFollowUp =
        /\b(aur\s+(?:kam|km|low|dheere|down|badhao|badha|zyada|high|loud|tez|up)|isko\s+(?:like|save|heart|band|off|hatao)|wahi\s+(?:band|off|hatao))\b/i.test(text) ||
        /^(?:band|bnd|off|hatao|hatado)\s*(?:karo|kar do|kr do|kro|de)?$/i.test(text);
      const isInstantLocal =
        intent.type === "EMPTY" ||
        intent.type === "CONFIRM_PENDING" ||
        intent.type === "DECLINE_PENDING" ||
        intent.type === "HELP" ||
        intent.type === "SPODCAST_INFO" ||
        intent.type === "LIBRARY_STATS" ||
        intent.type === "GREETING" ||
        intent.type === "THANKS" ||
        (intent.type === "SMALL_TALK" && intent.topic === "clock");
      const shouldTryMlBackend =
        !isInstantLocal &&
        (hasMultiClause ||
          hasTypoOrSlang ||
          hasContextFollowUp ||
          intent.type === "GENERAL_CHAT" ||
          intent.type === "SMALL_TALK" ||
          words.length >= 5);

      if (shouldTryMlBackend) {
        setBusy(true);
        const backend = await askBackendBot(text, messages);
        if (backend.ok) {
          const execRes =
            backend.actions.length > 0
              ? await executeActionList(backend.actions)
              : { badges: [], songs: [], queueLabel: "", linkActions: [], extraText: "", chips: null };
          setBusy(false);

          const finalText = [backend.reply, execRes.extraText]
            .filter(Boolean)
            .join("\n\n");
          const localSmallTalk =
            intent.type === "SMALL_TALK"
              ? buildSmallTalkResponse(intent.topic, { firstName })
              : null;

          if (backend.pendingAction !== undefined) {
            setPendingAction(backend.pendingAction || null);
          } else if (localSmallTalk?.pendingAction) {
            setPendingAction(localSmallTalk.pendingAction);
          }

          if (backend.lastTopic) {
            setLastTopic(backend.lastTopic);
          } else if (localSmallTalk?.lastTopic) {
            setLastTopic(localSmallTalk.lastTopic);
          }

          const mergedChips =
            execRes.chips ||
            (backend.chips?.length ? backend.chips : null) ||
            localSmallTalk?.chips?.slice(0, 3);

          pushBot({
            text: finalText || "Done!",
            badges: execRes.badges,
            songs: execRes.songs,
            queueLabel: execRes.queueLabel,
            actions: execRes.linkActions.length > 0 ? execRes.linkActions : localSmallTalk?.actions,
            chips: mergedChips,
            source: backend.source,
          });
          return;
        }
        setBusy(false);
        if (backend.code === "RATE_LIMITED" || backend.code === "UPSTREAM_RATE_LIMITED") {
          pushBot({
            text: backend.message || "AI limit busy hai — music commands abhi bhi full active hain!",
          });
          return;
        }
        // Otherwise seamlessly fall back to local chatbotEngine below
      }

      switch (intent.type) {
        case "CONFIRM_PENDING":
          await executePendingAction(intent.pending);
          return;

        case "DECLINE_PENDING":
          setPendingAction(null);
          pushBot({
            text: "Koi baat nahi. Jab mann kare tab bata dena.",
            chips: ["Help", "Open Wrapped"],
          });
          return;

        case "GREETING": {
          const { greeting, vibe, query } = getTimeGreeting(firstName);
          setPendingAction({ type: "MOOD_QUEUE", label: vibe, query });
          pushBot({
            text: `${greeting} Aaj **${vibe}** vibe lagau ya bas chill baat karein?`,
            chips: ["Kya haal hai?", "Sad songs lagao", "Slowed + Reverb on"],
          });
          return;
        }

        case "SMALL_TALK": {
          const localRes = buildSmallTalkResponse(intent.topic, { firstName });
          if (localRes.pendingAction) setPendingAction(localRes.pendingAction);
          if (localRes.lastTopic) setLastTopic(localRes.lastTopic);
          pushBot({
            text: localRes.text,
            chips: localRes.chips?.slice(0, 3),
            actions: localRes.actions,
          });
          return;
        }

        case "SPODCAST_INFO": {
          const info = buildSpodcastInfoResponse(intent.topic);
          pushBot({
            text: info.text,
            chips: info.chips?.slice(0, 3),
            actions: info.actions,
          });
          return;
        }

        case "THANKS":
          pushBot({
            text: `Anytime${firstName ? ` ${firstName}` : ""}. Enjoy the vibe!`,
          });
          return;

        case "HELP":
          pushBot({
            text:
              "**Play & Mood**\n\"Kesariya lagao\", \"sad songs\", \"90s retro\"\n\n**Audio & Controls**\n\"Slowed + Reverb on\", \"Bass boost\", \"Crossfade 6s\", \"30m sleep timer\", \"volume 60\", \"next\"\n\n**Spodcast & Chat**\n\"Playlist banao\", \"queue me kya hai?\", \"mera top song kya hai?\", \"mood off hai\", \"joke sunao\"",
            chips: ["Playlist banao", "Sad songs lagao", "Slowed + Reverb on"],
          });
          return;

        case "WRAPPED":
          if (!wrappedStats.hasEnoughData) {
            pushBot({
              text: "Wrapped abhi warm-up ho raha hai — pehle kuch songs play ya like karo.",
              actions: [{ label: "Explore Home", path: "/" }],
            });
            return;
          }
          pushBot({
            text: `**${wrappedStats.year} Snapshot**\n#1 Song: **${wrappedStats.topSong?.title || "—"}**${wrappedStats.topSong?.hasExactCount ? ` (${wrappedStats.topSong.playCount}×)` : ""}\n${wrappedStats.totalTrackedPlays} plays · ~${wrappedStats.estimatedMinutes} est. mins · ${wrappedStats.vibe.title}`,
            actions: [{ label: "Open Wrapped", path: "/wrapped" }],
          });
          return;

        case "LIBRARY_STATS":
          pushBot({
            text: `**Your Library**\n${wrappedStats.librarySummary.likedCount} liked · ${wrappedStats.librarySummary.customPlaylistCount} playlists · ${wrappedStats.librarySummary.savedAlbums} albums · ${wrappedStats.librarySummary.followedArtists} artists`,
            actions: [{ label: "Open Library", path: "/library" }],
          });
          return;

        case "SHOW_QUEUE": {
          if (!playlistSongs.length) {
            pushBot({
              text: "Queue abhi khaali hai. Koi song ya mood bolo!",
              chips: ["Romantic lagao", "Play liked songs"],
            });
            return;
          }
          const currIdx = currentSong
            ? playlistSongs.findIndex((s) => getSongId(s) === getSongId(currentSong))
            : -1;
          const upcoming =
            currIdx >= 0
              ? playlistSongs.slice(currIdx + 1, currIdx + 5)
              : playlistSongs.slice(0, 4);
          if (!upcoming.length) {
            pushBot({
              text: `Last track chal raha hai (${playlistSongs.length} in queue).`,
              chips: ["Sad songs lagao", "Clear queue"],
            });
            return;
          }
          const lines = upcoming.map((s, i) => `${i + 1}. **${getSongTitle(s)}**`).join("\n");
          pushBot({
            text: `**Up Next** (${playlistSongs.length} total)\n${lines}`,
            chips: ["Next song", "Clear queue"],
          });
          return;
        }

        case "CLEAR_QUEUE":
          clearQueue();
          pushBot({ text: "Queue clear ho gaya." });
          return;

        case "CREATE_PLAYLIST":
          openCreatePlaylistModal();
          pushBot({
            text: "Create Playlist modal open kar diya.",
            actions: [{ label: "View Library", path: "/library" }],
          });
          return;

        case "TOGGLE_CANVAS":
          updateSetting("showCanvas", intent.value);
          pushBot({
            text: intent.value ? "Canvas videos **On**." : "Canvas videos **Off**.",
          });
          return;

        case "TOGGLE_VISUALIZER":
          setVisualizerEnabled(intent.value);
          pushBot({
            text: intent.value ? "Visualizer **On**." : "Visualizer **Off**.",
          });
          return;

        case "SLOWED_REVERB":
          applySlowedReverbPreset(intent.preset);
          pushBot({
            text: intent.enabled
              ? `**${intent.preset === "classic" ? "Slowed + Reverb" : intent.preset === "deep" ? "Deep Slowed" : intent.preset === "hall" ? "Hall Reverb" : "Nightcore"}** active hai.`
              : "Playback wapas **Normal (1.0×)** par hai.",
            actions: [{ label: "Tune FX", path: "/settings?tab=fx" }],
          });
          return;

        case "SLEEP_TIMER":
          if (intent.mode === "cancel") {
            cancelSleepTimer();
            pushBot({ text: "Sleep timer canceled." });
          } else if (intent.mode === "track") {
            startSleepTimer("track");
            pushBot({ text: "Track end hote hi smooth fade-out ke saath pause hoga." });
          } else if (intent.mode === "time") {
            startSleepTimer(intent.minutes);
            pushBot({ text: `Sleep timer **${intent.minutes} min** set hai.` });
          } else {
            pushBot({
              text: "Kitne min ka timer lagau?",
              chips: ["15m sleep timer", "30m sleep timer", "End of track timer"],
            });
          }
          return;

        case "CROSSFADE":
          setCrossfadeSec(intent.seconds);
          pushBot({
            text:
              intent.seconds === 0
                ? "Crossfade **Off**."
                : `Crossfade **${intent.seconds}s** set hai.`,
            actions: [{ label: "Mix Settings", path: "/settings?tab=crossfade" }],
          });
          return;

        case "PREVIEW_MIX":
          pushBot({ text: "Next song ke saath mix preview kar raha hoon..." });
          previewMixNow?.();
          return;

        case "EQ_PRESET":
          applyEqPreset(intent.preset);
          pushBot({
            text:
              intent.preset === "flat"
                ? "Equalizer **Flat / Off**."
                : `EQ preset **${intent.preset.toUpperCase()}** active hai.`,
            actions: [{ label: "Open EQ", path: "/settings?tab=eq" }],
          });
          return;

        case "MUTE":
          if (intent.muted !== isMuted) toggleMute();
          pushBot({ text: intent.muted ? "Muted." : "Unmuted." });
          return;

        case "VOLUME":
          setVolume(intent.value);
          pushBot({ text: `Volume **${intent.value}%**.` });
          return;

        case "VOLUME_DELTA": {
          const nextVol = intent.delta === 100 ? 100 : Math.max(0, Math.min(100, volume + intent.delta));
          setVolume(nextVol);
          pushBot({ text: `Volume **${nextVol}%**.` });
          return;
        }

        case "SHUFFLE": {
          const target = intent.value === null ? !isShuffle : intent.value;
          if (target !== isShuffle) toggleShuffle();
          pushBot({ text: target ? "Shuffle **On**." : "Shuffle **Off**." });
          return;
        }

        case "REPEAT":
          if (intent.mode === "cycle") {
            cycleRepeat();
            pushBot({ text: "Repeat mode switched." });
          } else {
            updateSetting("repeatMode", intent.mode);
            pushBot({ text: `Repeat **${intent.mode.toUpperCase()}**.` });
          }
          return;

        case "LIKE_CURRENT":
          if (!currentSong) {
            pushBot({ text: "Abhi koi song play nahi ho raha." });
            return;
          }
          if (isLiked(currentSong.id)) {
            pushBot({ text: `**${currentSong.name}** already Liked Songs me hai.` });
          } else {
            toggleLike(currentSong);
            pushBot({ text: `**${currentSong.name}** liked!` });
          }
          return;

        case "NOW_PLAYING":
          if (!currentSong) {
            pushBot({ text: "Abhi kuch play nahi ho raha." });
          } else {
            pushBot({
              text: `**${currentSong.name}** · ${getArtistNames(currentSong)}${isPlaying ? "" : " (Paused)"}`,
            });
          }
          return;

        case "PAUSE":
          if (currentSong && isPlaying) togglePlayPause();
          pushBot({ text: "Paused." });
          return;

        case "RESUME":
          if (currentSong && !isPlaying) togglePlayPause();
          pushBot({ text: currentSong ? `Playing **${currentSong.name}**.` : "Koi song bolo play karne ke liye!" });
          return;

        case "NEXT":
          playNext();
          pushBot({ text: "Skipped to next." });
          return;

        case "PREV":
          playPrevious();
          pushBot({ text: "Back to previous." });
          return;

        case "NAVIGATE":
          setOpen(false);
          navigate(intent.path);
          pushBot({ text: `${intent.label} open kar diya.` });
          return;

        case "OPEN_SETTINGS":
          setOpen(false);
          navigate(intent.tab === "playback" ? "/settings" : `/settings?tab=${intent.tab}`);
          pushBot({ text: `Settings (**${intent.tab}**) open kar diya.` });
          return;

        case "PLAY_LIKED": {
          if (!likedSongs.length) {
            pushBot({ text: "Liked Songs abhi empty hai." });
            return;
          }
          const normalized = likedSongs.map((s) => ({
            ...s,
            id: String(s.song_id || s.id),
            name: s.name || s.title || "",
          }));
          setPlaylistSongs(normalized);
          playSong(normalized[0].id, normalized, true);
          pushBot({ text: `**${normalized.length} Liked Songs** play ho rahe hain.` });
          return;
        }

        case "MOOD_QUEUE":
          await runMoodQueue(intent.label, intent.query);
          return;

        case "SEARCH_PLAY": {
          setBusy(true);
          const songs = await fetchSongs(intent.query, 6);
          setBusy(false);

          if (!songs.length) {
            pushBot({
              text: `"**${intent.query}**" nahi mila. Thoda alag naam try karo.`,
              chips: ["Sad songs lagao", "Help"],
            });
            return;
          }

          if (intent.autoPlayFirst) {
            playTrackFromBot(songs[0], songs);
          }

          pushBot({
            text: intent.autoPlayFirst
              ? `Playing **${getSongTitle(songs[0])}**`
              : `Matches for "**${intent.query}**"`,
            songs: songs.slice(0, 4),
            queueLabel: "Play all",
          });
          return;
        }

        case "GENERAL_CHAT":
          pushBot({
            text: pickRandomFallback(firstName),
            chips: ["Sad songs lagao", "Joke sunao", "Help"],
          });
          return;

        default:
          pushBot({
            text: "Koi song naam, mood, ya `help` type karo.",
            chips: ["Help", "Romantic lagao"],
          });
      }
    } catch {
      setBusy(false);
      pushBot({ text: "Network slow lag raha hai — ek second baad try karo." });
    }
  };

  const clearChat = () => {
    setPendingAction(null);
    setLastTopic(null);
    setMessages([createWelcomeMessage(firstName)]);
  };

  // Only show quick chips on the LATEST bot message so chat stays clean & breathable!
  const lastBotMsgId = [...messages].reverse().find((m) => m.role === "bot")?.id;

  return (
    <>
      {/* Draggable Minimal Floating Launcher */}
      <AnimatePresence>
        {!open && !rightDrawerOpen && (
          <motion.button
            type="button"
            initial={{ opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: isDragging ? 1.08 : 1 }}
            exit={{ opacity: 0, scale: 0.88 }}
            transition={{ duration: 0.16 }}
            onPointerDown={handleFabPointerDown}
            onPointerMove={handleFabPointerMove}
            onPointerUp={handleFabPointerUp}
            onPointerCancel={handleFabPointerUp}
            style={{ left: fabPos.x, top: fabPos.y }}
            aria-label="Open SpodBot (drag to move)"
            title="SpodBot (drag to move)"
            className={`fixed z-[55] w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#1f1f1f] hover:bg-[#2a2a2a] border border-white/15 text-violet-300 shadow-[0_10px_28px_rgba(0,0,0,0.6)] flex items-center justify-center touch-none select-none ${
              isDragging
                ? "cursor-grabbing ring-2 ring-violet-400/50 shadow-[0_14px_36px_rgba(139,92,246,0.35)]"
                : "cursor-grab hover:scale-105 active:scale-95 transition-[background-color,transform,box-shadow]"
            }`}
          >
            <Sparkles size={20} />
          </motion.button>
        )}
      </AnimatePresence>

      {/* Clean Spacious Chat Panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            ref={panelRef}
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.97 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            style={getDesktopPanelStyle()}
            className="fixed inset-x-3 bottom-[84px] sm:inset-x-auto sm:bottom-auto z-[65] h-[min(68dvh,560px)] sm:h-auto flex flex-col rounded-2xl bg-[#121212]/98 backdrop-blur-xl border border-white/[0.08] shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden"
          >
            {/* Airy Minimal Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.06] shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-violet-500/15 text-violet-300 flex items-center justify-center">
                  <Sparkles size={14} />
                </span>
                <span className="text-[15px] font-semibold tracking-tight text-white">
                  SpodBot
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={clearChat}
                  aria-label="New chat"
                  title="New chat"
                  className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.07] transition cursor-pointer"
                >
                  <RotateCcw size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close SpodBot"
                  className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.07] transition cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Breathable Message Stream */}
            <div className="flex-1 overflow-y-auto studio-scroll px-5 py-5 space-y-5">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                const showChips =
                  !isUser &&
                  msg.id === lastBotMsgId &&
                  Array.isArray(msg.chips) &&
                  msg.chips.length > 0;

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                  >
                    {isUser ? (
                      <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-white/[0.11] text-white px-4 py-2.5 text-[13.5px] leading-relaxed">
                        {msg.text}
                      </div>
                    ) : (
                      <div className="w-full space-y-3">
                        <p className="text-[13.5px] text-zinc-200 leading-[1.6] whitespace-pre-line">
                          {renderBoldText(msg.text)}
                        </p>

                        {/* Confirmation badges for ML multi-action automation + subtle source tag */}
                        {((Array.isArray(msg.badges) && msg.badges.length > 0) || msg.source) && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {Array.isArray(msg.badges) &&
                              msg.badges.map((badge) => (
                                <span
                                  key={badge}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/20 text-[11px] font-medium text-emerald-300"
                                >
                                  <Check size={11} strokeWidth={2.5} />
                                  <span>{badge}</span>
                                </span>
                              ))}
                            {msg.source && (
                              <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 px-1">
                                {msg.source === "ml+gemini"
                                  ? "ML + AI"
                                  : msg.source === "ml"
                                  ? "ML"
                                  : "AI"}
                              </span>
                            )}
                          </div>
                        )}

                        {/* Clean Borderless Song List */}
                        {Array.isArray(msg.songs) && msg.songs.length > 0 && (
                          <div className="space-y-1 pt-0.5">
                            {msg.songs.map((song) => {
                              const sid = getSongId(song);
                              const title = getSongTitle(song);
                              const artist = getArtistNames(song);
                              const img = getImageUrl(song.image, 1);
                              return (
                                <div
                                  key={sid}
                                  className="group flex items-center gap-3 p-1.5 -mx-1.5 rounded-xl hover:bg-white/[0.06] transition"
                                >
                                  {img ? (
                                    <img
                                      src={img}
                                      alt={title}
                                      className="w-10 h-10 rounded-lg object-cover shrink-0"
                                    />
                                  ) : (
                                    <div className="w-10 h-10 rounded-lg bg-white/[0.06] flex items-center justify-center shrink-0">
                                      <Disc3 size={16} className="text-zinc-400" />
                                    </div>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[13px] font-medium text-white truncate">
                                      {title}
                                    </p>
                                    <p className="text-[11.5px] text-zinc-400 truncate">
                                      {artist}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    aria-label={`Add ${title} to queue`}
                                    onClick={() => addToQueue(song)}
                                    className="p-1.5 rounded-full text-zinc-400 hover:text-white transition cursor-pointer shrink-0 opacity-70 group-hover:opacity-100"
                                  >
                                    <Plus size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Play ${title}`}
                                    onClick={() => playTrackFromBot(song, msg.songs)}
                                    className="w-8 h-8 rounded-full bg-white text-black hover:scale-105 transition flex items-center justify-center cursor-pointer shrink-0"
                                  >
                                    <Play size={12} fill="currentColor" className="translate-x-[0.5px]" />
                                  </button>
                                </div>
                              );
                            })}
                            {msg.queueLabel && (
                              <button
                                type="button"
                                onClick={() => playTrackFromBot(msg.songs[0], msg.songs)}
                                className="mt-1 text-xs font-semibold text-violet-300 hover:text-violet-200 cursor-pointer transition"
                              >
                                {msg.queueLabel} →
                              </button>
                            )}
                          </div>
                        )}

                        {/* Subtle inline link actions */}
                        {Array.isArray(msg.actions) && msg.actions.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {msg.actions.map((act) => (
                              <button
                                key={act.label}
                                type="button"
                                onClick={() => {
                                  if (act.path) {
                                    setOpen(false);
                                    navigate(act.path);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-violet-500/15 hover:bg-violet-500/25 text-xs font-medium text-violet-200 cursor-pointer transition"
                              >
                                <span>{act.label}</span>
                                <ArrowUpRight size={13} />
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Chips ONLY on the latest bot message — zero visual clutter! */}
                        {showChips && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {msg.chips.map((chip) => (
                              <button
                                key={chip}
                                type="button"
                                onClick={() => handleSend(chip)}
                                className="px-3 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.11] text-[12px] text-zinc-300 hover:text-white cursor-pointer transition"
                              >
                                {chip}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {busy && (
                <div className="flex items-center gap-2 text-xs text-zinc-400">
                  <Loader2 size={14} className="animate-spin text-violet-400" />
                  <span>Thinking...</span>
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            {/* Clean Single-Bar Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="px-4 py-3.5 border-t border-white/[0.06] shrink-0"
            >
              <div className="flex items-center gap-2 rounded-full bg-[#1e1e1e] focus-within:bg-[#242424] focus-within:ring-1 focus-within:ring-white/20 pl-4 pr-1.5 py-1.5 transition">
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask anything or play a song..."
                  className="flex-1 min-w-0 bg-transparent text-[13.5px] text-white placeholder:text-zinc-500 outline-none"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || busy}
                  aria-label="Send message"
                  className="w-8 h-8 rounded-full bg-white disabled:bg-white/15 text-black disabled:text-zinc-500 flex items-center justify-center shrink-0 cursor-pointer disabled:cursor-not-allowed transition"
                >
                  <Send size={14} className="-translate-x-[0.5px]" />
                </button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
