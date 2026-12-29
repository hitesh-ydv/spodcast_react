import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useLoading } from "@/context/LoadingContext";
import { notify } from "@/utils/toast";

const RecentContext = createContext();
const API_URL = import.meta.env.VITE_API_URL2;

export const RecentProvider = ({ children }) => {
  const [recentPlayed, setRecentPlayed] = useState([]);
  const [loading, setLoading] = useState(true);
  const { startLoading, finishLoading } = useLoading();

  const fetchRecent = useCallback(async () => {
    try {
      const token = localStorage.getItem("token");
      if (!token) {
        setLoading(false);
        return;
      }

      const res = await fetch(`${API_URL}/api/recent`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json();
      if (data?.success && Array.isArray(data.data)) {
        setRecentPlayed(data.data);
      }
    } catch {
      // Keep previous list on transient network error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecent();
  }, [fetchRecent]);

  const saveToRecent = useCallback(async (item) => {
    if (!item?.id) return;

    const recentItem = {
      itemType: item.type || "song",
      itemId: String(item.id),
      title: item.name || item.title || "",
      artists: JSON.stringify(
        Array.isArray(item.artists)
          ? item.artists
          : item.artists?.primary || []
      ),
      image: item.image || "",
    };

    setRecentPlayed((prev) => {
      const filtered = prev.filter((i) => {
        const id = String(i.itemId || i.item_id);
        const type = i.itemType || i.item_type;
        return !(id === recentItem.itemId && type === recentItem.itemType);
      });
      return [recentItem, ...filtered].slice(0, 12);
    });

    try {
      const token = localStorage.getItem("token");
      if (!token) return;
      await fetch(`${API_URL}/api/recent`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(recentItem),
      });
    } catch {
      // Non-critical background sync
    }
  }, []);

  const removeRecent = useCallback(
    async (itemType, itemId) => {
      const prevSnapshot = recentPlayed;
      try {
        startLoading();
        const token = localStorage.getItem("token");
        if (!token) return;

        setRecentPlayed((prev) =>
          prev.filter((i) => {
            const type = i.itemType || i.item_type;
            const id = String(i.itemId || i.item_id);
            return !(type === itemType && id === String(itemId));
          })
        );

        const res = await fetch(
          `${API_URL}/api/recent/${itemType}/${itemId}`,
          {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          }
        );

        if (!res.ok) {
          throw new Error("Delete failed");
        }

        notify.success("Removed from Recents", { id: "recent-item" });
      } catch {
        setRecentPlayed(prevSnapshot);
        notify.error("Couldn't remove item", { id: "recent-item" });
      } finally {
        finishLoading();
      }
    },
    [recentPlayed, startLoading, finishLoading]
  );

  const clearRecent = useCallback(async () => {
    try {
      startLoading();
      const token = localStorage.getItem("token");
      if (!token) return;

      const res = await fetch(`${API_URL}/api/recent`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.ok) {
        setRecentPlayed([]);
        notify.success("History cleared", { id: "recent-clear" });
      }
    } catch {
      notify.error("Couldn't clear history", { id: "recent-clear" });
    } finally {
      finishLoading();
    }
  }, [startLoading, finishLoading]);

  const clearRecentPlayed = useCallback(() => {
    setRecentPlayed([]);
  }, []);

  const value = useMemo(
    () => ({
      recentPlayed,
      loading,
      fetchRecent,
      saveToRecent,
      removeRecent,
      clearRecent,
      clearRecentPlayed,
    }),
    [
      recentPlayed,
      loading,
      fetchRecent,
      saveToRecent,
      removeRecent,
      clearRecent,
      clearRecentPlayed,
    ]
  );

  return (
    <RecentContext.Provider value={value}>{children}</RecentContext.Provider>
  );
};

export const useRecent = () => useContext(RecentContext);
