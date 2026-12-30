import fallbackImg from "@/assets/playlist_cover.jpg";
import defaultArtistImg from "@/assets/default-artist.jpg";
import { decodeHtmlString } from "./decodeHtml";

const DEFAULT_ARTIST_PLACEHOLDER_RE =
  /artist-default(?:-[a-z0-9]+)?\.(?:png|jpe?g|webp)|\/_i\/3\.0\/artist-default/i;

function resolveImageCandidate(url) {
  if (!url || typeof url !== "string") return "";
  if (DEFAULT_ARTIST_PLACEHOLDER_RE.test(url)) return defaultArtistImg;
  return url.includes("150x150") ? url.replace("150x150", "500x500") : url;
}

export function getImageUrl(image, preferred = 2) {
  if (!image) return fallbackImg;
  if (typeof image === "string") {
    return resolveImageCandidate(image) || fallbackImg;
  }
  if (Array.isArray(image)) {
    const raw =
      image[preferred]?.url ||
      image[image.length - 1]?.url ||
      image[0]?.url ||
      "";
    return resolveImageCandidate(raw) || fallbackImg;
  }
  return resolveImageCandidate(image.url) || fallbackImg;
}

export function getSongId(song) {
  if (!song) return "";
  return String(song.song_id || song.item_id || song.itemId || song.id || "");
}

export function getSongTitle(song) {
  return decodeHtmlString(song?.name || song?.title || "Untitled");
}

function normalizeArtistEntry(entry) {
  if (typeof entry === "string") {
    return { name: decodeHtmlString(entry) };
  }
  if (entry && typeof entry === "object") {
    return entry.name
      ? { ...entry, name: decodeHtmlString(entry.name) }
      : entry;
  }
  return entry;
}

export function getArtistList(item) {
  if (!item) return [];

  if (Array.isArray(item?.artists?.primary)) {
    return item.artists.primary.map(normalizeArtistEntry);
  }
  if (Array.isArray(item?.artists?.all)) {
    return item.artists.all.map(normalizeArtistEntry);
  }
  if (Array.isArray(item?.more_info?.artistMap?.artists)) {
    return item.more_info.artistMap.artists.map(normalizeArtistEntry);
  }
  if (Array.isArray(item?.artists)) {
    return item.artists.map(normalizeArtistEntry);
  }

  if (typeof item?.artists === "string" && item.artists.trim()) {
    try {
      const parsed = JSON.parse(item.artists);
      if (Array.isArray(parsed)) return parsed.map(normalizeArtistEntry);
      if (Array.isArray(parsed?.primary)) {
        return parsed.primary.map(normalizeArtistEntry);
      }
    } catch {
      return item.artists
        .split(",")
        .map((name) => decodeHtmlString(name.trim()))
        .filter(Boolean)
        .map((name) => ({ name }));
    }
  }

  if (item?.primaryArtists) {
    return [{ name: decodeHtmlString(item.primaryArtists) }];
  }
  if (item?.subtitle) {
    return [{ name: decodeHtmlString(item.subtitle) }];
  }
  if (item?.more_info?.firstname) {
    return [{ name: decodeHtmlString(item.more_info.firstname) }];
  }
  return [];
}

export function getArtistNames(item) {
  const list = getArtistList(item);
  if (list.length === 0) return "Unknown Artist";
  return list
    .map((a) => (typeof a === "string" ? a : a?.name))
    .filter(Boolean)
    .join(", ");
}

export function formatDuration(seconds) {
  const num = Number(seconds);
  if (!Number.isFinite(num) || num < 0) return "0:00";
  const mins = Math.floor(num / 60);
  const secs = Math.floor(num % 60)
    .toString()
    .padStart(2, "0");
  return `${mins}:${secs}`;
}

export function formatCount(num) {
  const parsed = Number(num);
  if (!Number.isFinite(parsed) || parsed <= 0) return "0";
  if (parsed >= 1_000_000) {
    return `${(parsed / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (parsed >= 1_000) {
    return `${(parsed / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  }
  return parsed.toLocaleString();
}
