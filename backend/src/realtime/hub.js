import { Server } from 'socket.io';
import { config } from '../config.js';
import { isParticipant, LANGUAGES, presentSession } from '../routes/sessions.js';

const MAX_CODE = 200_000; // characters
const MAX_CHAT = 2_000;
const SAVE_DEBOUNCE_MS = 1_500;
const roomName = (id) => `session:${id}`;

// Owns the live state of every session room: who is connected, the shared code,
// chat, and WebRTC signaling between the two people.
export function createHub({ store, auth }) {
  const rooms = new Map(); // sessionId -> room
  let io = null;

  function getRoom(s) {
    let room = rooms.get(s.id);
    if (!room) {
      room = { id: s.id, code: s.code || '', language: s.language, members: new Map(), saveTimer: null, idleTimer: null };
      rooms.set(s.id, room);
    }
    return room;
  }

  async function saveCode(room) {
    clearTimeout(room.saveTimer);
    room.saveTimer = null;
    try {
      await store.updateSession(room.id, { code: room.code, language: room.language });
    } catch (err) {
      console.error('Saving code failed:', err.message);
    }
  }

  function scheduleSave(room) {
    clearTimeout(room.saveTimer);
    room.saveTimer = setTimeout(() => saveCode(room), SAVE_DEBOUNCE_MS);
    room.saveTimer.unref?.();
  }

  async function system(sessionId, body) {
    const msg = await store.addMessage({ sessionId, senderId: null, senderName: 'System', kind: 'system', body });
    io?.to(roomName(sessionId)).emit('chat:message', msg);
    return msg;
  }

  async function broadcastStatus(s) {
    if (!io) return;
    io.to(roomName(s.id)).emit('session:status', { session: await presentSession(store, s, null) });
  }

  function peersOf(room, exceptUserId) {
    return [...room.members.values()]
      .filter((m) => m.user.id !== exceptUserId)
      .map((m) => ({ ...m.user, media: m.media }));
  }

  function armIdleTimer(room) {
    clearTimeout(room.idleTimer);
    room.idleTimer = null;
    if (room.members.size > 0) return;
    room.idleTimer = setTimeout(async () => {
      const s = await store.getSession(room.id);
      if (s && s.status === 'live' && room.members.size === 0) {
        await end(s, 'Session ended automatically after everyone left.');
      } else if (room.members.size === 0) {
        rooms.delete(room.id);
      }
    }, config.idleTimeoutMs);
    room.idleTimer.unref?.();
  }

  function removeMember(room, userId, { announce }) {
    const m = room.members.get(userId);
    if (!m) return;
    clearTimeout(m.graceTimer);
    room.members.delete(userId);
    io.to(roomName(room.id)).emit('peer:left', { userId, final: true });
    if (announce) system(room.id, `${m.user.name} left the session.`).catch(() => {});
    if (room.members.size === 0) saveCode(room);
    armIdleTimer(room);
  }

  // ---- actions used by the REST routes ----

  async function start(s, user) {
    const updated = await store.updateSession(s.id, { status: 'live', started_at: new Date().toISOString() });
    await system(s.id, `${user.name} started the session.`);
    await broadcastStatus(updated);
    return updated;
  }

  async function end(s, reason) {
    const room = rooms.get(s.id);
    const patch = { status: 'ended', ended_at: new Date().toISOString() };
    if (room) {
      clearTimeout(room.saveTimer);
      clearTimeout(room.idleTimer);
      patch.code = room.code;
      patch.language = room.language;
    }
    const updated = await store.updateSession(s.id, patch);
    await system(s.id, reason);
    if (io) {
      io.to(roomName(s.id)).emit('session:ended', { reason, session: await presentSession(store, updated, null) });
      io.in(roomName(s.id)).socketsLeave(roomName(s.id));
    }
    if (room) {
      for (const m of room.members.values()) clearTimeout(m.graceTimer);
      rooms.delete(s.id);
    }
    return updated;
  }

  async function onStudentJoined(s, user) {
    await system(s.id, `${user.name} joined as the student.`);
    await broadcastStatus(s);
  }

  // ---- sockets ----

  function attach(httpServer) {
    io = new Server(httpServer, {
      cors: { origin: config.clientOrigins, credentials: true },
      maxHttpBufferSize: 1e6,
    });

    // JWT check on connect: the browser sends its access token in the handshake.
    io.use((socket, next) => {
      auth
        .verify(socket.handshake.auth?.token)
        .then((user) => {
          socket.data.user = user;
          next();
        })
        .catch((err) => next(new Error(err.message || 'Unauthorized')));
    });

    io.on('connection', (socket) => {
      const user = socket.data.user;
      let room = null; // the room this socket is in

      const member = () => (room ? room.members.get(user.id) : null);
      const isActive = () => member()?.socketId === socket.id;
      const reply = (ack, payload) => typeof ack === 'function' && ack(payload);

      socket.on('session:join', async ({ sessionId } = {}, ack) => {
        try {
          const s = await store.getSession(String(sessionId || ''));
          if (!s) return reply(ack, { error: 'Session not found.' });
          if (!isParticipant(s, user.id)) return reply(ack, { error: 'You are not part of this session.' });
          if (s.status === 'ended') return reply(ack, { error: 'This session has already ended.', ended: true });

          room = getRoom(s);
          clearTimeout(room.idleTimer);
          room.idleTimer = null;

          const prev = room.members.get(user.id);
          const reconnecting = Boolean(prev);
          if (prev) {
            clearTimeout(prev.graceTimer);
            if (prev.socketId !== socket.id) {
              // Same person opened the session again (refresh or another tab): newest wins.
              const old = io.sockets.sockets.get(prev.socketId);
              if (old) {
                old.emit('session:replaced');
                old.leave(roomName(s.id));
              }
            }
          }
          room.members.set(user.id, {
            user,
            socketId: socket.id,
            media: prev?.media || { audio: true, video: true },
            graceTimer: null,
          });

          // Tell the other person first, so they reset their call before our offer arrives.
          socket.to(roomName(s.id)).emit('peer:joined', { peer: { ...user, media: room.members.get(user.id).media } });
          socket.join(roomName(s.id));
          if (!reconnecting) system(s.id, `${user.name} is in the room.`).catch(() => {});

          reply(ack, {
            session: await presentSession(store, s, user),
            code: room.code,
            language: room.language,
            messages: await store.listMessages(s.id),
            peers: peersOf(room, user.id),
          });
        } catch (err) {
          console.error('session:join failed:', err);
          reply(ack, { error: 'Could not join the session. Try again.' });
        }
      });

      // Shared editor: whole-document, last-write-wins. Clients throttle their sends.
      socket.on('code:change', ({ code } = {}) => {
        if (!isActive() || typeof code !== 'string' || code.length > MAX_CODE) return;
        room.code = code;
        socket.to(roomName(room.id)).emit('code:update', { code, from: user.id });
        scheduleSave(room);
      });

      socket.on('code:language', ({ language } = {}) => {
        if (!isActive() || !LANGUAGES.includes(language)) return;
        room.language = language;
        socket.to(roomName(room.id)).emit('code:language', { language, from: user.id });
        scheduleSave(room);
      });

      socket.on('cursor:move', ({ position, selection } = {}) => {
        if (!isActive()) return;
        socket.to(roomName(room.id)).emit('cursor:update', { userId: user.id, name: user.name, position, selection });
      });

      socket.on('chat:send', async ({ body } = {}, ack) => {
        if (!isActive()) return reply(ack, { error: 'Not in a session.' });
        const text = String(body || '').trim();
        if (!text) return reply(ack, { error: 'Message is empty.' });
        if (text.length > MAX_CHAT) return reply(ack, { error: `Messages can be up to ${MAX_CHAT} characters.` });
        try {
          const msg = await store.addMessage({
            sessionId: room.id,
            senderId: user.id,
            senderName: user.name,
            kind: 'user',
            body: text,
          });
          io.to(roomName(room.id)).emit('chat:message', msg);
          reply(ack, { ok: true, message: msg });
        } catch (err) {
          console.error('chat:send failed:', err);
          reply(ack, { error: 'Message not sent. Try again.' });
        }
      });

      // WebRTC signaling: SDP offers/answers and ICE candidates go to the other person only.
      socket.on('rtc:signal', (data) => {
        if (!isActive()) return;
        for (const m of room.members.values()) {
          if (m.user.id !== user.id) io.to(m.socketId).emit('rtc:signal', { from: user.id, ...data });
        }
      });

      socket.on('media:state', ({ audio, video } = {}) => {
        if (!isActive()) return;
        member().media = { audio: Boolean(audio), video: Boolean(video) };
        socket.to(roomName(room.id)).emit('media:state', { userId: user.id, audio: Boolean(audio), video: Boolean(video) });
      });

      socket.on('session:leave', () => {
        if (!isActive()) return;
        socket.leave(roomName(room.id));
        removeMember(room, user.id, { announce: true });
        room = null;
      });

      socket.on('disconnect', () => {
        if (!isActive()) return;
        const r = room;
        const m = member();
        // The call can't survive a dropped socket, so the other side resets now...
        socket.to(roomName(r.id)).emit('peer:left', { userId: user.id, final: false });
        // ...but we only announce "left" if they don't come back within the grace period.
        m.graceTimer = setTimeout(() => {
          if (r.members.get(user.id) === m) removeMember(r, user.id, { announce: true });
        }, config.reconnectGraceMs);
        m.graceTimer.unref?.();
      });
    });

    return io;
  }

  const currentCode = (id) => rooms.get(id)?.code;

  return { attach, start, end, onStudentJoined, rooms, currentCode };
}
