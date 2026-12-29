import {
  getUserTasteRawData,
  upsertArtistAffinity,
  upsertRecommendationFeedback,
  deleteRecommendationFeedback,
  getCachedRecommendations,
  saveCachedRecommendations,
  invalidateRecommendationCache,
} from "../repositories/recommendation.repository.js";

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const FETCH_TIMEOUT_MS = 4500;
const DAY_MS = 24 * 60 * 60 * 1000;
const inFlightByUser = new Map();

function normalizeName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function toTimestamp(value, fallback) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function computeRecencyWeight(timestamp, now) {
  const ageDays = Math.max(0, (now - toTimestamp(timestamp, now)) / DAY_MS);
  return Math.max(0.25, Math.exp(-ageDays / 21));
}

export function parseArtistEntries(raw) {
  if (!raw) return [];

  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (Array.isArray(raw?.primary)) {
    list = raw.primary;
  } else if (Array.isArray(raw?.all)) {
    list = raw.all;
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed || trimmed === "[]") return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        list = parsed;
      } else if (Array.isArray(parsed?.primary)) {
        list = parsed.primary;
      } else if (Array.isArray(parsed?.all)) {
        list = parsed.all;
      } else {
        return [];
      }
    } catch {
      list = trimmed
        .split(",")
        .map((name) => ({ name: name.trim() }))
        .filter((entry) => entry.name);
    }
  } else if (typeof raw === "object" && raw.name) {
    list = [raw];
  }

  const seen = new Set();
  const entries = [];

  for (const item of list) {
    const id =
      item && typeof item === "object" && item.id ? String(item.id).trim() : "";
    const name =
      typeof item === "string"
        ? item.trim()
        : String(item?.name || item?.title || "").trim();
    const normName = normalizeName(name);
    if (!normName || normName === "unknown artist" || normName === "various artists") {
      continue;
    }

    const dedupeKey = id ? `id:${id}` : `name:${normName}`;
    if (seen.has(dedupeKey) || seen.has(`name:${normName}`)) continue;
    seen.add(dedupeKey);
    seen.add(`name:${normName}`);

    entries.push({
      id,
      name,
      normName,
      key: dedupeKey,
    });
  }

  return entries.slice(0, 4);
}

function getBestImage(image) {
  if (!image) return "";
  if (typeof image === "string") return image;
  if (Array.isArray(image)) {
    return image[2]?.url || image[image.length - 1]?.url || image[0]?.url || "";
  }
  return image.url || "";
}

function normalizeSongCandidate(song) {
  if (!song || !song.id) return null;
  const artists = parseArtistEntries(song.artists || song.primaryArtists);
  return {
    id: String(song.id),
    type: "song",
    title: String(song.name || song.title || "Untitled"),
    name: String(song.name || song.title || "Untitled"),
    image: song.image || "",
    artists: {
      primary: artists.map((a) => ({ id: a.id || undefined, name: a.name })),
    },
    album: song.album?.name ? { id: song.album.id, name: song.album.name } : undefined,
    duration: Number(song.duration) || 0,
    year: song.year || "",
    language: song.language || "",
    playCount: Number(song.playCount) || 0,
  };
}

function normalizeArtistCandidate(artist) {
  if (!artist || !artist.id) return null;
  return {
    id: String(artist.id),
    type: "artist",
    title: String(artist.name || artist.title || "Artist"),
    name: String(artist.name || artist.title || "Artist"),
    image: artist.image || "",
    subtitle: "Artist",
  };
}

