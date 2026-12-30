import {
  createBlend,
  deleteBlend,
  getBlendByCode,
  getUserTasteSongs,
  joinBlend,
  listUserBlends,
} from "../repositories/blend.repository.js";
import { cleanString } from "../utils/response.js";

const CODE_REGEX = /^[A-Z0-9]{4,16}$/;

function extractArtistNames(rawArtists) {
  if (!rawArtists) return [];
  if (Array.isArray(rawArtists)) {
    return rawArtists
      .map((a) => (typeof a === "string" ? a : a?.name || ""))
      .map((s) => s.trim())
      .filter(Boolean);
  }
  const str = String(rawArtists).trim();
  if (!str) return [];
  if (str.startsWith("[") || str.startsWith("{")) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) return extractArtistNames(parsed);
      if (Array.isArray(parsed?.primary)) return extractArtistNames(parsed.primary);
    } catch {
      // fall through to comma split
    }
  }
  return str
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildArtistFreq(songs) {
  const counts = new Map();
  const display = new Map();

  for (const song of songs) {
    const names = extractArtistNames(song.artists);
    const seenInSong = new Set();
    for (const rawName of names) {
      const key = rawName.toLowerCase();
      if (!key || key === "unknown artist" || key === "various artists" || seenInSong.has(key)) {
        continue;
      }
      seenInSong.add(key);
      counts.set(key, (counts.get(key) || 0) + 1);
      if (!display.has(key)) display.set(key, rawName);
    }
  }

  return { counts, display };
}

function computeBlendMatch(creatorSongs, partnerSongs) {
  if (!creatorSongs.length && !partnerSongs.length) {
    return {
      matchScore: null,
      sharedSongsCount: 0,
      sharedArtists: [],
      creatorUniqueArtists: [],
      partnerUniqueArtists: [],
      songs: [],
    };
  }

  const creatorMap = new Map(creatorSongs.map((s) => [s.id, s]));
  const partnerMap = new Map(partnerSongs.map((s) => [s.id, s]));

  const sharedSongs = [];
  for (const [id, song] of creatorMap.entries()) {
    if (partnerMap.has(id)) {
      sharedSongs.push({ ...song, addedBy: "both" });
    }
  }

  const freqA = buildArtistFreq(creatorSongs);
  const freqB = buildArtistFreq(partnerSongs);

  const sharedArtistEntries = [];
  for (const [key, countA] of freqA.counts.entries()) {
    if (freqB.counts.has(key)) {
      sharedArtistEntries.push({
        name: freqA.display.get(key),
        score: countA + freqB.counts.get(key),
      });
    }
  }
  sharedArtistEntries.sort((a, b) => b.score - a.score);
  const sharedArtists = sharedArtistEntries.slice(0, 8).map((e) => e.name);

  const topUnique = (freqOwn, freqOther) =>
    [...freqOwn.counts.entries()]
      .filter(([key]) => !freqOther.counts.has(key))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([key]) => freqOwn.display.get(key));

  const creatorUniqueArtists = topUnique(freqA, freqB);
  const partnerUniqueArtists = topUnique(freqB, freqA);

  // Friendly, grounded Spotify-like percentage score
  const totalUniqueSongs = new Set([...creatorMap.keys(), ...partnerMap.keys()]).size;
  const totalUniqueArtists = new Set([
    ...freqA.counts.keys(),
    ...freqB.counts.keys(),
  ]).size;

  const songOverlap = totalUniqueSongs > 0 ? sharedSongs.length / totalUniqueSongs : 0;
  const artistOverlap =
    totalUniqueArtists > 0 ? sharedArtistEntries.length / totalUniqueArtists : 0;

  let matchScore = null;
  if (creatorSongs.length > 0 && partnerSongs.length > 0) {
    // Weighted blend of artist overlap (stronger signal) + exact song overlap
    const rawScore = 38 + artistOverlap * 95 + songOverlap * 75;
    matchScore = Math.max(38, Math.min(99, Math.round(rawScore)));
  }

  // Interleave 50/50 playlist with shared songs highlighted near top
  const usedIds = new Set(sharedSongs.map((s) => s.id));
  const onlyA = creatorSongs.filter((s) => !usedIds.has(s.id));
  const onlyB = partnerSongs.filter((s) => !usedIds.has(s.id));

  const mix = [...sharedSongs.slice(0, 12)];
  const maxLen = Math.max(onlyA.length, onlyB.length);
  for (let i = 0; i < maxLen && mix.length < 40; i++) {
    if (onlyA[i]) {
      mix.push({ ...onlyA[i], addedBy: "creator" });
    }
    if (onlyB[i] && mix.length < 40) {
      mix.push({ ...onlyB[i], addedBy: "partner" });
    }
  }

  return {
    matchScore,
    sharedSongsCount: sharedSongs.length,
    sharedArtists,
    creatorUniqueArtists,
    partnerUniqueArtists,
    songs: mix,
  };
}

