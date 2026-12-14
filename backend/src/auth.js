import jwt from 'jsonwebtoken';
import { config } from './config.js';

export const ROLES = ['mentor', 'student'];

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Turns a bearer token into a user with a stored role.
// Supabase mode: the token is a Supabase Auth access token, checked with Supabase.
// Demo mode: the token is a JWT this server signed at login.
export function createAuth(store) {
  const cache = new Map(); // token -> { user, exp } (avoids a Supabase round trip per request)

  async function verifySupabase(token) {
    const hit = cache.get(token);
    if (hit && hit.exp > Date.now()) return hit.user;
    const { data, error } = await store.admin.auth.getUser(token);
    if (error || !data?.user) throw new HttpError(401, 'Invalid or expired session. Please log in again.');
    const u = data.user;
    const meta = u.user_metadata || {};
    // The role chosen at signup is copied into profiles once and never changes after.
    const profile = await store.upsertProfile({
      id: u.id,
      email: u.email,
      name: meta.name || u.email.split('@')[0],
      role: ROLES.includes(meta.role) ? meta.role : 'student',
    });
    const user = { id: profile.id, email: profile.email, name: profile.name, role: profile.role };
    cache.set(token, { user, exp: Date.now() + 60_000 });
    if (cache.size > 5000) cache.clear();
    return user;
  }

  async function verifyDemo(token) {
    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret);
    } catch {
      throw new HttpError(401, 'Invalid or expired session. Please log in again.');
    }
    const profile = await store.getProfile(payload.sub);
    if (!profile) throw new HttpError(401, 'Account not found. Please sign up again.');
    return { id: profile.id, email: profile.email, name: profile.name, role: profile.role };
  }

  async function verify(token) {
    if (!token) throw new HttpError(401, 'Not logged in.');
    return store.kind === 'supabase' ? verifySupabase(token) : verifyDemo(token);
  }

  function signDemoToken(user) {
    return jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: '7d' });
  }

  function requireAuth(req, _res, next) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    verify(token)
      .then((user) => {
        req.user = user;
        next();
      })
      .catch(next);
  }

  return { verify, requireAuth, signDemoToken };
}