function ensureArtistBucket(map, nameIndex, entry, timestamp) {
  const existingByKey = map.get(entry.key);
  if (existingByKey) {
    if (!existingByKey.id && entry.id) existingByKey.id = entry.id;
    existingByKey.lastInteractedAt = Math.max(existingByKey.lastInteractedAt, timestamp);
    return existingByKey;
  }

  const mappedKey = nameIndex.get(entry.normName);
  if (mappedKey && map.has(mappedKey)) {
    const existing = map.get(mappedKey);
    if (!existing.id && entry.id) {
      map.delete(mappedKey);
      existing.id = entry.id;
      existing.key = `id:${entry.id}`;
      map.set(existing.key, existing);
      nameIndex.set(entry.normName, existing.key);
    }
    existing.lastInteractedAt = Math.max(existing.lastInteractedAt, timestamp);
    return existing;
  }

  const bucket = {
    key: entry.key,
    id: entry.id || "",
    name: entry.name,
    normName: entry.normName,
    persistedPlays: 0,
    derivedPlays: 0,
    persistedLikes: 0,
    derivedLikes: 0,
    skipCount: 0,
    followBonus: 0,
    image: "",
    lastInteractedAt: timestamp,
  };
  map.set(entry.key, bucket);
  nameIndex.set(entry.normName, entry.key);
  return bucket;
}

export async function recordArtistSignal(
  db,
  userId,
  { event, artists, invalidateCache = false }
) {
  const entries = parseArtistEntries(artists);
  if (entries.length === 0) return;

  let playDelta = 0;
  let likeDelta = 0;
  let skipDelta = 0;

  if (event === "play") playDelta = 1;
  else if (event === "like") likeDelta = 1;
  else if (event === "unlike") likeDelta = -1;
  else if (event === "skip") skipDelta = 1;
  else return;

  await Promise.all(
    entries.map((entry) =>
      upsertArtistAffinity(db, userId, {
        artistKey: entry.key,
        artistId: entry.id,
        artistName: entry.name,
        playDelta,
        likeDelta,
        skipDelta,
      })
    )
  );

  if (invalidateCache || event === "like" || event === "skip" || event === "unlike") {
    await invalidateRecommendationCache(db, userId);
  }
}

export async function saveRecommendationFeedback(
  db,
  userId,
  { itemType, itemId, action, artists }
) {
  await upsertRecommendationFeedback(db, userId, { itemType, itemId, action });

  if (action === "skipped" && artists) {
    await recordArtistSignal(db, userId, {
      event: "skip",
      artists,
      invalidateCache: true,
    });
  } else {
    await invalidateRecommendationCache(db, userId);
  }
}

export async function removeRecommendationFeedback(db, userId, itemType, itemId) {
  await deleteRecommendationFeedback(db, userId, itemType, itemId);
  await invalidateRecommendationCache(db, userId);
}

