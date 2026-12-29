import http from 'k6/http';
import { check, sleep } from 'k6';
import exec from 'k6/execution';
import { Counter, Rate, Trend } from 'k6/metrics';

const BASE_URL = (__ENV.BASE_URL || 'https://api.spodcast.me').replace(/\/+$/, '');
const RATE = Number(__ENV.RATE || 10);
const DURATION = __ENV.DURATION || '20s';
const MAX_VUS = Number(__ENV.MAX_VUS || 50);

const status2xx = new Counter('status_2xx');
const status429 = new Counter('status_429');
const status5xx = new Counter('status_5xx');
const statusConnErr = new Counter('status_conn_err');
const errorRate = new Rate('d1_health_error_rate');
const healthDuration = new Trend('health_duration', true);

export const options = {
  scenarios: {
    d1_health: {
      executor: 'constant-arrival-rate',
      rate: RATE,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: Math.min(20, MAX_VUS),
      maxVUs: MAX_VUS,
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<2000'],
    http_req_failed: ['rate<0.05'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

export default function () {
  const res = http.get(`${BASE_URL}/health`, {
    timeout: '12s',
    tags: { endpoint: 'health_d1' },
  });

  const s = res.status;
  if (s === 0) statusConnErr.add(1);
  else if (s >= 200 && s < 300) status2xx.add(1);
  else if (s === 429) status429.add(1);
  else if (s >= 500) status5xx.add(1);

  errorRate.add(s < 200 || s >= 300);
  healthDuration.add(res.timings.duration);

  check(res, {
    'health status 200': (r) => r.status === 200,
    'health ok json': (r) => r.status === 200 && r.body && r.body.includes('"status":"ok"'),
  });
}
