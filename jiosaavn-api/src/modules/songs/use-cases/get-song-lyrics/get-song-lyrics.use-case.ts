import { Endpoints } from '#common/constants'
import { useFetch } from '#common/helpers'
import { GetSongByIdUseCase } from '#modules/songs/use-cases/get-song-by-id'
import { HTTPException } from 'hono/http-exception'
import type { IUseCase } from '#common/types'
import type { LyricsAPIResponseModel, LyricsModel } from '#modules/songs/models'
import type { z } from 'zod'

export interface GetSongLyricsArgs {
  songId: string
  title?: string
  artist?: string
  album?: string
  duration?: number
}

interface LrclibTrack {
  id?: number
  trackName?: string
  artistName?: string
  albumName?: string
  duration?: number
  instrumental?: boolean
  plainLyrics?: string | null
  syncedLyrics?: string | null
}

const LRCLIB_BASE = 'https://lrclib.net/api'
const LRCLIB_TIMEOUT_MS = 3500
const DURATION_TOLERANCE_SEC = 3

const decodeEntities = (value = ''): string =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')

const cleanTrackTitle = (raw = ''): string =>
  decodeEntities(raw)
    .replace(/\s*\(From\s+[^)]+\)/gi, '')
    .replace(/\s*\((?:Original\s+)?Motion\s+Picture\s+Soundtrack\)/gi, '')
    .replace(/\s*\[[^\]]+\]/g, '')
    .replace(/\s+-\s+(?:Single|EP)$/i, '')
    .trim()

const cleanArtistName = (raw = ''): string =>
  decodeEntities(raw)
    .split(',')[0]
    .trim()

const stripLrcTimestamps = (lrc = ''): string =>
  lrc
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\])+\s*/, '').trim())
    .filter((line) => line && !/^\[(?:ar|ti|al|by|offset|length|re|ve):/i.test(line))
    .join('\n')

const isDurationMatch = (candidateDuration: number | undefined, targetDuration?: number): boolean => {
  if (!targetDuration || !Number.isFinite(targetDuration) || targetDuration <= 0) return true
  if (typeof candidateDuration !== 'number' || !Number.isFinite(candidateDuration)) return false
  return Math.abs(candidateDuration - targetDuration) <= DURATION_TOLERANCE_SEC
}

const fetchJsonWithTimeout = async <T>(url: string): Promise<T | null> => {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), LRCLIB_TIMEOUT_MS)

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Spodcast/1.0 (https://spodcast.me)'
      },
      signal: controller.signal
    })

    if (!response.ok) return null
    return (await response.json()) as T
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}

const fetchLrclibLyrics = async (meta: {
  title?: string
  artist?: string
  duration?: number
}): Promise<LrclibTrack | null> => {
  const title = cleanTrackTitle(meta.title)
  const artist = cleanArtistName(meta.artist)

  if (!title) return null

  const getParams = new URLSearchParams({ track_name: title })
  if (artist) getParams.set('artist_name', artist)
  if (meta.duration && meta.duration > 0) getParams.set('duration', String(Math.round(meta.duration)))

  const exact = await fetchJsonWithTimeout<LrclibTrack>(`${LRCLIB_BASE}/get?${getParams.toString()}`)
  if (exact?.syncedLyrics && isDurationMatch(exact.duration, meta.duration)) {
    return exact
  }

  const searchParams = new URLSearchParams({ track_name: title })
  if (artist) searchParams.set('artist_name', artist)

  const candidates = await fetchJsonWithTimeout<LrclibTrack[]>(`${LRCLIB_BASE}/search?${searchParams.toString()}`)
  if (!Array.isArray(candidates) || !candidates.length) {
    return exact?.plainLyrics || exact?.instrumental ? exact : null
  }

  const targetDur = meta.duration && meta.duration > 0 ? meta.duration : null

  const syncedMatches = candidates
    .filter((item) => item.syncedLyrics && isDurationMatch(item.duration, targetDur ?? undefined))
    .sort((a, b) => {
      if (!targetDur) return 0
      return Math.abs((a.duration ?? 0) - targetDur) - Math.abs((b.duration ?? 0) - targetDur)
    })

  if (syncedMatches[0]) {
    return syncedMatches[0]
  }

  if (exact?.plainLyrics || exact?.instrumental) {
    return exact
  }

  const plainMatch = candidates.find(
    (item) => (item.plainLyrics || item.instrumental) && isDurationMatch(item.duration, targetDur ?? undefined)
  )

  return plainMatch || null
}

export class GetSongLyricsUseCase implements IUseCase<GetSongLyricsArgs, z.infer<typeof LyricsModel>> {
  private readonly getSongByIdUseCase: GetSongByIdUseCase

  constructor() {
    this.getSongByIdUseCase = new GetSongByIdUseCase()
  }

  private async resolveMetadata(args: GetSongLyricsArgs) {
    if (args.title) {
      return {
        title: args.title,
        artist: args.artist,
        duration: args.duration
      }
    }

    try {
      const songs = await this.getSongByIdUseCase.execute({ songIds: args.songId })
      const song = songs[0]
      if (!song) return {}

      const primaryArtist = song.artists?.primary?.[0]?.name || song.artists?.all?.[0]?.name || ''

      return {
        title: song.name,
        artist: primaryArtist,
        duration: song.duration ?? undefined
      }
    } catch {
      return {}
    }
  }

  async execute(args: GetSongLyricsArgs): Promise<z.infer<typeof LyricsModel>> {
    const jiosaavnPromise = useFetch<z.infer<typeof LyricsAPIResponseModel>>({
      endpoint: Endpoints.songs.lyrics,
      params: {
        lyrics_id: args.songId
      }
    }).catch(() => null)

    const lrclibPromise = this.resolveMetadata(args)
      .then((meta) => fetchLrclibLyrics(meta))
      .catch(() => null)

    const [jiosaavnRes, lrclib] = await Promise.all([jiosaavnPromise, lrclibPromise])
    const saavnData = jiosaavnRes?.ok ? jiosaavnRes.data : null
    const saavnLyrics = saavnData?.lyrics || ''

    if (lrclib?.syncedLyrics) {
      return {
        lyrics: saavnLyrics || lrclib.plainLyrics || stripLrcTimestamps(lrclib.syncedLyrics),
        syncedLyrics: lrclib.syncedLyrics,
        copyright: saavnData?.lyrics_copyright || null,
        snippet: saavnData?.snippet || null,
        source: 'lrclib',
        instrumental: Boolean(lrclib.instrumental),
        duration: typeof lrclib.duration === 'number' ? lrclib.duration : null
      }
    }

    if (saavnLyrics) {
      return {
        lyrics: saavnLyrics,
        syncedLyrics: null,
        copyright: saavnData?.lyrics_copyright || null,
        snippet: saavnData?.snippet || null,
        source: 'jiosaavn',
        instrumental: false,
        duration: args.duration ?? null
      }
    }

    if (lrclib?.plainLyrics || lrclib?.instrumental) {
      return {
        lyrics: lrclib.plainLyrics || '',
        syncedLyrics: null,
        copyright: null,
        snippet: null,
        source: 'lrclib',
        instrumental: Boolean(lrclib.instrumental),
        duration: typeof lrclib.duration === 'number' ? lrclib.duration : null
      }
    }

    throw new HTTPException(404, { message: 'lyrics not found' })
  }
}
