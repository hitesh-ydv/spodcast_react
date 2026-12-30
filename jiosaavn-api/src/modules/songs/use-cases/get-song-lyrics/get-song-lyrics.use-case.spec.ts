import { LyricsModel } from '#modules/songs/models'
import { GetSongLyricsUseCase } from '#modules/songs/use-cases'
import { HTTPException } from 'hono/http-exception'
import { beforeAll, describe, expect, it } from 'vitest'

describe('GetSongLyrics', () => {
  let getSongLyricsUseCase: GetSongLyricsUseCase

  beforeAll(() => {
    getSongLyricsUseCase = new GetSongLyricsUseCase()
  })

  it('should return lyrics for a song id with lyrics', async () => {
    const lyrics = await getSongLyricsUseCase.execute('aRZbUYD7')

    expect(() => LyricsModel.parse(lyrics)).not.toThrow()
    expect(lyrics.lyrics.length).toBeGreaterThan(0)
  })

  it('should throw 404 error when lyrics are not found', async () => {
    await expect(getSongLyricsUseCase.execute('invalid-id')).rejects.toThrow(HTTPException)
  })
})
