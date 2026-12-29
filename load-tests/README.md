# Spodcast VPS Stress Tests (`k6`)

Reusable load & stress test scripts for the VPS services (`api.spodcast.me` and `saavn.spodcast.me`).

## Scripts

| Script | Target | What it tests |
| --- | --- | --- |
| `backend-stress.js` | `https://api.spodcast.me` | Pure VPS routes (`GET /`, `POST /api/room/create`, `GET /api/room/:roomId`), ramps 0 → 100 → 250 → 500 → 750 → 1000 VUs with per-stage metrics |
| `backend-d1-health.js` | `https://api.spodcast.me/health` | Bounded constant-rate check (`SELECT 1` via Cloudflare D1 REST API). Kept bounded so it does not exhaust Cloudflare API v4 rate limits |
| `jiosaavn-stress.js` | `https://saavn.spodcast.me` | VPS routes (`GET /api/session` w/ `Origin` header, `GET /`) up to 1000 VUs + capped low-rate `GET /api/search/songs` scenario (`UPSTREAM_RATE=2` req/s default) |
| `ws-stress.js` | `wss://api.spodcast.me/api/room/:roomId/ws` | Optional WebSocket listening room concurrency test |

## Commands

```powershell
# Smoke tests (5 VUs, 10s)
k6 run -e MODE=smoke load-tests/backend-stress.js
k6 run -e MODE=smoke load-tests/jiosaavn-stress.js

# Load test (up to 150 VUs)
k6 run -e MODE=load load-tests/backend-stress.js
k6 run -e MODE=load load-tests/jiosaavn-stress.js

# Full breaking-point stress test (up to 1000 VUs)
k6 run -e MODE=stress load-tests/backend-stress.js
k6 run -e MODE=stress -e INCLUDE_UPSTREAM=1 -e UPSTREAM_RATE=2 load-tests/jiosaavn-stress.js

# Bounded D1 health check (10 req/s for 20s)
k6 run -e RATE=10 -e DURATION=20s load-tests/backend-d1-health.js

# Optional WebSocket test (200 concurrent connections)
k6 run -e MAX_VUS=200 load-tests/ws-stress.js

# Override target to test local VPS or staging
k6 run -e BASE_URL=http://127.0.0.1:8787 -e MODE=stress load-tests/backend-stress.js
```
