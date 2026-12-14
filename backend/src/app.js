import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { authRouter } from './routes/auth.js';
import { sessionsRouter } from './routes/sessions.js';

export function createApp({ store, auth, hub }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Render's proxy: req.ip is the visitor's address
  app.use(helmet());
  app.use(cors({ origin: config.clientOrigins, credentials: true }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/', (_req, res) => res.json({ name: 'mentorship-platform-server', ok: true }));
  app.get('/api/health', (_req, res) =>
    res.json({ ok: true, storage: store.kind, liveRooms: hub.rooms.size, time: new Date().toISOString() }),
  );
  app.use('/api/auth', authRouter({ store, auth }));
  app.use('/api/sessions', sessionsRouter({ store, auth, hub }));

  app.use((_req, res) => res.status(404).json({ error: 'Not found.' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server.' : err.message });
  });
  return app;
}
