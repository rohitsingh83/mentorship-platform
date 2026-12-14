import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { HttpError, ROLES } from '../auth.js';
import { config } from '../config.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Checks a Cloudflare Turnstile token with Cloudflare (demo mode only).
async function verifyTurnstile(token, ip) {
  if (!config.turnstileSecret) return;
  if (!token) throw new HttpError(400, 'Please complete the security check.');
  const body = new URLSearchParams({ secret: config.turnstileSecret, response: String(token) });
  if (ip) body.set('remoteip', ip);
  let ok = false;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    ok = (await r.json()).success === true;
  } catch {
    throw new HttpError(503, 'Security check is unavailable. Try again in a moment.');
  }
  if (!ok) throw new HttpError(400, 'Security check failed. Please try again.');
}

export function authRouter({ store, auth }) {
  const r = Router();

  // Which auth the frontend should use.
  r.get('/config', (_req, res) => res.json({ mode: store.kind === 'supabase' ? 'supabase' : 'demo' }));

  r.get('/me', auth.requireAuth, (req, res) => res.json({ user: req.user }));

  // Demo-mode signup/login. In Supabase mode the browser talks to Supabase Auth directly.
  const demoOnly = (_req, _res, next) =>
    next(store.kind === 'supabase' ? new HttpError(404, 'Use Supabase Auth in this deployment.') : undefined);

  r.post('/signup', demoOnly, async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const name = String(req.body?.name || '').trim().slice(0, 60);
    const password = String(req.body?.password || '');
    const role = req.body?.role;
    if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Enter a valid email address.');
    if (!name) throw new HttpError(400, 'Enter your name.');
    if (password.length < 6) throw new HttpError(400, 'Password must be at least 6 characters.');
    if (!ROLES.includes(role)) throw new HttpError(400, 'Choose mentor or student.');
    await verifyTurnstile(req.body?.captchaToken, req.ip);
    if (await store.findUserByEmail(email)) throw new HttpError(409, 'An account with this email already exists.');
    const u = await store.createUser({ email, name, role, passwordHash: await bcrypt.hash(password, 10) });
    const profile = await store.upsertProfile({ id: u.id, email, name, role });
    res.status(201).json({ token: auth.signDemoToken(profile), user: profile });
  });

  r.post('/login', demoOnly, async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    await verifyTurnstile(req.body?.captchaToken, req.ip);
    const u = await store.findUserByEmail(email);
    if (!u || !(await bcrypt.compare(String(req.body?.password || ''), u.password_hash))) {
      throw new HttpError(401, 'Wrong email or password.');
    }
    const profile = await store.getProfile(u.id);
    res.json({ token: auth.signDemoToken(profile), user: profile });
  });

  return r;
}
