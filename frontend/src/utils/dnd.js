export const SPODCAST_DND_MIME = "application/x-spodcast-item";
const DRAG_EVENT = "spodcast:drag";

let activeDragItem = null;

export function getActiveDragItem() {
  return activeDragItem;
}

export function subscribeSpodcastDrag(listener) {
  if (typeof window === "undefined") return () => {};
  const handler = (e) => listener(e.detail || null);
  window.addEventListener(DRAG_EVENT, handler);
  return () => window.removeEventListener(DRAG_EVENT, handler);
}

function emitDrag(item) {
  activeDragItem = item;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(DRAG_EVENT, { detail: item }));
  }
}

export function buildDragPayload(raw, fallbackType) {
  if (!raw) return null;
  const type = String(fallbackType || raw.type || raw.itemType || "").toLowerCase();
  if (!["song", "album", "playlist", "artist"].includes(type)) return null;

  const id = String(raw.song_id || raw.item_id || raw.itemId || raw.id || "");
  if (!id) return null;

  return {
    id,
    type,
    name: raw.name || raw.title || "Untitled",
    title: raw.title || raw.name || "Untitled",
    image: raw.image,
    artists: raw.artists,
    primaryArtists: raw.primaryArtists,
    subtitle: raw.subtitle,
  };
}

export function startSpodcastDrag(e, raw, fallbackType) {
  const payload = buildDragPayload(raw, fallbackType);
  if (!payload) return null;

  try {
    e.dataTransfer.setData(SPODCAST_DND_MIME, JSON.stringify(payload));
    e.dataTransfer.setData("text/plain", payload.title);
    e.dataTransfer.effectAllowed = "copy";
  } catch {
    // ignore browser restrictions
  }

  emitDrag(payload);
  return payload;
}

export function endSpodcastDrag() {
  emitDrag(null);
}

export function readSpodcastDrop(e) {
  try {
    const raw = e.dataTransfer?.getData(SPODCAST_DND_MIME);
    if (raw) return JSON.parse(raw);
  } catch {
    // fallback to in-memory payload
  }
  return activeDragItem;
}
