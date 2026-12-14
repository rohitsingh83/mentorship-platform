import http from 'node:http';
import { config } from './config.js';
import { createStore } from './store/index.js';
import { createAuth } from './auth.js';
import { createHub } from './realtime/hub.js';
import { createApp } from './app.js';

export function createServer() {
  const store = createStore();
  const auth = createAuth(store);
  const hub = createHub({ store, auth });
  const app = createApp({ store, auth, hub });
  const server = http.createServer(app);
  const io = hub.attach(server);
  return { server, store, hub, io };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { server, store } = createServer();
  server.listen(config.port, () => {
    console.log(`Mentorship server on :${config.port} (storage: ${store.kind}, origins: ${config.clientOrigins.join(', ')})`);
  });
}
