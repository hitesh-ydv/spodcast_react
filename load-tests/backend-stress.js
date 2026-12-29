import http from 'k6/http';
import { check, sleep } from 'k6';
import exec from 'k6/execution';
import { Counter, Rate, Trend } from 'k6/metrics';

// Config via env vars:
//   BASE_URL  (default: https://api.spodcast.me)
//   MODE      (smoke | load | stress, default: stress)
//   THINK_MS  (optional pause between iterations, default: 100ms in stress, 300ms otherwise)
//   AUTH_TOKEN (optional JWT for future authenticated route tests — pass via env, never commit)
const BASE_URL = (__ENV.BASE_URL || 'https://api.spodcast.me').replace(/\/+$/, '');
const MODE = (__ENV.MODE || 'stress').toLowerCase();
const THINK_SEC = (__ENV.THINK_MS !== undefined ? Number(__ENV.THINK_MS) : MODE === 'stress' ? 100 : 300) / 1000;

const STAGE_LABELS = ['warmup_100', 'load_250', 'heavy_500', 'peak_750', 'max_1000', 'cooldown'];

function buildStages() {
  if (MODE === 'smoke') {
    return [{ duration: '10s', target: 5 }];
  }
  if (MODE === 'load') {
    return [
      { duration: '15s', target: 50 },
      { duration: '25s', target: 150 },
      { duration: '20s', target: 150 },
      { duration: '10s', target: 0 },
    ];
  }
  // Breaking-point stress ramp: 0 -> 100 -> 250 -> 500 -> 750 -> 1000 -> 0
  return [
    { duration: '10s', target: 100 },
    { duration: '15s', target: 100 }, // 10s-25s: warmup_100
    { duration: '10s', target: 250 },
    { duration: '15s', target: 250 }, // 25s-50s: load_250
    { duration: '10s', target: 500 },
    { duration: '20s', target: 500 }, // 50s-80s: heavy_500
    { duration: '10s', target: 750 },
    { duration: '20s', target: 750 }, // 80s-110s: peak_750
    { duration: '10s', target: 1000 },
    { duration: '25s', target: 1000 }, // 110s-145s: max_1000
    { duration: '15s', target: 0 }, // 145s-160s: cooldown
  ];
}

function getStageLabel() {
  if (MODE !== 'stress') return MODE;
  const elapsed = (Date.now() - exec.scenario.startTime) / 1000;
  if (elapsed < 25) return 'warmup_100';
  if (elapsed < 50) return 'load_250';
  if (elapsed < 80) return 'heavy_500';
  if (elapsed < 110) return 'peak_750';
  if (elapsed < 145) return 'max_1000';
  return 'cooldown';
}

const status2xx = new Counter('status_2xx');
const status4xx = new Counter('status_4xx');
const status429 = new Counter('status_429');
const status5xx = new Counter('status_5xx');
const statusConnErr = new Counter('status_conn_err');
const errorRate = new Rate('app_error_rate');
const epDuration = new Trend('endpoint_duration', true);

function buildThresholds() {
  // Non-aborting thresholds so k6 records full degradation curves per stage & endpoint.
  const t = {
    http_req_duration: ['p(95)<5000'],
    http_req_failed: ['rate<0.05'],
    'endpoint_duration{endpoint:root}': ['p(95)<2000'],
    'endpoint_duration{endpoint:room_create}': ['p(95)<2000'],
    'endpoint_duration{endpoint:room_get}': ['p(95)<2000'],
  };
  if (MODE === 'stress') {
    for (const s of STAGE_LABELS) {
      t[`http_req_duration{stage:${s}}`] = ['p(95)<60000'];
      t[`http_req_failed{stage:${s}}`] = ['rate<=1'];
      t[`http_reqs{stage:${s}}`] = ['count>=0'];
      t[`status_2xx{stage:${s}}`] = ['count>=0'];
      t[`status_429{stage:${s}}`] = ['count>=0'];
      t[`status_5xx{stage:${s}}`] = ['count>=0'];
      t[`status_conn_err{stage:${s}}`] = ['count>=0'];
    }
  }
  return t;
}

export const options = {
  scenarios: {
    vps_backend: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: buildStages(),
      gracefulRampDown: '5s',
    },
  },
  thresholds: buildThresholds(),
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  noConnectionReuse: false,
  insecureSkipTLSVerify: false,
};

function record(res, stage, endpoint) {
  const s = res.status;
  if (s === 0) {
    statusConnErr.add(1, { stage, endpoint });
  } else if (s >= 200 && s < 300) {
    status2xx.add(1, { stage, endpoint });
  } else if (s === 429) {
    status429.add(1, { stage, endpoint });
    status4xx.add(1, { stage, endpoint });
  } else if (s >= 400 && s < 500) {
    status4xx.add(1, { stage, endpoint });
  } else if (s >= 500) {
    status5xx.add(1, { stage, endpoint });
  }
  errorRate.add(s < 200 || s >= 300, { stage, endpoint });
  epDuration.add(res.timings.duration, { endpoint });
}

// Keep a valid-format sample room code per VU (avoiding unbounded room growth).
const FALLBACK_ROOMS = ['42L9WH', 'A7K3M9', 'B8N2P4', 'C9Q5R6'];

export default function () {
  const stage = getStageLabel();
  const roll = Math.random();

  if (roll < 0.40) {
    // 40% GET / (lightweight Hono + Nginx throughput baseline)
    const res = http.get(`${BASE_URL}/`, {
      timeout: '10s',
      tags: { stage, endpoint: 'root' },
    });
    record(res, stage, 'root');
    check(res, { 'root status 200': (r) => r.status === 200 });
  } else if (roll < 0.70) {
    // 30% POST /api/room/create (JSON serialization + random code gen, in-memory)
    const res = http.post(`${BASE_URL}/api/room/create`, null, {
      timeout: '10s',
      tags: { stage, endpoint: 'room_create' },
    });
    record(res, stage, 'room_create');
    check(res, {
      'room_create status 200': (r) => r.status === 200,
      'room_create has roomCode': (r) => r.status === 200 && r.body && r.body.includes('roomCode'),
    });
  } else {
    // 30% GET /api/room/:roomId (in-memory room manager lookup + JSON response)
    const roomId = FALLBACK_ROOMS[Math.floor(Math.random() * FALLBACK_ROOMS.length)];
    const res = http.get(`${BASE_URL}/api/room/${roomId}`, {
      timeout: '10s',
      tags: { stage, endpoint: 'room_get' },
    });
    record(res, stage, 'room_get');
    check(res, { 'room_get status 200': (r) => r.status === 200 });
  }

  if (THINK_SEC > 0) {
    sleep(THINK_SEC);
  }
}
