import { useCallback, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/api/api";
import { notify } from "@/utils/toast";
import { getArtistList } from "@/utils/media";

const API_URL2 = import.meta.env.VITE_API_URL2;

function normalizeName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeSongCandidate(song) {
  if (!song || !song.id) return null;
  const artists = getArtistList(song).filter((a) => a?.name);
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

function getTimeMoodSlot() {
  const h = new Date().getHours();
  if (h >= 22 || h < 5) {
    return {
      key: "time_mood",
      title: "Late Night Chill",
      subtitle: "Smooth mellow tracks for quiet hours",
      queryTag: "late night chill",
    };
  }
  if (h >= 5 && h < 11) {
    return {
      key: "time_mood",
      title: "Morning Energy",
      subtitle: "Fresh picks to kickstart your day",
      queryTag: "morning fresh",
    };
  }
  if (h >= 11 && h < 16) {
    return {
      key: "time_mood",
      title: "Afternoon Flow",
      subtitle: "Easy listening matched to your taste",
      queryTag: "chill vibes",
    };
  }
  if (h >= 16 && h < 20) {
    return {
      key: "time_mood",
      title: "Golden Hour Mix",
      subtitle: "Warm sunset tracks picked for you",
      queryTag: "acoustic romantic",
    };
  }
  return {
    key: "time_mood",
    title: "Evening Unwind",
    subtitle: "Relaxing replays for tonight",
    queryTag: "soft evening",
  };
}

function getTastePreferences(candidates = []) {
  const langCounts = new Map();
  let yearSum = 0;
  let yearCount = 0;

  for (const entry of candidates) {
    const s = entry?.song || entry;
    const lang = normalizeName(s?.language);
    if (lang && lang !== "unknown") {
      langCounts.set(lang, (langCounts.get(lang) || 0) + 1);
    }
    const y = Number(s?.year);
    if (Number.isFinite(y) && y >= 1960 && y <= new Date().getFullYear() + 1) {
      yearSum += y;
      yearCount += 1;
    }
  }

  let dominantLanguage = "";
  let bestCount = 0;
  for (const [lang, count] of langCounts) {
    if (count > bestCount) {
      bestCount = count;
      dominantLanguage = lang;
    }
  }

  return {
    dominantLanguage,
    preferredYear: yearCount >= 3 ? Math.round(yearSum / yearCount) : null,
  };
}

function rankAndDiversifySongs(
  candidates,
  profile,
  seedIdSet,
  {
    limit = 16,
    rotation = 0,
    excludeIds = new Set(),
    tastePrefs = null,
    preferRecentYears = false,
  } = {}
) {
  const dismissedSongs = new Set((profile?.dismissed?.songIds || []).map(String));
  const dismissedArtists = new Set(
    (profile?.dismissed?.artistIds || []).map(String)
  );
  const dismissedArtistNames = new Set(
    (profile?.dismissed?.artistNames || []).map(normalizeName)
  );
  const recentSet = new Set((profile?.recentSongIds || []).map(String));
  const knownSet = new Set((profile?.knownSongIds || []).map(String));
  const currentYear = new Date().getFullYear();

  const artistScoreById = new Map();
  const artistScoreByName = new Map();
  for (const a of profile?.seeds?.artistScores || []) {
    if (a.id) artistScoreById.set(String(a.id), Number(a.score) || 0);
    if (a.normName) artistScoreByName.set(a.normName, Number(a.score) || 0);
  }

  const byId = new Map();
  for (const entry of candidates) {
    const song = normalizeSongCandidate(entry.song);
    if (!song) continue;
    if (
      seedIdSet.has(song.id) ||
      dismissedSongs.has(song.id) ||
      excludeIds.has(song.id)
    ) {
      continue;
    }

    const primaryArtist = song.artists?.primary?.[0];
    if (primaryArtist?.id && dismissedArtists.has(String(primaryArtist.id))) {
      continue;
    }
    if (
      primaryArtist?.name &&
      dismissedArtistNames.has(normalizeName(primaryArtist.name))
    ) {
      continue;
    }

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
        (a.id && artistScoreById.get(String(a.id))) ||
        artistScoreByName.get(normalizeName(a.name)) ||
        0;
      affinityBonus = Math.max(affinityBonus, Math.min(6.5, aScore * 0.45));
    }
    const overlapBonus = Math.min(6, (hitCount - 1) * 2.8);
    const songLang = normalizeName(song.language);
    const langBonus =
      tastePrefs?.dominantLanguage && songLang === tastePrefs.dominantLanguage
        ? 1.6
        : 0;
    const songYear = Number(song.year);
    let yearBonus = 0;
    if (Number.isFinite(songYear) && songYear >= 1960) {
      if (preferRecentYears) {
        yearBonus = songYear >= currentYear - 1 ? 3.5 : -2.0;
      } else if (
        tastePrefs?.preferredYear &&
        Math.abs(songYear - tastePrefs.preferredYear) <= 6
      ) {
        yearBonus = 0.8;
      }
    }
    const noveltyBonus = knownSet.has(song.id) ? 0 : 2.1;
    const recentPenalty = recentSet.has(song.id) ? 4.0 : 0;
    const popTiebreak = Math.log10((song.playCount || 0) + 10) * 0.25;
    const jitter =
      rotation > 0
        ? (((song.id.charCodeAt(0) || 0) + rotation * 7) % 10) * 0.16
        : 0;

    return {
      song,
      primaryKey: normalizeName(song.artists?.primary?.[0]?.name || song.id),
      score:
        sourceWeight +
        affinityBonus +
        overlapBonus +
        langBonus +
        yearBonus +
        noveltyBonus +
        popTiebreak +
        jitter -
        recentPenalty,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  // Max 2 per artist + avoid consecutive same-artist cards
  const artistCounts = new Map();
  const picked = [];
  const deferred = [];
  for (const item of scored) {
    if (picked.length >= limit) break;
    const used = artistCounts.get(item.primaryKey) || 0;
    if (used >= 2) continue;

    const prevKey = picked.length > 0 ? picked[picked.length - 1]._primaryKey : null;
    if (prevKey && prevKey === item.primaryKey) {
      deferred.push(item);
      continue;
    }

    artistCounts.set(item.primaryKey, used + 1);
    picked.push({ ...item.song, _primaryKey: item.primaryKey });
  }
  for (const item of deferred) {
    if (picked.length >= limit) break;
    const used = artistCounts.get(item.primaryKey) || 0;
    if (used >= 2) continue;
    artistCounts.set(item.primaryKey, used + 1);
    picked.push({ ...item.song, _primaryKey: item.primaryKey });
  }

  return picked.map(({ _primaryKey, ...clean }) => clean);
}

async function buildShelvesFromSeeds(profile, signal, rotation = 0) {
  const songSeeds = (profile?.seeds?.songs || []).slice(0, 4);
  const artistSeeds = (profile?.seeds?.artists || []).slice(0, 4);
  const seedIdSet = new Set((profile?.seeds?.songs || []).map((s) => String(s.id)));
  const dismissedArtists = new Set(
    (profile?.dismissed?.artistIds || []).map(String)
  );
  const dismissedArtistNames = new Set(
    (profile?.dismissed?.artistNames || []).map(normalizeName)
  );
  const followedArtistIds = new Set(
    (profile?.seeds?.artists || [])
      .filter((a) => a.followed && a.id)
      .map((a) => String(a.id))
  );

  const songTasks = songSeeds.map(async (seed) => {
    try {
      const { data } = await api.get(
        `/api/songs/${encodeURIComponent(seed.id)}/suggestions?limit=16`,
        { signal }
      );
      return { seed, list: Array.isArray(data?.data) ? data.data : [] };
    } catch {
      return { seed, list: [] };
    }
  });

  const artistTasks = artistSeeds.map(async (artist) => {
    try {
      let artistId = artist.id ? String(artist.id) : "";
      if (!artistId && artist.name) {
        const { data: searchRes } = await api.get(
          `/api/search/artists?query=${encodeURIComponent(artist.name)}&limit=1`,
          { signal }
        );
        artistId = searchRes?.data?.results?.[0]?.id
          ? String(searchRes.data.results[0].id)
          : "";
      }
      if (!artistId) return { artist, topSongs: [], similarArtists: [] };

      const { data: detail } = await api.get(
        `/api/artists/${encodeURIComponent(artistId)}`,
        { signal }
      );
      return {
        artist: { ...artist, id: artistId },
        topSongs: Array.isArray(detail?.data?.topSongs) ? detail.data.topSongs : [],
        similarArtists: Array.isArray(detail?.data?.similarArtists)
          ? detail.data.similarArtists
          : [],
      };
    } catch {
      return { artist, topSongs: [], similarArtists: [] };
    }
  });

  const [songResults, artistResults] = await Promise.all([
    Promise.all(songTasks),
    Promise.all(artistTasks),
  ]);

  const mixedCandidates = [];
  for (let i = 0; i < songResults.length; i += 1) {
    for (const s of songResults[i].list) {
      mixedCandidates.push({ song: s, sourceWeight: 3.5 - i * 0.25 });
    }
  }

  const similarArtistMap = new Map();
  for (let i = 0; i < artistResults.length; i += 1) {
    const { artist, topSongs, similarArtists } = artistResults[i];
    for (const s of topSongs) {
      mixedCandidates.push({ song: s, sourceWeight: 2.6 - i * 0.2 });
    }
    for (const sa of similarArtists) {
      const normalized = normalizeArtistCandidate(sa);
      if (!normalized) continue;
      if (
        dismissedArtists.has(normalized.id) ||
        dismissedArtistNames.has(normalizeName(normalized.name)) ||
        followedArtistIds.has(normalized.id) ||
        normalized.id === String(artist.id)
      ) {
        continue;
      }
      const existing = similarArtistMap.get(normalized.id);
      if (existing) {
        existing.hitCount += 1;
        existing.score += 3.0 + Math.min(3, (artist.score || 1) * 0.25);
      } else {
        similarArtistMap.set(normalized.id, {
          artist: normalized,
          hitCount: 1,
          score: 3.0 + Math.min(3, (artist.score || 1) * 0.35),
        });
      }
    }
  }

  const tastePrefs = getTastePreferences(mixedCandidates);
  const usedSongIds = new Set();
  const markUsed = (items) => {
    for (const item of items) usedSongIds.add(String(item.id));
  };

  const shelves = [];
  const recommendedItems = rankAndDiversifySongs(
    mixedCandidates,
    profile,
    seedIdSet,
    { limit: 16, rotation, excludeIds: usedSongIds, tastePrefs }
  );
  if (recommendedItems.length >= 3) {
    markUsed(recommendedItems);
    const langTag = tastePrefs.dominantLanguage
      ? ` · ${tastePrefs.dominantLanguage.charAt(0).toUpperCase()}${tastePrefs.dominantLanguage.slice(1)} & more`
      : "";
    shelves.push({
      key: "recommended",
      title: "Recommended for you",
      subtitle: `Curated from ${Math.max(1, songSeeds.length)} favorites & ${Math.max(1, artistSeeds.length)} artists${langTag}`,
      type: "song",
      items: recommendedItems,
    });
  }

  // Time-of-Day Mood Mix tailored with dominant language
  const slot = getTimeMoodSlot();
  try {
    const moodQuery = tastePrefs.dominantLanguage
      ? `${slot.queryTag} ${tastePrefs.dominantLanguage} songs`
      : `${slot.queryTag} songs`;
    const { data: moodRes } = await api.get(
      `/api/search/songs?query=${encodeURIComponent(moodQuery)}&limit=16`,
      { signal }
    );
    const moodRaw = Array.isArray(moodRes?.data?.results)
      ? moodRes.data.results
      : [];
    const moodItems = rankAndDiversifySongs(
      moodRaw.map((s) => ({ song: s, sourceWeight: 2.8 })),
      profile,
      seedIdSet,
      { limit: 14, rotation, excludeIds: usedSongIds, tastePrefs }
    );
    if (moodItems.length >= 4) {
      markUsed(moodItems);
      shelves.push({
        key: slot.key,
        title: slot.title,
        subtitle: slot.subtitle,
        type: "song",
        items: moodItems,
      });
    }
  } catch {
    // Non-critical shelf
  }

  for (const { artist, topSongs } of artistResults) {
    if (topSongs.length < 4) continue;
    const items = rankAndDiversifySongs(
      topSongs.map((s) => ({ song: s, sourceWeight: 2.8 })),
      profile,
      seedIdSet,
      { limit: 12, rotation, excludeIds: usedSongIds, tastePrefs }
    );
    if (items.length >= 4) {
      markUsed(items);
      shelves.push({
        key: "because_artist",
        title: `Because you listen to ${artist.name}`,
        subtitle: "Tracks connected to your top artist",
        type: "song",
        items,
      });
      break;
    }
  }

  for (const { seed, list } of songResults) {
    if (list.length < 4) continue;
    const items = rankAndDiversifySongs(
      list.map((s) => ({ song: s, sourceWeight: 3.1 })),
      profile,
      new Set([String(seed.id)]),
      { limit: 12, rotation, excludeIds: usedSongIds, tastePrefs }
    );
    if (items.length >= 4) {
      markUsed(items);
      shelves.push({
        key: "more_like_song",
        title: `More like ${seed.title}`,
        subtitle: "Matched mood & sound",
        type: "song",
        items,
      });
      break;
    }
  }

  const freshItems = rankAndDiversifySongs(
    mixedCandidates,
    profile,
    seedIdSet,
    {
      limit: 12,
      rotation,
      excludeIds: usedSongIds,
      tastePrefs,
      preferRecentYears: true,
    }
  ).filter((s) => Number(s.year) >= new Date().getFullYear() - 1);
  if (freshItems.length >= 4) {
    markUsed(freshItems);
    shelves.push({
      key: "fresh_for_you",
      title: "Fresh picks for your taste",
      subtitle: "Recent drops inspired by who you play",
      type: "song",
      items: freshItems,
    });
  }

  if (Array.isArray(profile?.rediscoverSongs) && profile.rediscoverSongs.length >= 4) {
    shelves.push({
      key: "rediscover",
      title: "Rediscover your favorites",
      subtitle: "Liked songs you haven't played lately",
      type: "song",
      items: profile.rediscoverSongs.slice(0, 12),
    });
  }

  const discoverArtists = Array.from(similarArtistMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map((entry) => entry.artist);
  if (discoverArtists.length >= 3) {
    shelves.push({
      key: "discover_artists",
      title: "Artists you might like",
      subtitle: "Shared by multiple artists you follow & replay",
      type: "artist",
      items: discoverArtists,
    });
  }

  return shelves;
}

export function useRecommendations() {
  const queryClient = useQueryClient();
  const token =
    typeof window !== "undefined" ? localStorage.getItem("token") : null;
  const forceRefreshRef = useRef(false);
  const rotationRef = useRef(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const queryKey = ["recommendations-feed", token];

  const query = useQuery({
    queryKey,
    enabled: Boolean(token),
    staleTime: 1000 * 60 * 15,
    gcTime: 1000 * 60 * 60,
    queryFn: async ({ signal }) => {
      const shouldRefresh = forceRefreshRef.current;
      forceRefreshRef.current = false;

      const localHour = new Date().getHours();
      const url = shouldRefresh
        ? `${API_URL2}/api/recommendations?refresh=true&hour=${localHour}`
        : `${API_URL2}/api/recommendations?hour=${localHour}`;

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal,
      });

      if (!res.ok) {
        throw new Error("Failed to fetch recommendations");
      }

      const data = await res.json();
      if (!data?.success) {
        throw new Error(data?.message || "Recommendations unavailable");
      }

      if (data.mode === "server" && Array.isArray(data.shelves)) {
        return {
          mode: "server",
          coldStart: Boolean(data.coldStart),
          shelves: data.shelves,
          generatedAt: data.generatedAt,
          stats: data.stats || null,
        };
      }

      if (data.coldStart) {
        return {
          mode: "seeds",
          coldStart: true,
          shelves: [],
          generatedAt: data.generatedAt || Date.now(),
          stats: data.stats || null,
        };
      }

      const shelves = await buildShelvesFromSeeds(
        data,
        signal,
        rotationRef.current
      );

      return {
        mode: "seeds",
        coldStart: shelves.length === 0,
        shelves,
        generatedAt: Date.now(),
        stats: data.stats || null,
      };
    },
  });

  const refresh = useCallback(async () => {
    if (!token || isRefreshing) return;
    setIsRefreshing(true);
    forceRefreshRef.current = true;
    rotationRef.current += 1;
    try {
      await query.refetch();
      notify.success("Recommendations refreshed", { id: "rec-refresh" });
    } catch {
      notify.error("Couldn't refresh recommendations", { id: "rec-refresh" });
    } finally {
      setIsRefreshing(false);
    }
  }, [token, isRefreshing, query]);

  const dismissItem = useCallback(
    async ({ itemType = "song", itemId, artists }) => {
      const id = String(itemId || "").trim();
      const type = String(itemType || "song").toLowerCase();
      if (!token || !id) return;

      const prevData = queryClient.getQueryData(queryKey);
      if (prevData?.shelves) {
        queryClient.setQueryData(queryKey, {
          ...prevData,
          shelves: prevData.shelves
            .map((shelf) => ({
              ...shelf,
              items: shelf.items.filter(
                (item) => !(String(item.id) === id && (item.type || shelf.type) === type)
              ),
            }))
            .filter((shelf) => shelf.items.length >= 2),
        });
      }

      try {
        const res = await fetch(`${API_URL2}/api/recommendations/feedback`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            itemType: type,
            itemId: id,
            action: "dismissed",
            artists,
          }),
        });
        const data = await res.json();
        if (!data?.success) throw new Error("Feedback failed");
        notify.success("Won't recommend this again", { id: "rec-feedback" });
      } catch {
        if (prevData) {
          queryClient.setQueryData(queryKey, prevData);
        }
        notify.error("Couldn't save preference", { id: "rec-feedback" });
      }
    },
    [token, queryClient, queryKey]
  );

  return {
    shelves: query.data?.shelves || [],
    mode: query.data?.mode || null,
    coldStart: Boolean(query.data?.coldStart),
    stats: query.data?.stats || null,
    isLoading: Boolean(token) && query.isLoading,
    isRefreshing,
    isError: query.isError,
    refresh,
    dismissItem,
  };
}
