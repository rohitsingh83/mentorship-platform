import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { HttpError, ROLES } from '../auth.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
    if (await store.findUserByEmail(email)) throw new HttpError(409, 'An account with this email already exists.');
    const u = await store.createUser({ email, name, role, passwordHash: await bcrypt.hash(password, 10) });
    const profile = await store.upsertProfile({ id: u.id, email, name, role });
    res.status(201).json({ token: auth.signDemoToken(profile), user: profile });
  });

  r.post('/login', demoOnly, async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const u = await store.findUserByEmail(email);
    if (!u || !(await bcrypt.compare(String(req.body?.password || ''), u.password_hash))) {
      throw new HttpError(401, 'Wrong email or password.');
    }
    const profile = await store.getProfile(u.id);
    res.json({ token: auth.signDemoToken(profile), user: profile });
  });

  return r;
}
