import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { notify } from "@/utils/toast";
import { getArtistList, getImageUrl } from "@/utils/media";

const QuickPicksContext = createContext();
const API_URL = import.meta.env.VITE_API_URL2;

function sortQuickPicks(list) {
  return [...list].sort((a, b) => {
    const pinDiff = (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;
    const countDiff = (Number(b.play_count) || 0) - (Number(a.play_count) || 0);
    if (countDiff !== 0) return countDiff;
    return (Number(b.last_played_at) || 0) - (Number(a.last_played_at) || 0);
  });
}

export const QuickPicksProvider = ({ children }) => {
  const [quickPicks, setQuickPicks] = useState([]);
  const [loadingQuickPicks, setLoadingQuickPicks] = useState(false);

  const fetchQuickPicks = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) return;

    try {
      setLoadingQuickPicks(true);
      const res = await fetch(`${API_URL}/api/quick-picks?limit=12`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data?.success && Array.isArray(data.data)) {
        setQuickPicks(data.data);
      }
    } catch {
      // Keep current list on transient failure
    } finally {
      setLoadingQuickPicks(false);
    }
  }, []);

  useEffect(() => {
    fetchQuickPicks();
  }, [fetchQuickPicks]);

  const recordQuickPick = useCallback(async (item) => {
    const token = localStorage.getItem("token");
    const itemId = String(item?.id || item?.itemId || item?.item_id || "").trim();
    const itemType = String(item?.type || item?.itemType || item?.item_type || "song").toLowerCase();
    const title = String(item?.name || item?.title || "").trim();
    if (!token || !itemId || !title) return;

    const payload = {
      itemType,
      itemId,
      title,
      subtitle: item?.subtitle || "",
      artists: getArtistList(item),
      image: getImageUrl(item?.image, 1),
      pin: false,
    };

    const now = Date.now();
    setQuickPicks((prev) => {
      const idx = prev.findIndex(
        (p) =>
          (p.item_type || p.itemType) === itemType &&
          String(p.item_id || p.itemId) === itemId
      );
      let next;
      if (idx !== -1) {
        next = [...prev];
        next[idx] = {
          ...next[idx],
          title,
          image: payload.image || next[idx].image,
          play_count: (Number(next[idx].play_count) || 0) + 1,
          last_played_at: now,
        };
      } else {
        next = [
          {
            item_type: itemType,
            item_id: itemId,
            title,
            subtitle: payload.subtitle,
            artists: JSON.stringify(payload.artists),
            image: payload.image,
            play_count: 1,
            is_pinned: 0,
            last_played_at: now,
          },
          ...prev,
        ];
      }
      return sortQuickPicks(next).slice(0, 12);
    });

    try {
      const res = await fetch(`${API_URL}/api/quick-picks`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data?.success && data.data) {
        setQuickPicks((prev) => {
          const filtered = prev.filter(
            (p) =>
              !(
                (p.item_type || p.itemType) === itemType &&
                String(p.item_id || p.itemId) === itemId
              )
          );
          return sortQuickPicks([data.data, ...filtered]).slice(0, 12);
        });
      }
    } catch {
      // Non-blocking background sync
    }
  }, []);

  const isPinned = useCallback(
    (itemType, itemId) => {
      if (!itemType || !itemId) return false;
      const match = quickPicks.find(
        (p) =>
          (p.item_type || p.itemType) === String(itemType).toLowerCase() &&
          String(p.item_id || p.itemId) === String(itemId)
      );
      return Boolean(match?.is_pinned);
    },
    [quickPicks]
  );

  const togglePinQuickPick = useCallback(
    async (item) => {
      const token = localStorage.getItem("token");
      const itemId = String(item?.id || item?.itemId || item?.item_id || "").trim();
      const itemType = String(item?.type || item?.itemType || item?.item_type || "song").toLowerCase();
      const title = String(item?.name || item?.title || "").trim();
      if (!token || !itemId || !itemType) return;

      const existing = quickPicks.find(
        (p) =>
          (p.item_type || p.itemType) === itemType &&
          String(p.item_id || p.itemId) === itemId
      );
      const nextPinned = !Boolean(existing?.is_pinned);
      const previous = quickPicks;

      try {
        if (!existing && title) {
          // Item isn't stored yet — create & pin in one call
          const payload = {
            itemType,
            itemId,
            title,
            subtitle: item?.subtitle || "",
            artists: getArtistList(item),
            image: getImageUrl(item?.image, 1),
            pin: true,
          };
          setQuickPicks((prev) =>
            sortQuickPicks([
              {
                item_type: itemType,
                item_id: itemId,
                title,
                subtitle: payload.subtitle,
                artists: JSON.stringify(payload.artists),
                image: payload.image,
                play_count: 0,
                is_pinned: 1,
                last_played_at: Date.now(),
              },
              ...prev,
            ]).slice(0, 12)
          );

          const res = await fetch(`${API_URL}/api/quick-picks`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
          });
          const data = await res.json();
          if (!data?.success) throw new Error("Pin failed");
          notify.success("Pinned to Quick Picks", { id: "quick-pick" });
          return;
        }

        // Toggle existing row
        setQuickPicks((prev) =>
          sortQuickPicks(
            prev.map((p) =>
              (p.item_type || p.itemType) === itemType &&
              String(p.item_id || p.itemId) === itemId
                ? { ...p, is_pinned: nextPinned ? 1 : 0 }
                : p
            )
          )
        );

        const res = await fetch(
          `${API_URL}/api/quick-picks/${itemType}/${itemId}/pin`,
          {
            method: "PATCH",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ pinned: nextPinned }),
          }
        );
        const data = await res.json();
        if (!data?.success) throw new Error("Pin toggle failed");

        notify.success(
          nextPinned ? "Pinned to Quick Picks" : "Unpinned from Quick Picks",
          { id: "quick-pick" }
        );
      } catch {
        setQuickPicks(previous);
        notify.error("Couldn't update Quick Picks", { id: "quick-pick" });
      }
    },
    [quickPicks]
  );

  const removeQuickPick = useCallback(
    async (itemType, itemId) => {
      const token = localStorage.getItem("token");
      if (!token || !itemType || !itemId) return;

      const previous = quickPicks;
      setQuickPicks((prev) =>
        prev.filter(
          (p) =>
            !(
              (p.item_type || p.itemType) === itemType &&
              String(p.item_id || p.itemId) === String(itemId)
            )
        )
      );

      try {
        const res = await fetch(
          `${API_URL}/api/quick-picks/${itemType}/${itemId}`,
          {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        const data = await res.json();
        if (!data?.success) throw new Error("Delete failed");
        notify.success("Removed from Quick Picks", { id: "quick-pick" });
      } catch {
        setQuickPicks(previous);
        notify.error("Couldn't remove Quick Pick", { id: "quick-pick" });
      }
    },
    [quickPicks]
  );

  const clearQuickPicksData = useCallback(() => {
    setQuickPicks([]);
  }, []);

  const value = useMemo(
    () => ({
      quickPicks,
      loadingQuickPicks,
      fetchQuickPicks,
      recordQuickPick,
      togglePinQuickPick,
      removeQuickPick,
      isPinned,
      clearQuickPicksData,
    }),
    [
      quickPicks,
      loadingQuickPicks,
      fetchQuickPicks,
      recordQuickPick,
      togglePinQuickPick,
      removeQuickPick,
      isPinned,
      clearQuickPicksData,
    ]
  );

  return (
    <QuickPicksContext.Provider value={value}>
      {children}
    </QuickPicksContext.Provider>
  );
};

export const useQuickPicks = () => useContext(QuickPicksContext);
