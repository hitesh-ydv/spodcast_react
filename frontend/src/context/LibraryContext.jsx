import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useLoading } from "../context/LoadingContext";
import { notify } from "../utils/toast";
import { getArtistList, getArtistNames, getImageUrl, getSongId } from "../utils/media";
import { sendRecommendationSignal } from "../utils/recSignals";

const API_URL = import.meta.env.VITE_API_URL2;
const LibraryContext = createContext();

export const LibraryProvider = ({ children }) => {
  const [library, setLibrary] = useState([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [likedSongs, setLikedSongs] = useState([]);
  const [loadingLikes, setLoadingLikes] = useState(false);
  const { startLoading, finishLoading } = useLoading();

  const fetchLikedSongs = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) return;

    try {
      setLoadingLikes(true);
      const res = await fetch(`${API_URL}/api/likes`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data?.success && Array.isArray(data.data)) {
        setLikedSongs(data.data);
      }
    } catch {
      // keep existing state
    } finally {
      setLoadingLikes(false);
    }
  }, []);

  const fetchLibrary = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) return;

    try {
      setLoadingLibrary(true);
      const res = await fetch(`${API_URL}/api/library`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data?.success && Array.isArray(data.data)) {
        setLibrary(data.data);
      }
    } catch {
      // keep existing state
    } finally {
      setLoadingLibrary(false);
    }
  }, []);

  useEffect(() => {
    fetchLibrary();
    fetchLikedSongs();
  }, [fetchLibrary, fetchLikedSongs]);

  const likedSet = useMemo(
    () => new Set(likedSongs.map((song) => String(song.song_id || song.id))),
    [likedSongs]
  );

  const isLiked = useCallback(
    (id) => (id ? likedSet.has(String(id)) : false),
    [likedSet]
  );

  const toggleLike = useCallback(
    async (song) => {
      const token = localStorage.getItem("token");
      if (!token || !song) return;

      const songId = getSongId(song);
      if (!songId) return;

      const exists = likedSet.has(songId);
      const previous = likedSongs;

      const body = {
        songId,
        name: song.name || song.title || "",
        artists:
          typeof song.artists === "string"
            ? song.artists
            : getArtistNames(song),
        image: getImageUrl(song.image, 1),
      };

      // Optimistic update for snappy UX
      if (exists) {
        setLikedSongs((prev) =>
          prev.filter((s) => String(s.song_id || s.id) !== songId)
        );
      } else {
        setLikedSongs((prev) => [
          {
            song_id: songId,
            name: body.name,
            artists: body.artists,
            image: body.image,
          },
          ...prev,
        ]);
      }

      try {
        startLoading();
        const res = await fetch(
          exists ? `${API_URL}/api/likes/${songId}` : `${API_URL}/api/likes`,
          {
            method: exists ? "DELETE" : "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              ...(exists ? {} : { "Content-Type": "application/json" }),
            },
            ...(exists ? {} : { body: JSON.stringify(body) }),
          }
        );

        const data = await res.json();
        if (!data?.success) {
          throw new Error("Like update failed");
        }

        // Feed real like/unlike affinity signals into the recommendation engine
        sendRecommendationSignal({
          event: exists ? "unlike" : "like",
          artists: getArtistList(song).length ? getArtistList(song) : body.artists,
        });

        notify.success(
          exists ? "Removed from Liked Songs" : "Added to Liked Songs",
          { id: "liked-song" }
        );
      } catch {
        setLikedSongs(previous);
        notify.error("Couldn't update Liked Songs", { id: "liked-song" });
      } finally {
        finishLoading();
      }
    },
    [likedSet, likedSongs, startLoading, finishLoading]
  );

  const toggleLibrary = useCallback(
    async (item, itemType) => {
      const token = localStorage.getItem("token");
      if (!token || !item) return;

      const itemId = String(item.itemId ?? item.item_id ?? item.id ?? "");
      const type = itemType || item.itemType || item.item_type || item.type;
      if (!itemId || !type) return;

      const exists = library.some(
        (i) =>
          String(i.itemId || i.item_id) === itemId &&
          (i.itemType || i.item_type) === type
      );
      const previous = library;

      const body = {
        itemId,
        itemType: type,
        title: item.name || item.title || "",
        image: getImageUrl(item.image, 2),
      };

      // Optimistic update
      if (exists) {
        setLibrary((prev) =>
          prev.filter(
            (i) =>
              !(
                String(i.itemId || i.item_id) === itemId &&
                (i.itemType || i.item_type) === type
              )
          )
        );
      } else {
        setLibrary((prev) => [{ ...body }, ...prev]);
      }

      try {
        startLoading();
        const res = await fetch(`${API_URL}/api/library`, {
          method: exists ? "DELETE" : "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(exists ? { itemId, itemType: type } : body),
        });

        const data = await res.json();
        if (!data?.success) {
          throw new Error("Library update failed");
        }

        notify.success(
          exists ? "Removed from Your Library" : "Saved to Your Library",
          { id: "library-item" }
        );
      } catch {
        setLibrary(previous);
        notify.error("Couldn't update Your Library", { id: "library-item" });
      } finally {
        finishLoading();
      }
    },
    [library, startLoading, finishLoading]
  );

  const removeFromLibrary = useCallback(
    async (item, itemType) => {
      const token = localStorage.getItem("token");
      if (!token || !item) return;

      const itemId = String(item.itemId ?? item.item_id ?? item.id ?? "");
      const type = itemType || item.itemType || item.item_type || item.type;
      if (!itemId || !type) return;

      const previous = library;
      setLibrary((prev) =>
        prev.filter(
          (i) =>
            !(
              String(i.itemId ?? i.item_id ?? "") === itemId &&
              (i.itemType || i.item_type) === type
            )
        )
      );

      try {
        startLoading();
        const res = await fetch(`${API_URL}/api/library`, {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ itemId, itemType: type }),
        });

        const data = await res.json();
        if (!data?.success) {
          throw new Error("Library remove failed");
        }
        notify.success("Removed from Your Library", { id: "library-item" });
      } catch {
        setLibrary(previous);
        notify.error("Couldn't remove from Your Library", { id: "library-item" });
      } finally {
        finishLoading();
      }
    },
    [library, startLoading, finishLoading]
  );

  const toggleArtist = useCallback(
    (artist) =>
      toggleLibrary(Array.isArray(artist) ? artist[0] : artist, "artist"),
    [toggleLibrary]
  );

  const toggleAlbum = useCallback(
    (album) => toggleLibrary(Array.isArray(album) ? album[0] : album, "album"),
    [toggleLibrary]
  );

  const togglePlaylist = useCallback(
    (playlist) =>
      toggleLibrary(
        Array.isArray(playlist) ? playlist[0] : playlist,
        "playlist"
      ),
    [toggleLibrary]
  );

  const artistSet = useMemo(
    () =>
      new Set(
        library
          .filter((i) => (i.itemType || i.item_type) === "artist")
          .map((i) => String(i.itemId || i.item_id))
      ),
    [library]
  );

  const albumSet = useMemo(
    () =>
      new Set(
        library
          .filter((i) => (i.itemType || i.item_type) === "album")
          .map((i) => String(i.itemId || i.item_id))
      ),
    [library]
  );

  const playlistSet = useMemo(
    () =>
      new Set(
        library
          .filter((i) => (i.itemType || i.item_type) === "playlist")
          .map((i) => String(i.itemId || i.item_id))
      ),
    [library]
  );

  const isArtistSaved = useCallback(
    (id) => (id ? artistSet.has(String(id)) : false),
    [artistSet]
  );
  const isAlbumSaved = useCallback(
    (id) => (id ? albumSet.has(String(id)) : false),
    [albumSet]
  );
  const isPlaylistSaved = useCallback(
    (id) => (id ? playlistSet.has(String(id)) : false),
    [playlistSet]
  );

  const clearLibraryData = useCallback(() => {
    setLikedSongs([]);
    setLibrary([]);
  }, []);

  const value = useMemo(
    () => ({
      library,
      loadingLibrary,
      fetchLibrary,
      likedSongs,
      loadingLikes,
      fetchLikedSongs,
      toggleLike,
      isLiked,
      toggleArtist,
      toggleAlbum,
      togglePlaylist,
      isArtistSaved,
      isAlbumSaved,
      isPlaylistSaved,
      toggleLibrary,
      removeFromLibrary,
      clearLibraryData,
    }),
    [
      library,
      loadingLibrary,
      fetchLibrary,
      likedSongs,
      loadingLikes,
      fetchLikedSongs,
      toggleLike,
      isLiked,
      toggleArtist,
      toggleAlbum,
      togglePlaylist,
      isArtistSaved,
      isAlbumSaved,
      isPlaylistSaved,
      toggleLibrary,
      removeFromLibrary,
      clearLibraryData,
    ]
  );

  return (
    <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>
  );
};

export const useLibrary = () => useContext(LibraryContext);
