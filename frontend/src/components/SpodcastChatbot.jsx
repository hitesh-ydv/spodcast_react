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

export default function SpodcastChatbot() {
  const navigate = useNavigate();
  const { data: user } = useCurrentUser();
  const firstName = (user?.name || "").trim().split(" ")[0] || "";

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState(() => [createWelcomeMessage(firstName)]);
  const [pendingAction, setPendingAction] = useState(null);
  const [lastTopic, setLastTopic] = useState(null);
  const [lastMood, setLastMood] = useState({ label: "", query: "" });
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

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

  // Call backend Gemini proxy (API key stays strictly on VPS .env); returns { ok, reply?, code?, message? }
  const askGeminiProxy = async (userText, currentMessages) => {
    const token = localStorage.getItem("token");
    if (!token || !API_URL2) return { ok: false, code: "AI_NOT_CONFIGURED" };

    const history = currentMessages
      .filter((m) => m.id !== "welcome" && (m.role === "user" || m.role === "bot") && m.text)
      .slice(-6)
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
            topSong: wrappedStats.topSong?.title || "",
            likedCount: wrappedStats.librarySummary.likedCount,
          },
        }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && data.reply) {
        return { ok: true, reply: data.reply };
      }
      return { ok: false, code: data?.code || `HTTP_${res.status}`, message: data?.message };
    } catch {
      return { ok: false, code: "NETWORK_ERROR" };
    } finally {
      clearTimeout(timer);
    }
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
          // Keep exact local clock response instant; let Gemini handle conversational small talk when available!
          const localRes = buildSmallTalkResponse(intent.topic, { firstName });
          if (intent.topic !== "clock") {
            setBusy(true);
            const ai = await askGeminiProxy(text, messages);
            setBusy(false);
            if (ai.ok) {
              if (localRes.lastTopic) setLastTopic(localRes.lastTopic);
              pushBot({
                text: ai.reply,
                chips: localRes.chips?.slice(0, 3),
                actions: localRes.actions,
              });
              return;
            }
            if (ai.code === "RATE_LIMITED" || ai.code === "UPSTREAM_RATE_LIMITED") {
              pushBot({ text: ai.message || "AI limit busy hai — music commands abhi bhi active hain!" });
              return;
            }
          }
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

        case "GENERAL_CHAT": {
          setBusy(true);
          const ai = await askGeminiProxy(text, messages);
          setBusy(false);
          if (ai.ok) {
            pushBot({ text: ai.reply });
            return;
          }
          if (ai.code === "RATE_LIMITED" || ai.code === "UPSTREAM_RATE_LIMITED") {
            pushBot({ text: ai.message || "AI limit busy hai — music commands abhi bhi full active hain!" });
            return;
          }
          pushBot({
            text: pickRandomFallback(firstName),
            chips: ["Sad songs lagao", "Joke sunao", "Help"],
          });
          return;
        }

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
      {/* Minimal Floating Launcher */}
      <AnimatePresence>
        {!open && !rightDrawerOpen && (
          <motion.button
            type="button"
            initial={{ opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.88 }}
            transition={{ duration: 0.18 }}
            onClick={() => setOpen(true)}
            aria-label="Open SpodBot"
            title="SpodBot"
            className="fixed bottom-[86px] md:bottom-[98px] right-3 sm:right-5 z-[55] w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#1f1f1f] hover:bg-[#2a2a2a] border border-white/15 text-violet-300 shadow-[0_10px_28px_rgba(0,0,0,0.6)] flex items-center justify-center hover:scale-105 active:scale-95 transition cursor-pointer"
          >
            <Sparkles size={20} />
          </motion.button>
        )}
      </AnimatePresence>

      {/* Clean Spacious Chat Panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.97 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-x-3 bottom-[84px] sm:inset-x-auto sm:right-5 sm:bottom-[98px] sm:w-[390px] h-[min(68dvh,560px)] z-[65] flex flex-col rounded-2xl bg-[#121212]/98 backdrop-blur-xl border border-white/[0.08] shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden"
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
