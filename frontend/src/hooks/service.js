import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import api from "../api/api";
import { fetchSongLyrics } from "../utils/lyrics";

const API_URL2 = import.meta.env.VITE_API_URL2;

function isJwtFormat(token) {
  if (!token || typeof token !== "string") return false;
  const parts = token.trim().split(".");
  return parts.length === 3 && parts.every((p) => p.length > 0);
}

export const useCurrentUser = () => {
  const token =
    typeof window !== "undefined" ? localStorage.getItem("token") : null;
  const validShape = isJwtFormat(token);

  return useQuery({
    queryKey: ["current-user", validShape ? token : null],
    queryFn: async ({ signal }) => {
      if (!token) return null;
      if (!validShape) {
        localStorage.removeItem("token");
        localStorage.removeItem("user");
        return null;
      }
      try {
        const { data } = await axios.get(`${API_URL2}/api/user/me`, {
          headers: { Authorization: `Bearer ${token}` },
          signal,
          timeout: 10000,
        });
        if (!data?.success || !data?.user) {
          localStorage.removeItem("token");
          localStorage.removeItem("user");
          return null;
        }
        return data.user;
      } catch (err) {
        const status = err?.response?.status;
        if (status === 401 || status === 403) {
          localStorage.removeItem("token");
          localStorage.removeItem("user");
          return null;
        }
        throw err;
      }
    },
    enabled: Boolean(token),
    retry: false,
    staleTime: 1000 * 60 * 5,
  });
};

export const useHome = () => {
  return useQuery({
    queryKey: ["home"],
    queryFn: async ({ signal }) => {
      const { data } = await api.get("/api/home", { signal });
      return data?.data || {};
    },
    staleTime: 1000 * 60 * 10,
  });
};

const normText = (value = "") =>
  String(value || "")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const dedupeById = (list = []) => {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (!item?.id) continue;
    const key = String(item.id);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
};

const isDefaultPlaceholderArtist = (artist) => {
  const raw = Array.isArray(artist?.image)
    ? artist.image[artist.image.length - 1]?.url || artist.image[0]?.url || ""
    : artist?.image?.url || artist?.image || "";
  return /artist-default/i.test(String(raw));
};

const putRealArtistsFirst = (list = []) => {
  const real = [];
  const placeholder = [];
  for (const item of dedupeById(list)) {
    if (isDefaultPlaceholderArtist(item)) placeholder.push(item);
    else real.push(item);
  }
  return [...real, ...placeholder];
};

const extractArtistsFromItems = (items = []) => {
  const collected = [];
  for (const item of items) {
    if (!item) continue;
    const primary = item?.artists?.primary || [];
    const featured = item?.artists?.featured || [];
    for (const a of [...primary, ...featured]) {
      const nameNorm = normText(a?.name);
      if (a?.id && a?.name && nameNorm !== "various artists") {
        collected.push({ ...a, type: "artist" });
      }
    }
  }
  return dedupeById(collected);
};

const rankPlaylists = (playlists = [], needles = []) => {
  const normNeedles = needles.map(normText).filter(Boolean);
  if (!normNeedles.length) return dedupeById(playlists);

  return [...dedupeById(playlists)].sort((a, b) => {
    const score = (p) => {
      const text = `${normText(p.name || p.title)} ${normText(p.description || "")}`;
      let total = 0;
      normNeedles.forEach((n, idx) => {
        if (text.includes(n)) total += idx === 0 ? 10 : 6;
      });
      if (/\b(best of|this is|hits|essentials|top)\b/.test(text)) total += 2;
      return total;
    };
    return score(b) - score(a);
  });
};