export async function buildTasteProfile(db, userId) {
  const now = Date.now();
  const raw = await getUserTasteRawData(db, userId);

  const artistMap = new Map();
  const nameIndex = new Map();

  // Persisted artist signals
  for (const row of raw.affinity) {
    const normName = normalizeName(row.artist_name);
    if (!normName) continue;
    const key = row.artist_id ? `id:${row.artist_id}` : `name:${normName}`;
    const bucket = ensureArtistBucket(
      artistMap,
      nameIndex,
      { key, id: row.artist_id || "", name: row.artist_name, normName },
      toTimestamp(row.last_interacted_at, now)
    );
    bucket.persistedPlays = Math.max(bucket.persistedPlays, Number(row.play_count) || 0);
    bucket.persistedLikes = Math.max(bucket.persistedLikes, Number(row.like_count) || 0);
    bucket.skipCount = Math.max(bucket.skipCount, Number(row.skip_count) || 0);
  }

  const dismissedSongIds = new Set();
  const dismissedArtistIds = new Set();
  const dismissedArtistNames = new Set();
  for (const fb of raw.feedback) {
    if (fb.action === "dismissed" || fb.action === "skipped") {
      if (fb.item_type === "song") dismissedSongIds.add(String(fb.item_id));
      if (fb.item_type === "artist") dismissedArtistIds.add(String(fb.item_id));
    }
  }

  // Followed artists from library
  let followedArtistsCount = 0;
  for (const lib of raw.library) {
    if (String(lib.itemType).toLowerCase() !== "artist") continue;
    followedArtistsCount += 1;
    const id = String(lib.itemId || "").trim();
    const normName = normalizeName(lib.title);
    if (!normName || dismissedArtistIds.has(id)) continue;
    const bucket = ensureArtistBucket(
      artistMap,
      nameIndex,
      { key: id ? `id:${id}` : `name:${normName}`, id, name: lib.title, normName },
      toTimestamp(lib.createdAt, now)
    );
    bucket.followBonus = 1;
    if (!bucket.image && lib.image) bucket.image = getBestImage(lib.image);
  }

  // Derive artist likes & seed songs from liked_songs
  const knownSongIds = new Set();
  const songSeedCandidates = [];
  const songSeedSeen = new Set();

  for (const like of raw.likes) {
    const songId = String(like.song_id || "").trim();
    if (!songId) continue;
    knownSongIds.add(songId);
    const likedAt = toTimestamp(like.liked_at, now);
    const artists = parseArtistEntries(like.artists);
    for (const a of artists) {
      const bucket = ensureArtistBucket(artistMap, nameIndex, a, likedAt);
      bucket.derivedLikes += 1;
    }

    if (!dismissedSongIds.has(songId) && !songSeedSeen.has(songId)) {
      songSeedSeen.add(songId);
      const recency = computeRecencyWeight(likedAt, now);
      songSeedCandidates.push({
        id: songId,
        title: String(like.name || "Untitled"),
        image: getBestImage(like.image),
        primaryArtist: artists[0]?.normName || "",
        weight: 4.5 * recency,
        source: "liked",
      });
    }
  }

  // Derive artist plays & song/artist seeds from quick_picks
  for (const qp of raw.quickPicks) {
    const itemId = String(qp.item_id || "").trim();
    const itemType = String(qp.item_type || "").toLowerCase();
    const lastPlayedAt = toTimestamp(qp.last_played_at, now);
    const playCount = Math.max(1, Number(qp.play_count) || 1);

    if (itemType === "artist") {
      const normName = normalizeName(qp.title);
      if (normName && !dismissedArtistIds.has(itemId)) {
        const bucket = ensureArtistBucket(
          artistMap,
          nameIndex,
          { key: itemId ? `id:${itemId}` : `name:${normName}`, id: itemId, name: qp.title, normName },
          lastPlayedAt
        );
        bucket.derivedPlays += playCount;
        if (!bucket.image && qp.image) bucket.image = getBestImage(qp.image);
      }
      continue;
    }

    const artists = parseArtistEntries(qp.artists);
    for (const a of artists) {
      const bucket = ensureArtistBucket(artistMap, nameIndex, a, lastPlayedAt);
      bucket.derivedPlays += playCount;
    }

    if (itemType === "song" && itemId) {
      knownSongIds.add(itemId);
      const recency = computeRecencyWeight(lastPlayedAt, now);
      const pinBonus = qp.is_pinned ? 2.0 : 0;
      const weight = (Math.min(playCount, 8) * 1.1 + pinBonus) * recency;

      if (!dismissedSongIds.has(itemId)) {
        const existing = songSeedCandidates.find((s) => s.id === itemId);
        if (existing) {
          existing.weight += weight;
        } else {
          songSeedSeen.add(itemId);
          songSeedCandidates.push({
            id: itemId,
            title: String(qp.title || "Untitled"),
            image: getBestImage(qp.image),
            primaryArtist: artists[0]?.normName || "",
            weight,
            source: "quick_pick",
          });
        }
      }
    }
  }

  // Recent songs for penalty & fallback seed
  const recentSongIds = new Set();
  for (const r of raw.recent) {
    if (String(r.item_type || "").toLowerCase() !== "song") continue;
    const itemId = String(r.item_id || "").trim();
    if (!itemId) continue;
    recentSongIds.add(itemId);
    knownSongIds.add(itemId);

    if (!dismissedSongIds.has(itemId) && !songSeedSeen.has(itemId)) {
      const artists = parseArtistEntries(r.artists);
      songSeedSeen.add(itemId);
      songSeedCandidates.push({
        id: itemId,
        title: String(r.title || "Untitled"),
        image: getBestImage(r.image),
        primaryArtist: artists[0]?.normName || "",
        weight: 2.2 * computeRecencyWeight(r.played_at, now),
        source: "recent",
      });
    }
  }

  // Rank artists using max(persisted, derived) to avoid double counting
  const artistScores = Array.from(artistMap.values())
    .filter((a) => !a.id || !dismissedArtistIds.has(a.id))
    .map((a) => {
      const playCount = Math.max(a.persistedPlays, a.derivedPlays);
      const likeCount = Math.max(a.persistedLikes, a.derivedLikes);
      const rawScore =
        playCount * 1.6 +
        likeCount * 3.0 +
        a.followBonus * 4.0 -
        a.skipCount * 2.0;
      const score = Number((rawScore * computeRecencyWeight(a.lastInteractedAt, now)).toFixed(2));
      return {
        key: a.key,
        id: a.id,
        name: a.name,
        normName: a.normName,
        playCount,
        likeCount,
        skipCount: a.skipCount,
        followed: a.followBonus > 0,
        image: a.image,
        score,
      };
    })
    .filter((a) => a.score > 0.2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 15);

  // Pick diverse seed songs (max 2 per primary artist)
  songSeedCandidates.sort((a, b) => b.weight - a.weight);
  const artistSeedUsage = new Map();
  const seedSongs = [];
  for (const s of songSeedCandidates) {
    if (seedSongs.length >= 8) break;
    const key = s.primaryArtist || `song:${s.id}`;
    const used = artistSeedUsage.get(key) || 0;
    if (used >= 2) continue;
    artistSeedUsage.set(key, used + 1);
    seedSongs.push({
      id: s.id,
      title: s.title,
      image: s.image,
      source: s.source,
      weight: Number(s.weight.toFixed(2)),
    });
  }

  const seedArtists = artistScores.slice(0, 5).map((a) => ({
    id: a.id,
    name: a.name,
    score: a.score,
    followed: a.followed,
    image: a.image,
  }));

  const coldStart = seedSongs.length === 0 && seedArtists.length === 0;

  return {
    coldStart,
    seeds: {
      songs: seedSongs,
      artists: seedArtists,
      artistScores: artistScores.map((a) => ({
        id: a.id,
        name: a.name,
        normName: a.normName,
        score: a.score,
      })),
    },
    dismissed: {
      songIds: Array.from(dismissedSongIds),
      artistIds: Array.from(dismissedArtistIds),
      artistNames: Array.from(dismissedArtistNames),
    },
    recentSongIds: Array.from(recentSongIds),
    knownSongIds: Array.from(knownSongIds),
    stats: {
      likedCount: raw.likes.length,
      followedArtistsCount,
      quickPicksCount: raw.quickPicks.length,
      recentCount: raw.recent.length,
    },
  };
}

