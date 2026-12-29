import fallbackImg from "@/assets/playlist_cover.jpg";

export function getImageUrl(image, preferred = 2) {
  if (!image) return fallbackImg;
  if (typeof image === "string") {
    return image.includes("150x150")
      ? image.replace("150x150", "500x500")
      : image;
  }
  if (Array.isArray(image)) {
    return (
      image[preferred]?.url ||
      image[image.length - 1]?.url ||
      image[0]?.url ||
      fallbackImg
    );
  }
  return image.url || fallbackImg;
}

export function getSongId(song) {
  if (!song) return "";
  return String(song.song_id || song.item_id || song.itemId || song.id || "");
}

export function getSongTitle(song) {
  return song?.name || song?.title || "Untitled";
}

export function getArtistList(item) {
  if (!item) return [];

  if (Array.isArray(item?.artists?.primary)) return item.artists.primary;
  if (Array.isArray(item?.artists?.all)) return item.artists.all;
  if (Array.isArray(item?.more_info?.artistMap?.artists)) {
    return item.more_info.artistMap.artists;
  }
  if (Array.isArray(item?.artists)) return item.artists;

  if (typeof item?.artists === "string" && item.artists.trim()) {
    try {
      const parsed = JSON.parse(item.artists);
      if (Array.isArray(parsed)) return parsed;
      if (Array.isArray(parsed?.primary)) return parsed.primary;
    } catch {
      return item.artists
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean)
        .map((name) => ({ name }));
    }
  }

  if (item?.primaryArtists) {
    return [{ name: item.primaryArtists }];
  }
  if (item?.subtitle) {
    return [{ name: item.subtitle }];
  }
  if (item?.more_info?.firstname) {
    return [{ name: item.more_info.firstname }];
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
