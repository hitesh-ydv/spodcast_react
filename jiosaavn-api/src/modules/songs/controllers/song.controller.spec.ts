import { SongController } from '#modules/index'
import { LyricsModel, SongModel } from '#modules/songs/models'
import { beforeAll, describe, expect, it } from 'vitest'
import type { z } from 'zod'

describe('SongController', () => {
  let searchController: SongController

  beforeAll(() => {
    searchController = new SongController()
    searchController.initRoutes()
  })

  it('retrieve songs by link', async () => {
    const response = await searchController.controller.request(
      '/songs?link=https://www.jiosaavn.com/song/houdini/OgwhbhtDRwM'
    )

    const { data } = (await response.json()) as { data: z.infer<typeof SongModel>[] }
    expect(() => SongModel.parse(data[0])).not.toThrow()
  })

  it('retrieve song by ID', async () => {
    const response = await searchController.controller.request('/songs/3IoDK8qI')

    const { data } = (await response.json()) as { data: z.infer<typeof SongModel>[] }
    expect(() => SongModel.parse(data[0])).not.toThrow()
  })

  it('retrieve song lyrics by ID', async () => {
    const response = await searchController.controller.request('/songs/aRZbUYD7/lyrics')

    const { success, data } = (await response.json()) as { success: boolean; data: z.infer<typeof LyricsModel> }
    expect(response.status).toBe(200)
    expect(success).toBe(true)
    expect(() => LyricsModel.parse(data)).not.toThrow()
  })

  // it('retrieve song suggestions', async () => {
  //   const response = await searchController.controller.request('/songs/yDeAS8Eh/suggestions?limit=5')
  //   const suggestions = await response.json()
  //   expect(suggestions).toMatchSnapshot()
  // })
})