async function fetchJsonWithTimeout(url, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function rankAndDiversifySongs(candidates, profile, seedIdSet, limit = 16) {
  const dismissedSongs = new Set(profile.dismissed.songIds);
  const dismissedArtists = new Set(profile.dismissed.artistIds);
  const recentSet = new Set(profile.recentSongIds);
  const knownSet = new Set(profile.knownSongIds);

  const artistScoreById = new Map();
  const artistScoreByName = new Map();
  for (const a of profile.seeds.artistScores) {
    if (a.id) artistScoreById.set(a.id, a.score);
    artistScoreByName.set(a.normName, a.score);
  }

  const byId = new Map();
  for (const entry of candidates) {
    const song = normalizeSongCandidate(entry.song);
    if (!song) continue;
    if (seedIdSet.has(song.id) || dismissedSongs.has(song.id)) continue;

    const primaryArtist = song.artists?.primary?.[0];
    if (primaryArtist?.id && dismissedArtists.has(primaryArtist.id)) continue;

    const existing = byId.get(song.id);
    if (existing) {
      existing.hitCount += 1;
      existing.sourceWeight = Math.max(existing.sourceWeight, entry.sourceWeight);
      continue;
    }

    byId.set(song.id, {
      song,
      hitCount: 1,
      sourceWeight: entry.sourceWeight,
    });
  }

  const scored = Array.from(byId.values()).map(({ song, hitCount, sourceWeight }) => {
    let affinityBonus = 0;
    for (const a of song.artists?.primary || []) {
      const aScore =
        (a.id && artistScoreById.get(a.id)) ||
        artistScoreByName.get(normalizeName(a.name)) ||
        0;
      affinityBonus = Math.max(affinityBonus, Math.min(6, aScore * 0.45));
    }
    const overlapBonus = Math.min(5, (hitCount - 1) * 2.5);
    const noveltyBonus = knownSet.has(song.id) ? 0 : 1.8;
    const recentPenalty = recentSet.has(song.id) ? 3.5 : 0;
    const popTiebreak = Math.log10((song.playCount || 0) + 10) * 0.25;

    return {
      song,
      score: sourceWeight + affinityBonus + overlapBonus + noveltyBonus + popTiebreak - recentPenalty,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  const artistCounts = new Map();
  const picked = [];
  for (const item of scored) {
    if (picked.length >= limit) break;
    const primary = normalizeName(item.song.artists?.primary?.[0]?.name || item.song.id);
    const used = artistCounts.get(primary) || 0;
    if (used >= 2) continue;
    artistCounts.set(primary, used + 1);
    picked.push(item.song);
  }

  return picked;
}

export async function generateRecommendations(
  db,
  userId,
  { musicApiUrl = "", refresh = false, dedupe = false } = {}
) {
  const baseUrl = String(musicApiUrl || "").trim().replace(/\/+$/, "");

  if (dedupe && !refresh && baseUrl) {
    const key = `${userId}:${baseUrl}`;
    if (inFlightByUser.has(key)) {
      return inFlightByUser.get(key);
    }
    const promise = generateRecommendationsInternal(db, userId, {
      baseUrl,
      refresh,
    }).finally(() => {
      inFlightByUser.delete(key);
    });
    inFlightByUser.set(key, promise);
    return promise;
  }

  return generateRecommendationsInternal(db, userId, { baseUrl, refresh });
}

async function generateRecommendationsInternal(
  db,
  userId,
  { baseUrl, refresh }
) {

  if (!baseUrl) {
    const profile = await buildTasteProfile(db, userId);
    return {
      mode: "seeds",
      cached: false,
      generatedAt: Date.now(),
      expiresAt: null,
      shelves: [],
      ...profile,
    };
  }

  if (!refresh) {
    const cached = await getCachedRecommendations(db, userId);
    if (cached) {
      return {
        mode: "server",
        cached: true,
        generatedAt: cached.generatedAt,
        expiresAt: cached.expiresAt,
        ...cached.payload,
      };
    }
  }

  const profile = await buildTasteProfile(db, userId);
  const seedIdSet = new Set(profile.seeds.songs.map((s) => s.id));
  const dismissedArtists = new Set(profile.dismissed.artistIds);
  const followedArtistIds = new Set(
    profile.seeds.artists.filter((a) => a.followed && a.id).map((a) => a.id)
  );

  const mixedCandidates = [];
  const songSeedTop = profile.seeds.songs.slice(0, 3);
  const artistSeedTop = profile.seeds.artists.slice(0, 3);

  const songTasks = songSeedTop.map(async (seed) => {
    const res = await fetchJsonWithTimeout(
      `${baseUrl}/api/songs/${encodeURIComponent(seed.id)}/suggestions?limit=15`
    );
    return { seed, list: Array.isArray(res?.data) ? res.data : [] };
  });

  const artistTasks = artistSeedTop.map(async (artist) => {
    let artistId = artist.id;
    if (!artistId && artist.name) {
      const searchRes = await fetchJsonWithTimeout(
        `${baseUrl}/api/search/artists?query=${encodeURIComponent(artist.name)}&limit=1`
      );
      artistId = searchRes?.data?.results?.[0]?.id
        ? String(searchRes.data.results[0].id)
        : "";
    }
    if (!artistId) return { artist, topSongs: [], similarArtists: [] };

    const detail = await fetchJsonWithTimeout(
      `${baseUrl}/api/artists/${encodeURIComponent(artistId)}`
    );
    return {
      artist: { ...artist, id: artistId },
      topSongs: Array.isArray(detail?.data?.topSongs) ? detail.data.topSongs : [],
      similarArtists: Array.isArray(detail?.data?.similarArtists)
        ? detail.data.similarArtists
        : [],
    };
  });

  const [songResults, artistResults] = await Promise.all([
    Promise.all(songTasks),
    Promise.all(artistTasks),
  ]);

  let moreLikeShelf = null;
  for (let i = 0; i < songResults.length; i += 1) {
    const { seed, list } = songResults[i];
    for (const s of list) {
      mixedCandidates.push({ song: s, sourceWeight: 3.4 - i * 0.25 });
    }
    if (!moreLikeShelf && list.length >= 4) {
      const items = rankAndDiversifySongs(
        list.map((s) => ({ song: s, sourceWeight: 3.2 })),
        profile,
        new Set([seed.id]),
        12
      );
      if (items.length >= 4) {
        moreLikeShelf = {
          key: "more_like_song",
          title: `More like ${seed.title}`,
          subtitle: "Similar tracks and mood",
          type: "song",
          items,
        };
      }
    }
  }

  let becauseArtistShelf = null;
  const similarArtistMap = new Map();
  for (let i = 0; i < artistResults.length; i += 1) {
    const { artist, topSongs, similarArtists } = artistResults[i];
    for (const s of topSongs) {
      mixedCandidates.push({ song: s, sourceWeight: 2.5 - i * 0.2 });
    }
    if (!becauseArtistShelf && topSongs.length >= 4) {
      const items = rankAndDiversifySongs(
        topSongs.map((s) => ({ song: s, sourceWeight: 2.6 })),
        profile,
        seedIdSet,
        12
      );
      if (items.length >= 4) {
        becauseArtistShelf = {
          key: "because_artist",
          title: `Because you listen to ${artist.name}`,
          subtitle: "Top picks connected to your taste",
          type: "song",
          items,
        };
      }
    }
    for (const sa of similarArtists) {
      const normalized = normalizeArtistCandidate(sa);
      if (!normalized) continue;
      if (
        dismissedArtists.has(normalized.id) ||
        followedArtistIds.has(normalized.id) ||
        normalized.id === artist.id
      ) {
        continue;
      }
      if (!similarArtistMap.has(normalized.id)) {
        similarArtistMap.set(normalized.id, normalized);
      }
    }
  }

  const shelves = [];
  const recommendedItems = rankAndDiversifySongs(mixedCandidates, profile, seedIdSet, 16);
  if (recommendedItems.length >= 3) {
    shelves.push({
      key: "recommended",
      title: "Recommended for you",
      subtitle: "Personalized from your likes and listening history",
      type: "song",
      items: recommendedItems,
    });
  }

  if (becauseArtistShelf) shelves.push(becauseArtistShelf);
  if (moreLikeShelf) shelves.push(moreLikeShelf);

  const discoverArtists = Array.from(similarArtistMap.values()).slice(0, 12);
  if (discoverArtists.length >= 3) {
    shelves.push({
      key: "discover_artists",
      title: "Artists you might like",
      subtitle: "Based on who you play and follow",
      type: "artist",
      items: discoverArtists,
    });
  }

  const payload = {
    shelves,
    coldStart: profile.coldStart,
    stats: profile.stats,
  };

  if (shelves.length > 0) {
    const saved = await saveCachedRecommendations(db, userId, payload, CACHE_TTL_MS);
    return {
      mode: "server",
      cached: false,
      generatedAt: saved.generatedAt,
      expiresAt: saved.expiresAt,
      ...payload,
    };
  }

  return {
    mode: "server",
    cached: false,
    generatedAt: Date.now(),
    expiresAt: null,
    ...payload,
  };
}
