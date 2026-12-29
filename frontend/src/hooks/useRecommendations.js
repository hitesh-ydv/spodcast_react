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

function rankAndDiversifySongs(
  candidates,
  profile,
  seedIdSet,
  { limit = 16, rotation = 0 } = {}
) {
  const dismissedSongs = new Set((profile?.dismissed?.songIds || []).map(String));
  const dismissedArtists = new Set(
    (profile?.dismissed?.artistIds || []).map(String)
  );
  const recentSet = new Set((profile?.recentSongIds || []).map(String));
  const knownSet = new Set((profile?.knownSongIds || []).map(String));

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
    if (seedIdSet.has(song.id) || dismissedSongs.has(song.id)) continue;

    const primaryArtist = song.artists?.primary?.[0];
    if (primaryArtist?.id && dismissedArtists.has(String(primaryArtist.id))) {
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
      affinityBonus = Math.max(affinityBonus, Math.min(6, aScore * 0.45));
    }
    const overlapBonus = Math.min(5, (hitCount - 1) * 2.5);
    const noveltyBonus = knownSet.has(song.id) ? 0 : 1.8;
    const recentPenalty = recentSet.has(song.id) ? 3.5 : 0;
    const popTiebreak = Math.log10((song.playCount || 0) + 10) * 0.25;
    const jitter =
      rotation > 0
        ? (((song.id.charCodeAt(0) || 0) + rotation * 7) % 10) * 0.14
        : 0;

    return {
      song,
      score:
        sourceWeight +
        affinityBonus +
        overlapBonus +
        noveltyBonus +
        popTiebreak +
        jitter -
        recentPenalty,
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

async function buildShelvesFromSeeds(profile, signal, rotation = 0) {
  const songSeeds = (profile?.seeds?.songs || []).slice(0, 3);
  const artistSeeds = (profile?.seeds?.artists || []).slice(0, 3);
  const seedIdSet = new Set((profile?.seeds?.songs || []).map((s) => String(s.id)));
  const dismissedArtists = new Set(
    (profile?.dismissed?.artistIds || []).map(String)
  );
  const followedArtistIds = new Set(
    (profile?.seeds?.artists || [])
      .filter((a) => a.followed && a.id)
      .map((a) => String(a.id))
  );

  const songTasks = songSeeds.map(async (seed) => {
    try {
      const { data } = await api.get(
        `/api/songs/${encodeURIComponent(seed.id)}/suggestions?limit=15`,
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
        new Set([String(seed.id)]),
        { limit: 12, rotation }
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
        { limit: 12, rotation }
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
        normalized.id === String(artist.id)
      ) {
        continue;
      }
      if (!similarArtistMap.has(normalized.id)) {
        similarArtistMap.set(normalized.id, normalized);
      }
    }
  }

  const shelves = [];
  const recommendedItems = rankAndDiversifySongs(
    mixedCandidates,
    profile,
    seedIdSet,
    { limit: 16, rotation }
  );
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

      const url = shouldRefresh
        ? `${API_URL2}/api/recommendations?refresh=true`
        : `${API_URL2}/api/recommendations`;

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
