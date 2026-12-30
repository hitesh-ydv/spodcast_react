import { createRoute, OpenAPIHono } from '@hono/zod-openapi'
import { Endpoints } from '#common/constants'
import { ApiContextEnum } from '#common/enums'
import { useFetch } from '#common/helpers'
import { createSongPayload } from '#modules/songs/helpers'
import { SongModel } from '#modules/songs/models'
import { z } from 'zod'
import type { Routes } from '#common/types'
import type { SongAPIResponseModel } from '#modules/songs/models'

const TrendingTypeSchema = z.enum(['song', 'album', 'playlist']).default('song')

export class TrendingController implements Routes {
  public controller: OpenAPIHono

  constructor() {
    this.controller = new OpenAPIHono()
  }

  public initRoutes() {
    this.controller.openapi(
      createRoute({
        method: 'get',
        path: '/trending',
        tags: ['Trending'],
        summary: 'Retrieve trending songs, albums, or playlists by language',
        description: 'Fetch trending content from JioSaavn filtered by entity type and language.',
        operationId: 'getTrending',
        request: {
          query: z.object({
            type: TrendingTypeSchema.optional().openapi({
              description: 'Entity type to retrieve trending items for',
              type: 'string',
              example: 'song',
              default: 'song'
            }),
            language: z
              .string()
              .optional()
              .transform((value) => (value ? value.trim().toLowerCase() : 'hindi'))
              .openapi({
                description: 'Language name (e.g., hindi, punjabi, english, haryanvi, tamil, telugu)',
                type: 'string',
                example: 'hindi',
                default: 'hindi'
              }),
            limit: z
              .string()
              .pipe(z.coerce.number().int().min(1).max(24))
              .optional()
              .openapi({
                description: 'Maximum number of trending items to return (1-24)',
                type: 'number',
                example: '12',
                default: '20'
              })
          })
        },
        responses: {
          200: {
            description: 'Successful response with trending items',
            content: {
              'application/json': {
                schema: z.object({
                  success: z.boolean().openapi({ example: true }),
                  data: z.array(z.union([SongModel, z.record(z.unknown())]))
                })
              }
            }
          }
        }
      }),
      async (ctx) => {
        const { type = 'song', language = 'hindi', limit = 20 } = ctx.req.valid('query')

        const { data, ok } = await useFetch<unknown[]>({
          endpoint: Endpoints.trending,
          context: ApiContextEnum.WEB6DOT0,
          params: {
            entity_type: type,
            entity_language: language
          }
        })

        if (!ok || !Array.isArray(data)) {
          return ctx.json({ success: true, data: [] })
        }

        const sliced = data.slice(0, limit)
        const items =
          type === 'song'
            ? (sliced as z.infer<typeof SongAPIResponseModel>[])
                .filter((item) => item && item.id)
                .map((song) => createSongPayload(song))
            : sliced

        return ctx.json({ success: true, data: items })
      }
    )
  }
}
