import { getImageUrl } from "./media";

export function parseArtistNames(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((a) => (typeof a === "string" ? a : a?.name || ""))
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (typeof raw === "object") {
    const arr = raw.primary || raw.all || [];
    return parseArtistNames(arr);
  }
  const str = String(raw).trim();
  if (!str) return [];
  if (str.startsWith("[") || str.startsWith("{")) {
    try {
      return parseArtistNames(JSON.parse(str));
    } catch {
      // Fall through to comma split
    }
  }
  return str
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeImage(raw) {
  if (!raw) return "";
  if (typeof raw === "string") return raw;
  return getImageUrl(raw, 2) || "";
}

function getTimeVibe(peakHour) {
  if (peakHour === null || peakHour === undefined) {
    return {
      title: "Sonic Explorer",
      badge: "Fresh Listener",
      subtitle: "Keep playing songs to unlock your peak listening clock.",
    };
  }
  if (peakHour >= 23 || peakHour < 4) {
    return {
      title: "Midnight Dreamer",
      badge: "Late Night",
      subtitle: "You vibe hardest when the world goes quiet.",
    };
  }
  if (peakHour >= 4 && peakHour < 10) {
    return {
      title: "Morning Starter",
      badge: "Early Bird",
      subtitle: "First coffee, first track — music kickstarts your day.",
    };
  }
  if (peakHour >= 10 && peakHour < 16) {
    return {
      title: "Daytime Cruiser",
      badge: "Midday Flow",
      subtitle: "Your soundtrack carries you straight through the afternoon.",
    };
  }
  if (peakHour >= 16 && peakHour < 20) {
    return {
      title: "Golden Hour Listener",
      badge: "Sunset Vibes",
      subtitle: "Late afternoon and evening replays define your mood.",
    };
  }
  return {
    title: "Night Owl",
    badge: "Evening Sessions",
    subtitle: "Prime hours begin once the sun sets.",
  };
}

export function formatHourLabel(hour) {
  if (hour === null || hour === undefined) return "—";
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return "12 AM";
  if (h < 12) return `${h} AM`;
  if (h === 12) return "12 PM";
  return `${h - 12} PM`;
}

export function getAudioPersonality({
  slowedReverbEnabled,
  crossfadeSec,
  eqEnabled,
  eqPreset,
  visualizerEnabled,
}) {
  if (slowedReverbEnabled) {
    return {
      label: "Atmosphere Chaser",
      detail: "Slowed + Reverb turned on for dreamy late-night depth.",
    };
  }
  if (crossfadeSec >= 6) {
    return {
      label: "Seamless DJ",
      detail: `${crossfadeSec}s Apple-style crossfade keeps every queue flowing.`,
    };
  }
  if (eqEnabled && eqPreset && eqPreset !== "flat") {
    const nice = eqPreset.charAt(0).toUpperCase() + eqPreset.slice(1);
    return {
      label: "Tone Sculptor",
      detail: `Running ${nice} EQ preset for your custom sound signature.`,
    };
  }
  if (visualizerEnabled) {
    return {
      label: "Pure Hi-Fi",
      detail: "Balanced studio output with live beat-reactive visuals.",
    };
  }
  return {
    label: "Studio Purist",
    detail: "Clean uncolored playback, straight from the source.",
  };
}

export function computeWrappedStats({
  activity = [],
  recentPlayed = [],
  likedSongs = [],
  library = [],
  customPlaylists = [],
  recentSearches = [],
  audioPrefs = {},
} = {}) {
  const year = new Date().getFullYear();

  // Build artist lookup map from likedSongs and recentPlayed to enrich activity song items
  const songMetaById = new Map();
  for (const s of likedSongs) {
    const id = String(s.song_id || s.id || "");
    if (!id) continue;
    const artists = parseArtistNames(s.artists);
    songMetaById.set(id, {
      title: s.name || s.title || "",
      artists,
      image: normalizeImage(s.image),
    });
  }
  for (const r of recentPlayed) {
    const type = String(r.itemType || r.item_type || "song").toLowerCase();
    if (type !== "song") continue;
    const id = String(r.itemId || r.item_id || r.id || "");
    if (!id) continue;
    const existing = songMetaById.get(id);
    const artists = parseArtistNames(r.artists);
    songMetaById.set(id, {
      title: r.title || r.name || existing?.title || "",
      artists: artists.length ? artists : existing?.artists || [],
      image: normalizeImage(r.image) || existing?.image || "",
    });
  }

  // Gather songs from user_activity (has real play_count)
  const songMap = new Map();
  let totalTrackedPlays = 0;
  let songPlays = 0;

  for (const item of activity) {
    const type = String(item.type || item.item_type || "").toLowerCase();
    const id = String(item.id || item.item_id || "");
    const playCount = Math.max(1, Number(item.playCount || item.play_count) || 1);
    const lastPlayed = Number(item.lastPlayed || item.last_played_at) || 0;

    if (["song", "album", "artist", "playlist"].includes(type)) {
      totalTrackedPlays += playCount;
    }

    if (type === "song" && id) {
      songPlays += playCount;
      const meta = songMetaById.get(id);
      songMap.set(id, {
        id,
        title: item.title || meta?.title || "Unknown Song",
        artists: meta?.artists?.join(", ") || "",
        image: normalizeImage(item.image) || meta?.image || "",
        playCount,
        lastPlayed,
        hasExactCount: true,
      });
    }
  }

  // Supplement with recentPlayed & likedSongs if fewer than 5 activity songs exist
  for (const r of recentPlayed) {
    const type = String(r.itemType || r.item_type || "song").toLowerCase();
    const id = String(r.itemId || r.item_id || r.id || "");
    if (type !== "song" || !id || songMap.has(id)) continue;
    const artists = parseArtistNames(r.artists).join(", ");
    songMap.set(id, {
      id,
      title: r.title || r.name || "Unknown Song",
      artists,
      image: normalizeImage(r.image),
      playCount: 1,
      lastPlayed: Number(r.played_at || r.playedAt) || 0,
      hasExactCount: false,
    });
  }
  for (const s of likedSongs) {
    const id = String(s.song_id || s.id || "");
    if (!id || songMap.has(id)) continue;
    songMap.set(id, {
      id,
      title: s.name || s.title || "Unknown Song",
      artists: parseArtistNames(s.artists).join(", "),
      image: normalizeImage(s.image),
      playCount: 1,
      lastPlayed: Number(s.liked_at || s.likedAt) || 0,
      hasExactCount: false,
    });
  }

  const topSongs = Array.from(songMap.values())
    .sort((a, b) => {
      if (b.playCount !== a.playCount) return b.playCount - a.playCount;
      return b.lastPlayed - a.lastPlayed;
    })
    .slice(0, 5);

  // Aggregate Top Artists from real signals
  const artistScores = new Map();
  const addArtist = (name, weight, image = "", id = "") => {
    const clean = String(name || "").trim();
    if (!clean || clean.toLowerCase() === "unknown artist") return;
    const key = clean.toLowerCase();
    const prev = artistScores.get(key) || {
      id: id || "",
      name: clean,
      score: 0,
      image: "",
    };
    prev.score += weight;
    if (!prev.image && image) prev.image = image;
    if (!prev.id && id) prev.id = id;
    artistScores.set(key, prev);
  };

  for (const item of activity) {
    const type = String(item.type || "").toLowerCase();
    if (type === "artist") {
      addArtist(
        item.title,
        Math.max(1, Number(item.playCount) || 1) * 2,
        normalizeImage(item.image),
        String(item.id || "")
      );
    }
  }
  for (const l of library) {
    const type = String(l.itemType || l.item_type || "").toLowerCase();
    if (type === "artist") {
      addArtist(
        l.title || l.name,
        3,
        normalizeImage(l.image),
        String(l.itemId || l.item_id || l.id || "")
      );
    }
  }
  for (const s of likedSongs) {
    const img = normalizeImage(s.image);
    for (const artist of parseArtistNames(s.artists)) {
      addArtist(artist, 2, img);
    }
  }
  for (const r of recentPlayed) {
    const img = normalizeImage(r.image);
    for (const artist of parseArtistNames(r.artists)) {
      addArtist(artist, 2, img);
    }
  }

  const topArtists = Array.from(artistScores.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  // Build real 24-hour listening distribution from timestamps
  const hourlyBuckets = new Array(24).fill(0);
  let timestampCount = 0;
  const recordTimestamp = (ts, weight = 1) => {
    const n = Number(ts);
    if (!Number.isFinite(n) || n < 1000000000000) return;
    const hour = new Date(n).getHours();
    if (hour >= 0 && hour < 24) {
      hourlyBuckets[hour] += weight;
      timestampCount += weight;
    }
  };

  for (const a of activity) {
    recordTimestamp(a.lastPlayed || a.last_played_at, Math.max(1, Math.min(5, Number(a.playCount) || 1)));
  }
  for (const r of recentPlayed) {
    recordTimestamp(r.played_at || r.playedAt, 1);
  }
  for (const s of likedSongs) {
    recordTimestamp(s.liked_at || s.likedAt, 1);
  }

  let peakHour = null;
  let peakVal = 0;
  for (let h = 0; h < 24; h++) {
    if (hourlyBuckets[h] > peakVal) {
      peakVal = hourlyBuckets[h];
      peakHour = h;
    }
  }

  const savedAlbums = library.filter(
    (i) => String(i.itemType || i.item_type || "").toLowerCase() === "album"
  ).length;
  const followedArtists = library.filter(
    (i) => String(i.itemType || i.item_type || "").toLowerCase() === "artist"
  ).length;
  const savedPlaylists = library.filter(
    (i) => String(i.itemType || i.item_type || "").toLowerCase() === "playlist"
  ).length;

  const effectiveSongPlays = songPlays > 0 ? songPlays : songMap.size;
  const estimatedMinutes = Math.round(effectiveSongPlays * 3.5);
  const effectiveTotalPlays =
    totalTrackedPlays > 0 ? totalTrackedPlays : songMap.size;

  const hasEnoughData =
    topSongs.length > 0 || likedSongs.length > 0 || totalTrackedPlays > 0;

  return {
    year,
    hasEnoughData,
    totalTrackedPlays: effectiveTotalPlays,
    songPlays: effectiveSongPlays,
    hasExactPlayCounts: songPlays > 0,
    estimatedMinutes,
    topSongs,
    topSong: topSongs[0] || null,
    topArtists,
    hourlyBuckets,
    timestampCount,
    peakHour,
    vibe: getTimeVibe(peakHour),
    audioPersonality: getAudioPersonality(audioPrefs),
    topSearches: (recentSearches || []).slice(0, 6),
    librarySummary: {
      likedCount: likedSongs.length,
      customPlaylistCount: customPlaylists.length,
      savedAlbums,
      savedPlaylists,
      followedArtists,
      totalPlaylists: savedPlaylists + customPlaylists.length,
    },
  };
}

function loadCorsImage(url) {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
  const s = String(text || "");
  if (ctx.measureText(s).width <= maxWidth) return s;
  let out = s;
  while (out.length > 0 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

export async function renderWrappedPosterBlob(stats, user) {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");

  // Rich mesh-inspired dark violet/magenta/indigo backdrop
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#120926");
  bg.addColorStop(0.45, "#2b1055");
  bg.addColorStop(0.8, "#0f172a");
  bg.addColorStop(1, "#09090b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow1 = ctx.createRadialGradient(220, 260, 40, 220, 260, 560);
  glow1.addColorStop(0, "rgba(168, 85, 247, 0.55)");
  glow1.addColorStop(1, "rgba(168, 85, 247, 0)");
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(900, 960, 60, 900, 960, 540);
  glow2.addColorStop(0, "rgba(236, 72, 153, 0.38)");
  glow2.addColorStop(1, "rgba(236, 72, 153, 0)");
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // Header
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.font = "700 26px system-ui, -apple-system, sans-serif";
  ctx.fillText(`SPODCAST WRAPPED · ${stats.year}`, 78, 96);

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 54px system-ui, -apple-system, sans-serif";
  const displayName = user?.name ? truncateText(ctx, `${user.name}'s Year`, 920) : "Your Listening Year";
  ctx.fillText(displayName, 78, 166);

  // Top Song Spotlight Cover
  const coverImg = await loadCorsImage(stats.topSong?.image);
  const coverX = 78;
  const coverY = 220;
  const coverSize = 360;
  ctx.save();
  drawRoundedRect(ctx, coverX, coverY, coverSize, coverSize, 32);
  ctx.clip();
  if (coverImg) {
    ctx.drawImage(coverImg, coverX, coverY, coverSize, coverSize);
  } else {
    const ph = ctx.createLinearGradient(coverX, coverY, coverX + coverSize, coverY + coverSize);
    ph.addColorStop(0, "#7c3aed");
    ph.addColorStop(1, "#ec4899");
    ctx.fillStyle = ph;
    ctx.fillRect(coverX, coverY, coverSize, coverSize);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = "800 120px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("♪", coverX + coverSize / 2, coverY + coverSize / 2 + 42);
    ctx.textAlign = "left";
  }
  ctx.restore();

  // Right side of cover: #1 track & quick stats
  ctx.fillStyle = "#c4b5fd";
  ctx.font = "700 24px system-ui, sans-serif";
  ctx.fillText("#1 ON REPEAT", 482, 276);

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 44px system-ui, sans-serif";
  ctx.fillText(truncateText(ctx, stats.topSong?.title || "Start listening", 520), 482, 336);

  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.font = "500 28px system-ui, sans-serif";
  ctx.fillText(truncateText(ctx, stats.topSong?.artists || "Spodcast Mix", 520), 482, 384);

  // Metric pills
  const pillY = 446;
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  drawRoundedRect(ctx, 482, pillY, 240, 118, 22);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 46px system-ui, sans-serif";
  ctx.fillText(String(stats.totalTrackedPlays), 510, pillY + 62);
  ctx.fillStyle = "rgba(255,255,255,0.68)";
  ctx.font = "600 20px system-ui, sans-serif";
  ctx.fillText("TRACKED PLAYS", 510, pillY + 96);

  ctx.fillStyle = "rgba(255,255,255,0.12)";
  drawRoundedRect(ctx, 742, pillY, 260, 118, 22);
  ctx.fill();
  ctx.fillStyle = "#f9a8d4";
  ctx.font = "800 46px system-ui, sans-serif";
  ctx.fillText(`~${stats.estimatedMinutes}m`, 770, pillY + 62);
  ctx.fillStyle = "rgba(255,255,255,0.68)";
  ctx.font = "600 20px system-ui, sans-serif";
  ctx.fillText("EST. LISTENED", 770, pillY + 96);

  // Top 5 Songs Card
  const songsCardY = 640;
  ctx.fillStyle = "rgba(255,255,255,0.07)";
  drawRoundedRect(ctx, 78, songsCardY, 446, 470, 28);
  ctx.fill();

  ctx.fillStyle = "#c4b5fd";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.fillText("TOP SONGS", 112, songsCardY + 54);

  const listSongs = stats.topSongs.slice(0, 5);
  listSongs.forEach((s, i) => {
    const rowY = songsCardY + 114 + i * 70;
    ctx.fillStyle = "#a78bfa";
    ctx.font = "800 28px system-ui, sans-serif";
    ctx.fillText(`${i + 1}`, 112, rowY);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 26px system-ui, sans-serif";
    ctx.fillText(truncateText(ctx, s.title, 338), 156, rowY);
    ctx.fillStyle = "rgba(255,255,255,0.58)";
    ctx.font = "500 20px system-ui, sans-serif";
    const meta = s.artists
      ? truncateText(ctx, s.artists, 338)
      : `${s.playCount} plays`;
    ctx.fillText(meta, 156, rowY + 26);
  });

  // Top Artists + Vibe Card
  const rightCardX = 556;
  ctx.fillStyle = "rgba(255,255,255,0.07)";
  drawRoundedRect(ctx, rightCardX, songsCardY, 446, 470, 28);
  ctx.fill();

  ctx.fillStyle = "#f9a8d4";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.fillText("TOP ARTISTS", rightCardX + 34, songsCardY + 54);

  const listArtists = stats.topArtists.slice(0, 5);
  if (listArtists.length) {
    listArtists.forEach((a, i) => {
      const rowY = songsCardY + 114 + i * 56;
      ctx.fillStyle = "#f472b6";
      ctx.font = "800 26px system-ui, sans-serif";
      ctx.fillText(`${i + 1}`, rightCardX + 34, rowY);
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 26px system-ui, sans-serif";
      ctx.fillText(truncateText(ctx, a.name, 330), rightCardX + 76, rowY);
    });
  } else {
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = "500 24px system-ui, sans-serif";
    ctx.fillText("Play & like songs to rank", rightCardX + 34, songsCardY + 124);
  }

  // Vibe pill inside right card
  ctx.fillStyle = "rgba(167, 139, 250, 0.18)";
  drawRoundedRect(ctx, rightCardX + 34, songsCardY + 372, 378, 72, 18);
  ctx.fill();
  ctx.fillStyle = "#e9d5ff";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.fillText(
    `${stats.vibe.title} · ${stats.peakHour !== null ? formatHourLabel(stats.peakHour) : "Anytime"}`,
    rightCardX + 56,
    songsCardY + 416
  );

  // Footer Branding
  ctx.fillStyle = "rgba(255,255,255,0.52)";
  ctx.font = "600 24px system-ui, sans-serif";
  ctx.fillText(
    `${stats.librarySummary.likedCount} Liked · ${stats.librarySummary.totalPlaylists} Playlists · ${stats.audioPersonality.label}`,
    78,
    1204
  );

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 32px system-ui, sans-serif";
  ctx.fillText("spodcast.me", 78, 1264);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode poster PNG"));
    }, "image/png");
  });
}
