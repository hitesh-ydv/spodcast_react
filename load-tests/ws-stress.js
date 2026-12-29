import ws from 'k6/ws';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

// Optional WebSocket stress test for backend listening rooms.
// Env vars:
//   WS_URL    (default: wss://api.spodcast.me)
//   ROOM_CODE (default: STRESS) — must match backend isValidRoomCode()
//   MAX_VUS   (default: 200)
const WS_URL = (__ENV.WS_URL || 'wss://api.spodcast.me').replace(/\/+$/, '');
const ROOM_CODE = (__ENV.ROOM_CODE || 'STRESS').toUpperCase();
const MAX_VUS = Number(__ENV.MAX_VUS || 200);

const wsConnected = new Counter('ws_connected');
const wsErrors = new Counter('ws_errors');
const wsMessages = new Counter('ws_messages_received');
const wsHandshakeMs = new Trend('ws_handshake_ms', true);

export const options = {
  stages: [
    { duration: '15s', target: Math.min(50, MAX_VUS) },
    { duration: '30s', target: MAX_VUS },
    { duration: '30s', target: MAX_VUS },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    ws_errors: ['count<10'],
  },
};

export default function () {
  const userId = `load_${__VU}_${__ITER}`;
  const url = `${WS_URL}/api/room/${ROOM_CODE}/ws?userId=${encodeURIComponent(userId)}&userName=LoadTest`;
  const started = Date.now();

  const res = ws.connect(url, {}, (socket) => {
    socket.on('open', () => {
      wsConnected.add(1);
      wsHandshakeMs.add(Date.now() - started);

      socket.send(JSON.stringify({ type: 'REQUEST_SYNC' }));
      socket.setInterval(() => {
        socket.send(JSON.stringify({ type: 'REQUEST_SYNC' }));
      }, 5000);

      socket.setTimeout(() => {
        socket.close();
      }, 20000);
    });

    socket.on('message', () => {
      wsMessages.add(1);
    });

    socket.on('error', () => {
      wsErrors.add(1);
    });
  });

  check(res, { 'ws upgrade 101': (r) => r && r.status === 101 });
  sleep(1);
}
