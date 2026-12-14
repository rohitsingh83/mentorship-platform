import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { HttpError, ROLES } from '../auth.js';
import { config } from '../config.js';
import { createSupabaseAdmin } from '../store/supabase.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Checks a Cloudflare Turnstile token with Cloudflare (skipped when no secret is set).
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

  // Password login against Supabase Auth with a one-off client (so the shared admin
  // client never picks up a user's session). Returns the Supabase session + our profile.
  async function supabaseLogin(email, password) {
    const client = createSupabaseAdmin(config.supabaseUrl, config.supabaseServiceKey);
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error || !data.session) throw new HttpError(401, 'Wrong email or password.');
    const user = await auth.verify(data.session.access_token);
    return {
      session: { access_token: data.session.access_token, refresh_token: data.session.refresh_token },
      user,
    };
  }

  // Which auth the frontend should use.
  r.get('/config', (_req, res) => res.json({ mode: store.kind === 'supabase' ? 'supabase' : 'demo' }));

  r.get('/me', auth.requireAuth, (req, res) => res.json({ user: req.user }));

  // Sign up / log in go through this server in both modes, so the Cloudflare Turnstile
  // check is enforced here. In Supabase mode the account lives in Supabase Auth and the
  // browser gets a normal Supabase session back.
  r.post('/signup', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const name = String(req.body?.name || '').trim().slice(0, 60);
    const password = String(req.body?.password || '');
    const role = req.body?.role;
    if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Enter a valid email address.');
    if (!name) throw new HttpError(400, 'Enter your name.');
    if (password.length < 6) throw new HttpError(400, 'Password must be at least 6 characters.');
    if (!ROLES.includes(role)) throw new HttpError(400, 'Choose mentor or student.');
    await verifyTurnstile(req.body?.captchaToken, req.ip);
    if (store.kind === 'supabase') {
      const { error } = await store.admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true, // no confirmation email needed: the Turnstile check already ran
        user_metadata: { name, role },
      });
      if (error) {
        if (/already|exists|registered/i.test(error.message)) throw new HttpError(409, 'An account with this email already exists.');
        throw new HttpError(400, error.message);
      }
      const { session, user } = await supabaseLogin(email, password);
      return res.status(201).json({ session, user });
    }
    if (await store.findUserByEmail(email)) throw new HttpError(409, 'An account with this email already exists.');
    const u = await store.createUser({ email, name, role, passwordHash: await bcrypt.hash(password, 10) });
    const profile = await store.upsertProfile({ id: u.id, email, name, role });
    res.status(201).json({ token: auth.signDemoToken(profile), user: profile });
  });

  r.post('/login', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    await verifyTurnstile(req.body?.captchaToken, req.ip);
    if (store.kind === 'supabase') return res.json(await supabaseLogin(email, String(req.body?.password || '')));
    const u = await store.findUserByEmail(email);
    if (!u || !(await bcrypt.compare(String(req.body?.password || ''), u.password_hash))) {
      throw new HttpError(401, 'Wrong email or password.');
    }
    const profile = await store.getProfile(u.id);
    res.json({ token: auth.signDemoToken(profile), user: profile });
  });

  return r;
}
