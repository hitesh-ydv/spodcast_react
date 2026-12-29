import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useLoading } from "./LoadingContext";
import { notify } from "@/utils/toast";
import { getArtistList, getImageUrl, getSongId, getSongTitle } from "@/utils/media";

const API_URL = import.meta.env.VITE_API_URL2;
const UserPlaylistsContext = createContext();

function serializeSongForPlaylist(song) {
  if (!song) return null;
  const songId = getSongId(song);
  const name = getSongTitle(song);
  if (!songId || !name) return null;

  const artists = getArtistList(song).slice(0, 12).map((a) => ({
    ...(a?.id ? { id: String(a.id) } : {}),
    name: String(a?.name || a || "").trim(),
  })).filter((a) => a.name);

  return {
    songId,
    name,
    artists,
    albumName: song.album?.name || "",
    albumId: song.album?.id || "",
    image: getImageUrl(song.image, 1),
    duration: Number(song.duration) || 0,
  };
}

export const UserPlaylistsProvider = ({ children }) => {
  const [playlists, setPlaylists] = useState([]);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);
  const [modalState, setModalState] = useState({
    open: false,
    mode: "create", // "create" | "add" | "edit"
    song: null,
    playlist: null,
  });
  const { startLoading, finishLoading } = useLoading();

  const fetchPlaylists = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) return;

    try {
      setLoadingPlaylists(true);
      const res = await fetch(`${API_URL}/api/user-playlists`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data?.success && Array.isArray(data.data)) {
        setPlaylists(data.data);
      }
    } catch {
      // keep current state
    } finally {
      setLoadingPlaylists(false);
    }
  }, []);

  useEffect(() => {
    fetchPlaylists();
  }, [fetchPlaylists]);

  const fetchPlaylistDetail = useCallback(async (id) => {
    const token = localStorage.getItem("token");
    if (!token || !id) return null;

    const res = await fetch(`${API_URL}/api/user-playlists/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok || !data?.success) {
      throw new Error(data?.message || "Couldn't load playlist");
    }
    return data.data;
  }, []);

  const createPlaylist = useCallback(
    async ({ name, description = "", initialSong = null }) => {
      const token = localStorage.getItem("token");
      if (!token) return null;
      const trimmedName = String(name || "").trim();
      if (!trimmedName) return null;

      try {
        startLoading();
        const res = await fetch(`${API_URL}/api/user-playlists`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: trimmedName,
            description: String(description || "").trim(),
            initialSong: initialSong ? serializeSongForPlaylist(initialSong) : undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data?.success || !data.data) {
          throw new Error(data?.message || "Failed to create playlist");
        }

        setPlaylists((prev) => [data.data, ...prev]);
        notify.success(
          initialSong
            ? `Created "${data.data.name}" and added song`
            : `Created playlist "${data.data.name}"`,
          { id: "user-playlist" }
        );
        return data.data;
      } catch (err) {
        notify.error(err?.message || "Couldn't create playlist", {
          id: "user-playlist",
        });
        return null;
      } finally {
        finishLoading();
      }
    },
    [startLoading, finishLoading]
  );

  const updatePlaylist = useCallback(
    async (id, { name, description }) => {
      const token = localStorage.getItem("token");
      if (!token || !id) return null;

      const previous = playlists;
      const nextName = name !== undefined ? String(name).trim() : undefined;
      const nextDesc = description !== undefined ? String(description).trim() : undefined;

      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                ...(nextName !== undefined ? { name: nextName } : {}),
                ...(nextDesc !== undefined ? { description: nextDesc } : {}),
                updatedAt: Date.now(),
              }
            : p
        )
      );

      try {
        startLoading();
        const res = await fetch(`${API_URL}/api/user-playlists/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...(nextName !== undefined ? { name: nextName } : {}),
            ...(nextDesc !== undefined ? { description: nextDesc } : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok || !data?.success) {
          throw new Error(data?.message || "Failed to update playlist");
        }

        notify.success("Playlist updated", { id: "user-playlist" });
        return data.data;
      } catch (err) {
        setPlaylists(previous);
        notify.error(err?.message || "Couldn't update playlist", {
          id: "user-playlist",
        });
        return null;
      } finally {
        finishLoading();
      }
    },
    [playlists, startLoading, finishLoading]
  );

  const deletePlaylist = useCallback(
    async (id) => {
      const token = localStorage.getItem("token");
      if (!token || !id) return false;

      const previous = playlists;
      setPlaylists((prev) => prev.filter((p) => p.id !== id));

      try {
        startLoading();
        const res = await fetch(`${API_URL}/api/user-playlists/${encodeURIComponent(id)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok || !data?.success) {
          throw new Error(data?.message || "Failed to delete playlist");
        }

        notify.success("Playlist deleted", { id: "user-playlist" });
        return true;
      } catch (err) {
        setPlaylists(previous);
        notify.error(err?.message || "Couldn't delete playlist", {
          id: "user-playlist",
        });
        return false;
      } finally {
        finishLoading();
      }
    },
    [playlists, startLoading, finishLoading]
  );

  const addSongToPlaylist = useCallback(
    async (playlistId, song) => {
      const token = localStorage.getItem("token");
      const serialized = serializeSongForPlaylist(song);
      if (!token || !playlistId || !serialized) return { ok: false };

      try {
        startLoading();
        const res = await fetch(
          `${API_URL}/api/user-playlists/${encodeURIComponent(playlistId)}/songs`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(serialized),
          }
        );
        const data = await res.json();
        if (!res.ok || !data?.success) {
          throw new Error(data?.message || "Failed to add song");
        }

        if (data.alreadyExists) {
          notify.info(`Already in "${data.data?.playlistName || "playlist"}"`, {
            id: "user-playlist",
          });
          return { ok: true, alreadyExists: true };
        }

        setPlaylists((prev) => {
          const updated = prev.map((p) => {
            if (p.id !== playlistId) return p;
            const nextCovers =
              serialized.image && (p.coverImages?.length || 0) < 4
                ? [...(p.coverImages || []), serialized.image]
                : p.coverImages || [];
            return {
              ...p,
              songCount: data.data?.songCount ?? (Number(p.songCount) || 0) + 1,
              coverImages: nextCovers,
              image: nextCovers[0] || p.image || "",
              updatedAt: data.data?.updatedAt || Date.now(),
            };
          });
          return updated.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        });

        notify.success(`Added to "${data.data?.playlistName || "playlist"}"`, {
          id: "user-playlist",
        });
        return { ok: true, alreadyExists: false };
      } catch (err) {
        notify.error(err?.message || "Couldn't add song to playlist", {
          id: "user-playlist",
        });
        return { ok: false };
      } finally {
        finishLoading();
      }
    },
    [startLoading, finishLoading]
  );

  const removeSongFromPlaylist = useCallback(
    async (playlistId, songId) => {
      const token = localStorage.getItem("token");
      if (!token || !playlistId || !songId) return false;

      try {
        startLoading();
        const res = await fetch(
          `${API_URL}/api/user-playlists/${encodeURIComponent(
            playlistId
          )}/songs/${encodeURIComponent(songId)}`,
          {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        const data = await res.json();
        if (!res.ok || !data?.success) {
          throw new Error(data?.message || "Failed to remove song");
        }

        // Refresh summaries so mosaic cover stays accurate when an early track is removed
        fetchPlaylists();
        notify.success("Removed from playlist", { id: "user-playlist" });
        return true;
      } catch (err) {
        notify.error(err?.message || "Couldn't remove song", {
          id: "user-playlist",
        });
        return false;
      } finally {
        finishLoading();
      }
    },
    [fetchPlaylists, startLoading, finishLoading]
  );

  const reorderPlaylistSongs = useCallback(async (playlistId, songIds) => {
    const token = localStorage.getItem("token");
    if (!token || !playlistId || !Array.isArray(songIds) || songIds.length === 0) {
      return false;
    }

    try {
      const res = await fetch(
        `${API_URL}/api/user-playlists/${encodeURIComponent(playlistId)}/reorder`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ songIds }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || "Failed to reorder");
      }
      fetchPlaylists();
      return true;
    } catch {
      notify.error("Couldn't save new song order", { id: "user-playlist" });
      return false;
    }
  }, [fetchPlaylists]);

  const openCreatePlaylistModal = useCallback((initialSong = null) => {
    setModalState({
      open: true,
      mode: "create",
      song: initialSong || null,
      playlist: null,
    });
  }, []);

  const openAddToPlaylistModal = useCallback((song) => {
    if (!song) return;
    setModalState({
      open: true,
      mode: "add",
      song,
      playlist: null,
    });
  }, []);

  const openEditPlaylistModal = useCallback((playlist) => {
    if (!playlist) return;
    setModalState({
      open: true,
      mode: "edit",
      song: null,
      playlist,
    });
  }, []);

  const closePlaylistModal = useCallback(() => {
    setModalState((prev) => ({ ...prev, open: false }));
  }, []);

  const clearPlaylistsData = useCallback(() => {
    setPlaylists([]);
    setModalState({ open: false, mode: "create", song: null, playlist: null });
  }, []);

  const value = useMemo(
    () => ({
      playlists,
      loadingPlaylists,
      fetchPlaylists,
      fetchPlaylistDetail,
      createPlaylist,
      updatePlaylist,
      deletePlaylist,
      addSongToPlaylist,
      removeSongFromPlaylist,
      reorderPlaylistSongs,
      modalState,
      openCreatePlaylistModal,
      openAddToPlaylistModal,
      openEditPlaylistModal,
      closePlaylistModal,
      clearPlaylistsData,
    }),
    [
      playlists,
      loadingPlaylists,
      fetchPlaylists,
      fetchPlaylistDetail,
      createPlaylist,
      updatePlaylist,
      deletePlaylist,
      addSongToPlaylist,
      removeSongFromPlaylist,
      reorderPlaylistSongs,
      modalState,
      openCreatePlaylistModal,
      openAddToPlaylistModal,
      openEditPlaylistModal,
      closePlaylistModal,
      clearPlaylistsData,
    ]
  );

  return (
    <UserPlaylistsContext.Provider value={value}>
      {children}
    </UserPlaylistsContext.Provider>
  );
};

export const useUserPlaylists = () => useContext(UserPlaylistsContext);
