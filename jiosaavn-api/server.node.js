import process from 'node:process'
import { serve } from '@hono/node-server'
import app from './dist/server.js'

const hostname = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 3000)

if (!process.env.JWT_SECRET) {
  console.warn('[jiosaavn-api] WARNING: JWT_SECRET is not set. /api/session will return 500 until configured in .env.')
}

serve(
  {
    fetch: app.fetch,
    hostname,
    port
  },
  (info) => {
    console.log(`[jiosaavn-api] Listening on http://${info.address}:${info.port}`)
  }
)
