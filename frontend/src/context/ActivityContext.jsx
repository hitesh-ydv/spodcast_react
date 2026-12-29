import { createContext, useCallback, useContext, useMemo } from "react";
import { useSettings } from "@/context/SettingsContext";

const API_URL2 = import.meta.env.VITE_API_URL2;
const ActivityContext = createContext();

export const ActivityProvider = ({ children }) => {
  const { activityItems, setActivityItems, bootstrapUserData } = useSettings();

  const recordActivity = useCallback(
    async (item) => {
      const id = String(item?.id || "").trim();
      const type = String(item?.type || "").toLowerCase();
      if (!id || !type) return;

      const now = Date.now();
      setActivityItems((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const idx = list.findIndex((a) => String(a.id) === id && a.type === type);
        if (idx !== -1) {
          const next = [...list];
          next[idx] = {
            ...next[idx],
            title: item.title || item.name || next[idx].title || "",
            image: item.image || next[idx].image || "",
            playCount: (Number(next[idx].playCount) || 1) + 1,
            lastPlayed: now,
          };
          return next;
        }
        return [
          {
            id,
            type,
            title: item.title || item.name || "",
            image: item.image || "",
            playCount: 1,
            lastPlayed: now,
          },
          ...list,
        ].slice(0, 40);
      });

      const token = localStorage.getItem("token");
      if (!token) return;
      try {
        await fetch(`${API_URL2}/api/user-data/activity`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            id,
            type,
            title: item.title || item.name || "",
            image: item.image || "",
          }),
        });
      } catch {
        // Non-blocking sync
      }
    },
    [setActivityItems]
  );

  const topActivity = useMemo(() => {
    const list = Array.isArray(activityItems) ? activityItems : [];
    const qualified = list.filter(
      (item) =>
        ["song", "album", "playlist", "artist"].includes(item.type) &&
        (Number(item.playCount) || 0) >= 3
    );
    const liked = list.find((item) => item.type === "liked");

    if (qualified.length === 0) return [];
    const sorted = [...qualified].sort(
      (a, b) => (Number(a.lastPlayed) || 0) - (Number(b.lastPlayed) || 0)
    );

    const result = liked ? [liked, ...sorted].slice(0, 8) : sorted.slice(0, 8);
    if (result.length < 2) return [];

    const count =
      result.length >= 8 ? 8 : result.length >= 6 ? 6 : result.length >= 4 ? 4 : 2;
    return result.slice(0, count);
  }, [activityItems]);

  const value = useMemo(
    () => ({
      activity: activityItems,
      topActivity,
      recordActivity,
      refreshActivity: bootstrapUserData,
    }),
    [activityItems, topActivity, recordActivity, bootstrapUserData]
  );

  return (
    <ActivityContext.Provider value={value}>
      {children}
    </ActivityContext.Provider>
  );
};

export const useActivity = () => useContext(ActivityContext);
