import { OpenAPIHono, createRoute } from '@hono/zod-openapi'
import { ApiContextEnum } from '#common/enums'
import { useFetch } from '#common/helpers'

export class HomeController {
  public controller = new OpenAPIHono()

  public initRoutes() {
    this.controller.openapi(
      createRoute({
        method: 'get',
        path: '/home',
        tags: ['Home'],
        summary: 'Get home page data',
        operationId: 'getHomeData',
        responses: {
          200: {
            description: 'Home page data'
          }
        }
      }),
      async (ctx) => {
        const { data } = await useFetch({
          endpoint: 'webapi.getLaunchData',
          context: ApiContextEnum.WEB6DOT0,
          params: {}
        })

        return ctx.json({
          success: true,
          data
        })
      }
    )
  }
}
