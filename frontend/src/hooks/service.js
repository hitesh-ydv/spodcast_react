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

      return {
        topResults: topRes.data?.data?.topQuery?.results || [],
        songs: songsRes.data?.data?.results || [],
        playlists: playlistsRes.data?.data?.results || [],
        albums: albumsRes.data?.data?.results || [],
        artists: artistsRes.data?.data?.results || [],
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