export const useSearchResults = (query) => {
  const trimmed = (query || "").trim();

  return useQuery({
    queryKey: ["search", trimmed.toLowerCase()],
    queryFn: async ({ signal }) => {
      const encoded = encodeURIComponent(trimmed);
      const [topRes, songsRes, playlistsRes, albumsRes, artistsRes] =
        await Promise.all([
          api.get(`/api/search?query=${encoded}`, { signal }),
          api.get(`/api/search/songs?query=${encoded}&limit=20`, { signal }),
          api.get(`/api/search/playlists?query=${encoded}&limit=20`, { signal }),
          api.get(`/api/search/albums?query=${encoded}&limit=20`, { signal }),
          api.get(`/api/search/artists?query=${encoded}&limit=20`, { signal }),
        ]);

      // Keep topResults & songs untouched (original JioSaavn search order)
      const topResults = topRes.data?.data?.topQuery?.results || [];
      const songs = songsRes.data?.data?.results || [];
      let playlists = playlistsRes.data?.data?.results || [];
      let albums = albumsRes.data?.data?.results || [];
      let artists = artistsRes.data?.data?.results || [];

      const top = topResults[0];

      // Smart enrichment ONLY for albums, playlists & artists
      if (top?.type === "artist" && top.id) {
        const [detailRes, artistAlbumsRes] = await Promise.all([
          api
            .get(`/api/artists/${top.id}?songCount=1&albumCount=15&sortBy=popularity`, {
              signal,
            })
            .catch(() => null),
          api
            .get(`/api/artists/${top.id}/albums?page=0&sortBy=popularity`, { signal })
            .catch(() => null),
        ]);

        const detail = detailRes?.data?.data || null;
        const artistName = detail?.name || top.title || top.name || trimmed;
        const similarArtists = (detail?.similarArtists || []).map((a) => ({
          ...a,
          type: "artist",
        }));
        const matchedArtist =
          artists.find((a) => String(a.id) === String(top.id)) ||
          (detail ? { ...detail, type: "artist" } : null);

        albums = dedupeById([
          ...(detail?.topAlbums || []),
          ...(artistAlbumsRes?.data?.data?.albums || []),
          ...albums,
        ]).slice(0, 20);

        artists = putRealArtistsFirst([
          ...(matchedArtist ? [matchedArtist] : []),
          ...similarArtists,
          ...artists,
        ]).slice(0, 20);

        playlists = rankPlaylists(playlists, [artistName, trimmed]).slice(0, 20);
      } else if (top?.type === "album" && top.id) {
        const albumDetailRes = await api
          .get(`/api/albums?id=${top.id}`, { signal })
          .catch(() => null);
        const albumDetail = albumDetailRes?.data?.data || null;

        const albumArtists = extractArtistsFromItems([
          albumDetail,
          ...(albumDetail?.songs || []).slice(0, 6),
          ...songs.slice(0, 4),
        ]);

        const leadArtist = albumArtists[0] || null;
        let similarArtists = [];
        let leadArtistAlbums = [];

        if (leadArtist?.id) {
          const leadRes = await api
            .get(
              `/api/artists/${leadArtist.id}?songCount=1&albumCount=10&sortBy=popularity`,
              { signal }
            )
            .catch(() => null);
          const leadDetail = leadRes?.data?.data || null;
          similarArtists = (leadDetail?.similarArtists || []).map((a) => ({
            ...a,
            type: "artist",
          }));
          leadArtistAlbums = leadDetail?.topAlbums || [];
        }

        const matchedAlbum =
          albums.find((a) => String(a.id) === String(top.id)) ||
          (albumDetail ? { ...albumDetail, type: "album" } : null);

        albums = dedupeById([
          ...(matchedAlbum ? [matchedAlbum] : []),
          ...leadArtistAlbums,
          ...albums,
        ]).slice(0, 20);

        artists = putRealArtistsFirst([
          ...albumArtists,
          ...similarArtists,
          ...artists,
        ]).slice(0, 20);

        playlists = rankPlaylists(playlists, [
          albumDetail?.name || top.title || trimmed,
          leadArtist?.name || "",
        ]).slice(0, 20);
      } else if (top?.type === "song" && top.id) {
        const songDetailRes = await api
          .get(`/api/songs/${top.id}`, { signal })
          .catch(() => null);
        const songDetail = songDetailRes?.data?.data?.[0] || null;

        const songArtists = [
          ...(songDetail?.artists?.primary || []),
          ...(songDetail?.artists?.featured || []),
        ]
          .filter((a) => a?.id && a?.name)
          .map((a) => ({ ...a, type: "artist" }));

        const leadArtist = songArtists[0] || null;
        let similarArtists = [];
        let leadArtistAlbums = [];

        if (leadArtist?.id) {
          const leadRes = await api
            .get(
              `/api/artists/${leadArtist.id}?songCount=1&albumCount=10&sortBy=popularity`,
              { signal }
            )
            .catch(() => null);
          const leadDetail = leadRes?.data?.data || null;
          similarArtists = (leadDetail?.similarArtists || []).map((a) => ({
            ...a,
            type: "artist",
          }));
          leadArtistAlbums = leadDetail?.topAlbums || [];
        }

        const ownAlbumId = songDetail?.album?.id;
        const ownAlbum = ownAlbumId
          ? albums.find((a) => String(a.id) === String(ownAlbumId)) ||
            leadArtistAlbums.find((a) => String(a.id) === String(ownAlbumId)) || {
              id: ownAlbumId,
              name: songDetail.album.name,
              type: "album",
              image: songDetail.image,
              artists: songDetail.artists,
            }
          : null;

        albums = dedupeById([
          ...(ownAlbum ? [ownAlbum] : []),
          ...leadArtistAlbums,
          ...albums,
        ]).slice(0, 20);

        artists = putRealArtistsFirst([
          ...songArtists,
          ...similarArtists,
          ...artists,
        ]).slice(0, 20);

        playlists = rankPlaylists(playlists, [
          songDetail?.name || top.title || trimmed,
          leadArtist?.name || "",
        ]).slice(0, 20);
      } else {
        const songArtists = extractArtistsFromItems(songs.slice(0, 4));
        artists = putRealArtistsFirst([...songArtists, ...artists]).slice(0, 20);
        playlists = rankPlaylists(playlists, [trimmed]).slice(0, 20);
      }

      return {
        topResults,
        songs,
        playlists,
        albums,
        artists,
      };
    },
    enabled: trimmed.length > 0,
    staleTime: 1000 * 60 * 5,
    placeholderData: (prev) => prev,
  });
};

