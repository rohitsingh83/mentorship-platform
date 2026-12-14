import { io as ioClient } from 'socket.io-client';

process.env.SUPABASE_URL = '';
process.env.RECONNECT_GRACE_MS = '200';
process.env.SESSION_IDLE_TIMEOUT_MIN = '0.005'; // 300ms

export async function startServer() {
  const { createServer } = await import('../src/server.js');
  const ctx = createServer();
  await new Promise((r) => ctx.server.listen(0, r));
  const base = `http://127.0.0.1:${ctx.server.address().port}`;
  ctx.base = base;
  ctx.close = () => new Promise((r) => ctx.io.close(() => r()));
  return ctx;
}

export async function api(base, path, { method = 'GET', token, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}

let n = 0;
export async function signup(base, role, name = role) {
  const email = `${role}${++n}-${Date.now()}@test.dev`;
  const r = await api(base, '/api/auth/signup', { method: 'POST', body: { email, name, password: 'secret123', role } });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  return { token: r.body.token, user: r.body.user, email };
}

export function connect(base, token) {
  return new Promise((resolve, reject) => {
    const s = ioClient(base, { auth: { token }, transports: ['websocket'], forceNew: true, reconnection: false });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}

export const emit = (socket, ev, data) => new Promise((r) => socket.emit(ev, data, r));
export const once = (socket, ev, ms = 2000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${ev}`)), ms);
    socket.once(ev, (d) => { clearTimeout(t); resolve(d); });
  });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