function sanitizeBlendResponse(blend, currentUserId, extra = {}) {
  const isCreator = blend.creatorId === currentUserId;
  const isPartner = blend.partnerId === currentUserId;
  return {
    code: blend.code,
    status: blend.status,
    createdAt: blend.createdAt,
    joinedAt: blend.joinedAt,
    creator: blend.creator,
    partner: blend.partner,
    isMember: isCreator || isPartner,
    role: isCreator ? "creator" : isPartner ? "partner" : "guest",
    ...extra,
  };
}

export const getMyBlends = async (c) => {
  try {
    const user = c.get("user");
    const blends = await listUserBlends(c.env.music_db, user.id);
    c.header("Cache-Control", "no-store");
    return c.json({
      success: true,
      data: blends.map((b) => sanitizeBlendResponse(b, user.id)),
    });
  } catch (err) {
    console.error("getMyBlends error:", err);
    return c.json({ success: false, message: "Failed to load blends" }, 500);
  }
};

export const createNewBlend = async (c) => {
  try {
    const user = c.get("user");
    const blend = await createBlend(c.env.music_db, user.id);
    return c.json(
      { success: true, data: sanitizeBlendResponse(blend, user.id) },
      201
    );
  } catch (err) {
    console.error("createNewBlend error:", err);
    return c.json({ success: false, message: "Failed to create blend" }, 500);
  }
};

export const getBlendDetail = async (c) => {
  const code = cleanString(c.req.param("code"), 16).toUpperCase();
  if (!CODE_REGEX.test(code)) {
    return c.json({ success: false, message: "Invalid blend code" }, 400);
  }

  try {
    const user = c.get("user");
    const blend = await getBlendByCode(c.env.music_db, code);
    if (!blend) {
      return c.json({ success: false, message: "Blend not found" }, 404);
    }

    c.header("Cache-Control", "no-store");

    if (blend.status === "pending" || !blend.partnerId) {
      return c.json({
        success: true,
        data: sanitizeBlendResponse(blend, user.id, {
          matchScore: null,
          sharedSongsCount: 0,
          sharedArtists: [],
          creatorUniqueArtists: [],
          partnerUniqueArtists: [],
          songs: [],
        }),
      });
    }

    // Only members can view the computed playlist/match
    if (blend.creatorId !== user.id && blend.partnerId !== user.id) {
      return c.json(
        { success: false, message: "This Blend is already full" },
        403
      );
    }

    const [creatorSongs, partnerSongs] = await Promise.all([
      getUserTasteSongs(c.env.music_db, blend.creatorId, 60),
      getUserTasteSongs(c.env.music_db, blend.partnerId, 60),
    ]);

    const match = computeBlendMatch(creatorSongs, partnerSongs);
    return c.json({
      success: true,
      data: sanitizeBlendResponse(blend, user.id, match),
    });
  } catch (err) {
    console.error("getBlendDetail error:", err);
    return c.json({ success: false, message: "Failed to load blend" }, 500);
  }
};

export const joinExistingBlend = async (c) => {
  const code = cleanString(c.req.param("code"), 16).toUpperCase();
  if (!CODE_REGEX.test(code)) {
    return c.json({ success: false, message: "Invalid blend code" }, 400);
  }

  try {
    const user = c.get("user");
    const existing = await getBlendByCode(c.env.music_db, code);
    if (!existing) {
      return c.json({ success: false, message: "Blend invite not found" }, 404);
    }

    if (existing.creatorId === user.id || existing.partnerId === user.id) {
      return c.json({
        success: true,
        data: sanitizeBlendResponse(existing, user.id),
      });
    }

    if (existing.partnerId) {
      return c.json(
        { success: false, message: "This Blend invite has already been used" },
        409
      );
    }

    const updated = await joinBlend(c.env.music_db, code, user.id);
    return c.json({
      success: true,
      data: sanitizeBlendResponse(updated, user.id),
    });
  } catch (err) {
    console.error("joinExistingBlend error:", err);
    return c.json({ success: false, message: "Failed to join blend" }, 500);
  }
};

export const removeBlend = async (c) => {
  const code = cleanString(c.req.param("code"), 16).toUpperCase();
  if (!CODE_REGEX.test(code)) {
    return c.json({ success: false, message: "Invalid blend code" }, 400);
  }

  try {
    const user = c.get("user");
    const existing = await getBlendByCode(c.env.music_db, code);
    if (!existing) {
      return c.json({ success: false, message: "Blend not found" }, 404);
    }
    if (existing.creatorId !== user.id && existing.partnerId !== user.id) {
      return c.json({ success: false, message: "Forbidden" }, 403);
    }

    await deleteBlend(c.env.music_db, code, user.id);
    return c.json({ success: true });
  } catch (err) {
    console.error("removeBlend error:", err);
    return c.json({ success: false, message: "Failed to delete blend" }, 500);
  }
};
