import 'dotenv/config';

const list = (v) => (v || '').split(',').map((s) => s.trim()).filter(Boolean);

export const config = {
  port: Number(process.env.PORT) || 4000,
  // Comma-separated list of allowed browser origins (the Next.js app).
  clientOrigins: list(process.env.CLIENT_ORIGIN || 'http://localhost:3000'),
  // Supabase mode: auth + database live in Supabase.
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  // Demo mode (no Supabase): the server issues its own JWTs and keeps data in memory.
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  // Cloudflare Turnstile secret. Used in demo mode only; with Supabase, Supabase Auth checks the token.
  turnstileSecret: process.env.TURNSTILE_SECRET_KEY || '',
  // End a live session when nobody has been in the room for this many minutes.
  idleTimeoutMs: (Number(process.env.SESSION_IDLE_TIMEOUT_MIN) || 10) * 60_000,
  // How long a user's seat stays "connected" after a disconnect before peers are told they left.
  reconnectGraceMs: Number(process.env.RECONNECT_GRACE_MS) || 8_000,
};

export const useSupabase = Boolean(config.supabaseUrl && config.supabaseServiceKey);