export const useArtist = (id) => {
  return useQuery({
    queryKey: ["artist", id],
    queryFn: async ({ signal }) => {
      const { data } = await api.get(`/api/artists/${id}`, { signal });
      return data.data;
    },
    enabled: !!id,
    staleTime: 1000 * 60 * 10,
  });
};

export const usePlaylist = (id) => {
  return useQuery({
    queryKey: ["playlist", id],
    queryFn: async ({ signal }) => {
      const { data } = await api.get(
        `/api/playlists?id=${id}&page=0&limit=50`,
        { signal }
      );
      return data.data;
    },
    enabled: !!id,
    staleTime: 1000 * 60 * 10,
  });
};

export const useSong = (id) => {
  const songQuery = useQuery({
    queryKey: ["song", id],
    queryFn: async ({ signal }) => {
      const { data } = await api.get(`/api/songs/${id}`, { signal });
      return data.data;
    },
    enabled: !!id,
    staleTime: 1000 * 60 * 10,
  });

  const song = songQuery.data?.[0];

  const lyricsQuery = useQuery({
    queryKey: ["lyrics", id],
    queryFn: ({ signal }) => fetchSongLyrics(id, song, signal),
    enabled: Boolean(id && !songQuery.isLoading),
    staleTime: Infinity,
    retry: 0,
  });

  const recommendationsQuery = useQuery({
    queryKey: ["recommendations", id],
    queryFn: async ({ signal }) => {
      const { data } = await api.get(`/api/songs/${id}/suggestions`, { signal });
      return data.data || [];
    },
    enabled: !!id,
    staleTime: 1000 * 60 * 30,
  });

  return {
    songQuery,
    lyricsQuery,
    recommendationsQuery,
  };
};

export const useTrendingSongs = (language = "hindi", limit = 12, enabled = true) => {
  return useQuery({
    queryKey: ["trending", "song", language, limit],
    queryFn: async ({ signal }) => {
      const { data } = await api.get("/api/trending", {
        params: { type: "song", language, limit },
        signal,
      });
      return Array.isArray(data?.data) ? data.data : [];
    },
    enabled,
    staleTime: 1000 * 60 * 15,
    retry: 1,
  });
};

export const useAlbum = (id) => {
  return useQuery({
    queryKey: ["album", id],
    queryFn: async ({ signal }) => {
      const { data } = await api.get(`/api/albums?id=${id}`, { signal });
      return data.data;
    },
    enabled: !!id,
    staleTime: 1000 * 60 * 10,
  });
};
