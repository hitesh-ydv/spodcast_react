import { OpenAPIHono } from '@hono/zod-openapi'
import { env } from 'hono/adapter'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import { prettyJSON } from 'hono/pretty-json'
import { Home } from './pages/home'
import type { Routes } from '#common/types'
import type { HTTPException } from 'hono/http-exception'
import jwt from '@tsndr/cloudflare-worker-jwt'

export class App {
  private app: OpenAPIHono

  constructor(routes: Routes[]) {
    this.app = new OpenAPIHono()

    this.initializeGlobalMiddlewares()
    this.initializeRoutes(routes)
    this.initializeSwaggerUI()
    this.initializeRouteFallback()
    this.initializeErrorHandler()
  }

  private initializeRoutes(routes: Routes[]) {
    routes.forEach((route) => {
      route.initRoutes()
      this.app.route('/api', route.controller)
    })

    this.app.route('/', Home)

    this.app.get('/api/session', async (c) => {
      const { JWT_SECRET } = env<{ JWT_SECRET?: string }>(c)

      if (!JWT_SECRET) {
        return c.json({ success: false, message: 'JWT_SECRET is not configured' }, 500)
      }

      const token = await jwt.sign(
        {
          exp: Math.floor(Date.now() / 1000) + 86400 // 24 hours
        },
        JWT_SECRET
      )

      return c.json({ token })
    })
  }

  private initializeGlobalMiddlewares() {
    this.app.use(logger())
    this.app.use(prettyJSON())

    const defaultOrigins = [
      'https://spodcastv2.vercel.app',
      'https://www.spodcast.com',
      'http://localhost:5173',
      'https://spodcast.me',
      'https://www.spodcast.me',
      'http://localhost:3000/'
    ]

    const getAllowedOrigins = (c: Parameters<typeof env>[0]) => {
      const { ALLOWED_ORIGINS } = env<{ ALLOWED_ORIGINS?: string }>(c)
      const extraOrigins = ALLOWED_ORIGINS
        ? ALLOWED_ORIGINS.split(',')
            .map((origin) => origin.trim())
            .filter(Boolean)
        : []
      return Array.from(new Set([...defaultOrigins, ...extraOrigins]))
    }

    // CORS
    this.app.use(
      '*',
      cors({
        origin: (origin, c) => (origin && getAllowedOrigins(c).includes(origin) ? origin : ''),
        allowHeaders: ['Content-Type', 'Authorization'],
        allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
      })
    )

    // Auth + Origin Middleware
    this.app.use('/api/*', async (c, next) => {
      // Preflight request allow
      if (c.req.method === 'OPTIONS') {
        return next()
      }

      const origin = c.req.header('Origin')

      // Origin validation for ALL APIs including /api/session
      if (!origin || !getAllowedOrigins(c).includes(origin)) {
        return c.json(
          {
            success: false,
            message: 'Forbidden Origin'
          },
          403
        )
      }

      // Session endpoint only needs origin validation
      if (c.req.path === '/api/session') {
        return next()
      }

      // const auth = c.req.header('Authorization')

      // if (!auth?.startsWith('Bearer ')) {
      //   return c.json(
      //     {
      //       success: false,
      //       message: 'Unauthorized'
      //     },
      //     401
      //   )
      // }

      // const token = auth.replace('Bearer ', '')

      try {
        // const valid = await jwt.verify(
        //   token,
        //   (c.env as any).JWT_SECRET
        // )

        // if (!valid) {
        //   return c.json(
        //     {
        //       success: false,
        //       message: 'Invalid Token'
        //     },
        //     401
        //   )
        // }

        await next()
      } catch {
        return c.json(
          {
            success: false,
            message: 'Invalid Token'
          },
          401
        )
      }
    })
  }

  private initializeSwaggerUI() {
    this.app.doc31('/swagger', (c) => {
      const { protocol: urlProtocol, hostname, port } = new URL(c.req.url)
      const protocol = c.req.header('x-forwarded-proto') ? `${c.req.header('x-forwarded-proto')}:` : urlProtocol

      return {
        openapi: '3.1.0',

        info: {
          version: '1.0.0',
          title: 'JioSaavn API',
          description: `# Introduction 
        \nJioSaavn API is an unofficial API that allows users to download high-quality songs from [JioSaavn](https://jiosaavn.com). 
        It offers a fast, reliable, and easy-to-use API for developers. \n`
        },
        servers: [{ url: `${protocol}//${hostname}${port ? `:${port}` : ''}`, description: 'Current environment' }]
      }
    })

    this.app.get(
      '/docs'
      // apiReference({
      //   pageTitle: 'JioSaavn API Documentation',
      //   theme: 'deepSpace',
      //   isEditable: false,
      //   layout: 'modern',
      //   darkMode: true,
      //   metaData: {
      //     applicationName: 'JioSaavn API',
      //     author: 'Sumit Kolhe',
      //     creator: 'Sumit Kolhe',
      //     publisher: 'Sumit Kolhe',
      //     robots: 'index, follow',
      //     description:
      //       'JioSaavn API is an unofficial wrapper written in TypeScript for jiosaavn.com providing programmatic access to a vast library of songs, albums, artists, playlists, and more.'
      //   },
      //   url: '/swagger'
      // })
    )
  }

  private initializeRouteFallback() {
    this.app.notFound((ctx) => {
      return ctx.json({ success: false, message: 'route not found' }, 404)
    })
  }

  private initializeErrorHandler() {
    this.app.onError((err, ctx) => {
      const error = err as HTTPException
      return ctx.json({ success: false, message: error.message }, error.status || 500)
    })
  }

  public getApp() {
    return this.app
  }
}
