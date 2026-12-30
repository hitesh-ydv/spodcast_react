import api from "@/api/api";
import { getArtistList, getSongTitle } from "@/utils/media";

const LRC_TIMESTAMP_RE = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const LRC_OFFSET_RE = /^\[offset:\s*([+-]?\d+)\s*\]$/i;
const LRC_META_RE = /^\[(?:ar|ti|al|by|length|re|ve):/i;

export function decodeHtmlEntities(value = "") {
  return String(value)
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export function splitPlainLyrics(plain = "") {
  if (!plain) return [];
  return String(plain)
    .split(/<br\s*\/?>|\r?\n/i)
    .map((line) => decodeHtmlEntities(line).trim())
    .filter(Boolean);
}

export function parseLrc(syncedLyrics = "") {
  if (!syncedLyrics) return [];

  let offsetSec = 0;
  const parsed = [];

  for (const rawLine of String(syncedLyrics).split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const offsetMatch = trimmed.match(LRC_OFFSET_RE);
    if (offsetMatch) {
      offsetSec = Number(offsetMatch[1]) / 1000;
      continue;
    }

    if (LRC_META_RE.test(trimmed)) continue;

    const timestamps = [];
    LRC_TIMESTAMP_RE.lastIndex = 0;
    let match;
    while ((match = LRC_TIMESTAMP_RE.exec(trimmed)) !== null) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fractionRaw = match[3] || "0";
      const fraction =
        fractionRaw.length === 3
          ? Number(fractionRaw) / 1000
          : fractionRaw.length === 2
          ? Number(fractionRaw) / 100
          : Number(fractionRaw) / 10;
      timestamps.push(minutes * 60 + seconds + fraction);
    }

    if (!timestamps.length) continue;

    const text = decodeHtmlEntities(
      trimmed.replace(LRC_TIMESTAMP_RE, "").trim()
    );

    if (!text) continue;

    for (const time of timestamps) {
      parsed.push({
        time: Math.max(0, time + offsetSec),
        text,
      });
    }
  }

  parsed.sort((a, b) => a.time - b.time);
  return parsed;
}

export function findActiveLyricIndex(lines, currentTime) {
  if (!Array.isArray(lines) || !lines.length || currentTime < 0) return -1;

  let low = 0;
  let high = lines.length - 1;
  let result = -1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lines[mid].time <= currentTime) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result;
}

export function buildLyricsQueryParams(track) {
  if (!track) return undefined;
  const params = {};
  const title = getSongTitle(track);
  const artists = getArtistList(track);
  const primaryArtist = artists?.[0]?.name || "";
  const duration = Number(track?.duration);

  if (title) params.title = decodeHtmlEntities(title);
  if (primaryArtist) params.artist = decodeHtmlEntities(primaryArtist);
  if (track?.album?.name) params.album = decodeHtmlEntities(track.album.name);
  if (Number.isFinite(duration) && duration > 0) {
    params.duration = Math.round(duration);
  }

  return Object.keys(params).length > 0 ? params : undefined;
}

export async function fetchSongLyrics(songId, track, signal) {
  const params = buildLyricsQueryParams(track);
  const { data } = await api.get(`/api/songs/${songId}/lyrics`, {
    params,
    signal,
  });

  const payload = data?.data;
  if (typeof payload === "string") {
    return {
      lyrics: payload,
      syncedLyrics: null,
      copyright: null,
      snippet: null,
      source: "jiosaavn",
      instrumental: false,
      duration: null,
    };
  }

  return {
    lyrics: payload?.lyrics || "",
    syncedLyrics: payload?.syncedLyrics || null,
    copyright: payload?.copyright || null,
    snippet: payload?.snippet || null,
    source: payload?.source || null,
    instrumental: Boolean(payload?.instrumental),
    duration: typeof payload?.duration === "number" ? payload.duration : null,
  };
}
