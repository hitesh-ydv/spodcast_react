import { LyricsModel } from '#modules/songs/models'
import { GetSongLyricsUseCase } from '#modules/songs/use-cases'
import { HTTPException } from 'hono/http-exception'
import { beforeAll, describe, expect, it } from 'vitest'

describe('GetSongLyrics', () => {
  let getSongLyricsUseCase: GetSongLyricsUseCase

  beforeAll(() => {
    getSongLyricsUseCase = new GetSongLyricsUseCase()
  })

  it('should return synced lyrics for a song id with metadata', async () => {
    const lyrics = await getSongLyricsUseCase.execute({
      songId: 'aRZbUYD7',
      title: 'Tum Hi Ho',
      artist: 'Arijit Singh',
      duration: 262
    })

    expect(() => LyricsModel.parse(lyrics)).not.toThrow()
    expect(lyrics.lyrics.length).toBeGreaterThan(0)
    expect(lyrics.syncedLyrics).toBeTruthy()
    expect(lyrics.source).toBe('lrclib')
  })

  it('should resolve metadata automatically when only songId is passed', async () => {
    const lyrics = await getSongLyricsUseCase.execute({ songId: 'aRZbUYD7' })

    expect(() => LyricsModel.parse(lyrics)).not.toThrow()
    expect(lyrics.lyrics.length).toBeGreaterThan(0)
  })

  it('should throw 404 error when lyrics are not found', async () => {
    await expect(getSongLyricsUseCase.execute({ songId: 'invalid-id' })).rejects.toThrow(HTTPException)
  })
})
