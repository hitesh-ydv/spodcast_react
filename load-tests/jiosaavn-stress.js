import http from 'k6/http';
import { check, sleep } from 'k6';
import exec from 'k6/execution';
import { Counter, Rate, Trend } from 'k6/metrics';

// Config via env vars:
//   BASE_URL         (default: https://saavn.spodcast.me)
//   ORIGIN           (default: https://spodcast.me — required by Origin middleware on /api/*)
//   MODE             (smoke | load | stress, default: stress)
//   THINK_MS         (default: 100ms in stress, 300ms otherwise)
//   INCLUDE_UPSTREAM (0 | 1, default: 1 — capped low-rate search check so JioSaavn doesn't IP-ban the VPS)
//   UPSTREAM_RATE    (req/s for /api/search/songs when INCLUDE_UPSTREAM=1, default: 2)
const BASE_URL = (__ENV.BASE_URL || 'https://saavn.spodcast.me').replace(/\/+$/, '');
const ORIGIN = __ENV.ORIGIN || 'https://spodcast.me';
const MODE = (__ENV.MODE || 'stress').toLowerCase();
const THINK_SEC = (__ENV.THINK_MS !== undefined ? Number(__ENV.THINK_MS) : MODE === 'stress' ? 100 : 300) / 1000;
const INCLUDE_UPSTREAM = (__ENV.INCLUDE_UPSTREAM ?? '1') !== '0';
const UPSTREAM_RATE = Number(__ENV.UPSTREAM_RATE || 2);

const STAGE_LABELS = ['warmup_100', 'load_250', 'heavy_500', 'peak_750', 'max_1000', 'cooldown'];
const QUERIES = ['Believer', 'Kesariya', 'Arijit Singh', 'Tum Hi Ho', 'Blinding Lights', 'Shape of You'];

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

function buildScenarios() {
  const scenarios = {
    vps_saavn_local: {
      executor: 'ramping-vus',
      exec: 'localEndpoints',
      startVUs: 0,
      stages: buildStages(),
      gracefulRampDown: '5s',
    },
  };

  if (INCLUDE_UPSTREAM) {
    const upstreamDuration = MODE === 'smoke' ? '10s' : MODE === 'load' ? '60s' : '120s';
    scenarios.upstream_search_capped = {
      executor: 'constant-arrival-rate',
      exec: 'upstreamSearch',
      rate: MODE === 'smoke' ? 1 : UPSTREAM_RATE,
      timeUnit: '1s',
      duration: upstreamDuration,
      preAllocatedVUs: 5,
      maxVUs: 20,
    };
  }

  return scenarios;
}

function buildThresholds() {
  const t = {
    http_req_duration: ['p(95)<5000'],
    http_req_failed: ['rate<0.05'],
    'endpoint_duration{endpoint:root}': ['p(95)<2000'],
    'endpoint_duration{endpoint:session}': ['p(95)<2000'],
  };
  if (INCLUDE_UPSTREAM) {
    t['endpoint_duration{endpoint:search}'] = ['p(95)<4000'];
  }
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
    t['status_2xx{stage:upstream_capped}'] = ['count>=0'];
    t['status_429{stage:upstream_capped}'] = ['count>=0'];
    t['status_5xx{stage:upstream_capped}'] = ['count>=0'];
    t['status_conn_err{stage:upstream_capped}'] = ['count>=0'];
  }
  return t;
}

export const options = {
  scenarios: buildScenarios(),
  thresholds: buildThresholds(),
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  noConnectionReuse: false,
  discardResponseBodies: false,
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

export function localEndpoints() {
  const stage = getStageLabel();
  const roll = Math.random();

  if (roll < 0.70) {
    // 70% GET /api/session — stresses Nginx + Node + Hono + logger() + JWT signing on VPS (zero upstream calls)
    const res = http.get(`${BASE_URL}/api/session`, {
      headers: { Origin: ORIGIN },
      timeout: '10s',
      tags: { stage, endpoint: 'session' },
    });
    record(res, stage, 'session');
    check(res, {
      'session status 200': (r) => r.status === 200,
      'session has token': (r) => r.status === 200 && r.body && r.body.includes('"token"'),
    });
  } else {
    // 30% GET / — lightweight HTML + Hono + logger() baseline
    const res = http.get(`${BASE_URL}/`, {
      timeout: '10s',
      tags: { stage, endpoint: 'root' },
    });
    record(res, stage, 'root');
    check(res, { 'root status 200': (r) => r.status === 200 });
  }

  if (THINK_SEC > 0) {
    sleep(THINK_SEC);
  }
}

export function upstreamSearch() {
  const query = QUERIES[Math.floor(Math.random() * QUERIES.length)];
  const res = http.get(
    `${BASE_URL}/api/search/songs?query=${encodeURIComponent(query)}&limit=5`,
    {
      headers: { Origin: ORIGIN },
      timeout: '15s',
      responseType: 'none', // discard ~40KB body to keep load generator memory low
      tags: { stage: 'upstream_capped', endpoint: 'search' },
    }
  );
  record(res, 'upstream_capped', 'search');
  check(res, { 'search status 200': (r) => r.status === 200 });
}
