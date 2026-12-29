import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import api from "@/api/api";
import { useAudio } from "@/context/AudioContext";
import { useRecent } from "@/context/RecentContext";
import { useQuickPicks } from "@/context/QuickPicksContext";
import { getArtistList, getImageUrl, getSongId } from "@/utils/media";
import { notify } from "@/utils/toast";

export function useCollectionPlayer() {
  const queryClient = useQueryClient();
  const {
    playSong,
    togglePlayPause,
    isPlaying,
    activeCollectionKey,
    setActiveCollectionKey,
    loadingCollectionKey,
    setLoadingCollectionKey,
  } = useAudio();
  const { saveToRecent } = useRecent();
  const { recordQuickPick } = useQuickPicks();

  const makeKey = (type, id) => `${String(type).toLowerCase()}:${String(id)}`;

  const isCollectionCurrent = useCallback(
    (type, id) => Boolean(id && activeCollectionKey === makeKey(type, id)),
    [activeCollectionKey]
  );

  const isCollectionPlaying = useCallback(
    (type, id) =>
      Boolean(id && activeCollectionKey === makeKey(type, id) && isPlaying),
    [activeCollectionKey, isPlaying]
  );

  const isCollectionLoading = useCallback(
    (type, id) => Boolean(id && loadingCollectionKey === makeKey(type, id)),
    [loadingCollectionKey]
  );

  const playCollection = useCallback(
    async ({ id, type, title, name, image, artists, item }) => {
      const normalizedType = String(type || "").toLowerCase();
      const normalizedId = String(id || "");
      if (!normalizedId || !["album", "playlist", "artist"].includes(normalizedType)) {
        return;
      }

      const key = makeKey(normalizedType, normalizedId);

      // Toggle play/pause if this collection is already loaded
      if (activeCollectionKey === key) {
        togglePlayPause();
        return;
      }

      setLoadingCollectionKey(key);
      try {
        const details = await queryClient.fetchQuery({
          queryKey: [normalizedType, normalizedId],
          queryFn: async () => {
            const endpoint =
              normalizedType === "album"
                ? `/api/albums?id=${normalizedId}`
                : normalizedType === "playlist"
                ? `/api/playlists?id=${normalizedId}&page=0&limit=50`
                : `/api/artists/${normalizedId}`;
            const { data } = await api.get(endpoint);
            return data?.data;
          },
          staleTime: 1000 * 60 * 10,
        });

        const songs =
          normalizedType === "artist"
            ? details?.topSongs || []
            : details?.songs || [];
        if (songs.length === 0) {
          notify.info(`No playable songs for this ${normalizedType}`, {
            id: "play-collection",
          });
          return;
        }

        const firstId = getSongId(songs[0]);
        if (!firstId) return;

        setActiveCollectionKey(key);
        await playSong(firstId, songs, true);

        const metaPayload = {
          id: normalizedId,
          type: normalizedType,
          name: details?.name || title || name || "",
          image: getImageUrl(details?.image || image, 1),
          artists:
            normalizedType === "artist"
              ? []
              : artists || (item ? getArtistList(item) : getArtistList(details)),
        };

        saveToRecent({ ...metaPayload, image: getImageUrl(details?.image || image, 2) });
        recordQuickPick(metaPayload);
      } catch {
        notify.error(`Couldn't play this ${normalizedType}`, {
          id: "play-collection",
        });
      } finally {
        setLoadingCollectionKey((curr) => (curr === key ? null : curr));
      }
    },
    [
      activeCollectionKey,
      togglePlayPause,
      setLoadingCollectionKey,
      setActiveCollectionKey,
      queryClient,
      playSong,
      saveToRecent,
      recordQuickPick,
    ]
  );

  return {
    playCollection,
    isCollectionCurrent,
    isCollectionPlaying,
    isCollectionLoading,
  };
}
