import { userAgents, type Endpoints } from '#common/constants'
import type { ApiContextEnum } from '#common/enums'

type EndpointValue = (typeof Endpoints)[keyof typeof Endpoints]

interface FetchParams {
  endpoint: EndpointValue
  params: Record<string, string | number>
  context?: ApiContextEnum
}

interface FetchResponse<T> {
  data: T
  ok: Response['ok']
}

interface CacheEntry {
  expiresAt: number
  value: FetchResponse<unknown>
}

const MAX_CACHE_ENTRIES = 500
const responseCache = new Map<string, CacheEntry>()
const inFlightRequests = new Map<string, Promise<FetchResponse<unknown>>>()

const ENDPOINT_TTL_MS: Record<string, number> = {
  'lyrics.getLyrics': 24 * 60 * 60 * 1000, // 24h
  'song.getDetails': 30 * 60 * 1000, // 30m
  'content.getAlbumDetails': 30 * 60 * 1000, // 30m
  'artist.getArtistPageDetails': 30 * 60 * 1000, // 30m
  'artist.getArtistMoreSong': 30 * 60 * 1000, // 30m
  'artist.getArtistMoreAlbum': 30 * 60 * 1000, // 30m
  'playlist.getDetails': 20 * 60 * 1000, // 20m
  'webapi.get': 20 * 60 * 1000, // 20m
  'content.getTrending': 15 * 60 * 1000, // 15m
  'webapi.getLaunchData': 10 * 60 * 1000, // 10m
  'content.getBrowseModules': 10 * 60 * 1000, // 10m
  'autocomplete.get': 5 * 60 * 1000, // 5m
  'search.getResults': 5 * 60 * 1000, // 5m
  'search.getAlbumResults': 5 * 60 * 1000, // 5m
  'search.getArtistResults': 5 * 60 * 1000, // 5m
  'search.getPlaylistResults': 5 * 60 * 1000 // 5m
}

const getCacheTtl = (endpointName: string): number => ENDPOINT_TTL_MS[endpointName] ?? 0

const setCacheEntry = (key: string, value: FetchResponse<unknown>, ttlMs: number) => {
  if (ttlMs <= 0) return
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value
    if (oldestKey) responseCache.delete(oldestKey)
  }
  responseCache.set(key, {
    expiresAt: Date.now() + ttlMs,
    value
  })
}

export const useFetch = async <T>({ endpoint, params, context }: FetchParams): Promise<FetchResponse<T>> => {
  const endpointName = endpoint.toString()
  const ctxValue = context || 'web6dot0'
  const url = new URL('https://www.jiosaavn.com/api.php')

  url.searchParams.append('__call', endpointName)
  url.searchParams.append('_format', 'json')
  url.searchParams.append('_marker', '0')
  url.searchParams.append('api_version', '4')
  url.searchParams.append('ctx', ctxValue)

  const sortedKeys = Object.keys(params).sort()
  sortedKeys.forEach((key) => url.searchParams.append(key, String(params[key])))

  const cacheKey = url.toString()
  const ttlMs = getCacheTtl(endpointName)

  if (ttlMs > 0) {
    const cached = responseCache.get(cacheKey)
    if (cached) {
      if (cached.expiresAt > Date.now()) {
        return cached.value as FetchResponse<T>
      }
      responseCache.delete(cacheKey)
    }
  }

  const existing = inFlightRequests.get(cacheKey)
  if (existing) {
    return existing as Promise<FetchResponse<T>>
  }

  const requestPromise = (async () => {
    const randomUserAgent = userAgents[Math.floor(Math.random() * userAgents.length)]
    const response = await fetch(cacheKey, {
      headers: { 'Content-Type': 'application/json', 'User-Agent': randomUserAgent }
    })

    const data = await response.json()
    const result: FetchResponse<unknown> = { data, ok: response.ok }

    if (response.ok && data && (data as { status?: string }).status !== 'failure') {
      setCacheEntry(cacheKey, result, ttlMs)
    }

    return result
  })()

  inFlightRequests.set(cacheKey, requestPromise)

  try {
    return (await requestPromise) as FetchResponse<T>
  } finally {
    inFlightRequests.delete(cacheKey)
  }
}
