import { z } from 'zod'

export const LyricsAPIResponseModel = z.object({
  lyrics: z.string().optional(),
  lyrics_copyright: z.string().optional(),
  snippet: z.string().optional()
})

export const LyricsSourceEnum = z.enum(['lrclib', 'jiosaavn'])

export const LyricsModel = z.object({
  lyrics: z.string(),
  syncedLyrics: z.string().nullable(),
  copyright: z.string().nullable(),
  snippet: z.string().nullable(),
  source: LyricsSourceEnum.nullable(),
  instrumental: z.boolean().optional(),
  duration: z.number().nullable().optional()
})
