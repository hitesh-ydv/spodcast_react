import { SongModel } from '#modules/songs/models'
import { TrendingController } from '#modules/trending/controllers'
import { beforeAll, describe, expect, it } from 'vitest'
import type { z } from 'zod'

describe('TrendingController', () => {
  let trendingController: TrendingController

  beforeAll(() => {
    trendingController = new TrendingController()
    trendingController.initRoutes()
  })

  it('retrieves trending hindi songs', async () => {
    const response = await trendingController.controller.request('/trending?type=song&language=hindi&limit=5')
    const { success, data } = (await response.json()) as { success: boolean; data: z.infer<typeof SongModel>[] }

    expect(response.status).toBe(200)
    expect(success).toBe(true)
    expect(data.length).toBeGreaterThan(0)
    expect(data.length).toBeLessThanOrEqual(5)
    expect(() => SongModel.parse(data[0])).not.toThrow()
  })
})
