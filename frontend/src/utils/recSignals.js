const API_URL2 = import.meta.env.VITE_API_URL2;

// Fire-and-forget implicit taste telemetry for Spotify-style ranking
// event: "play" | "like" | "unlike" | "skip"
export function sendRecommendationSignal({ event, artists }) {
  if (!event || !API_URL2 || typeof window === "undefined") return;
  const token = localStorage.getItem("token");
  if (!token) return;
  if (!artists || (Array.isArray(artists) && artists.length === 0)) return;

  fetch(`${API_URL2}/api/recommendations/signal`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ event, artists }),
  }).catch(() => {
    // Non-blocking background signal
  });
}
