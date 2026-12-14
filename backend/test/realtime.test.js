import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, api, signup, connect, emit, once, sleep } from './helpers.js';

let ctx;
before(async () => { ctx = await startServer(); });
after(() => ctx.close());

async function liveSession() {
  const mentor = await signup(ctx.base, 'mentor', 'Maya');
  const student = await signup(ctx.base, 'student', 'Sam');
  const { body } = await api(ctx.base, '/api/sessions', { method: 'POST', token: mentor.token, body: { title: 'Live' } });
  await api(ctx.base, `/api/sessions/${body.session.id}/join`, { method: 'POST', token: student.token });
  await api(ctx.base, `/api/sessions/${body.session.id}/start`, { method: 'POST', token: mentor.token });
  return { mentor, student, id: body.session.id };
}

test('sockets reject missing or bad tokens', async () => {
  await assert.rejects(connect(ctx.base, undefined));
  await assert.rejects(connect(ctx.base, 'nope'));
});

test('outsiders cannot join a room', async () => {
  const { id } = await liveSession();
  const outsider = await signup(ctx.base, 'student');
  const s = await connect(ctx.base, outsider.token);
  const r = await emit(s, 'session:join', { sessionId: id });
  assert.match(r.error, /not part/);
  s.close();
});

test('code, language, cursor, chat and signaling flow between the two people', async () => {
  const { mentor, student, id } = await liveSession();
  const a = await connect(ctx.base, mentor.token);
  const b = await connect(ctx.base, student.token);
  const ja = await emit(a, 'session:join', { sessionId: id });
  assert.equal(ja.peers.length, 0);
  const joined = once(a, 'peer:joined');
  const jb = await emit(b, 'session:join', { sessionId: id });
  assert.equal(jb.peers[0].name, 'Maya');
  assert.equal((await joined).peer.name, 'Sam');

  // code sync (last write wins)
  let got = once(b, 'code:update');
  a.emit('code:change', { code: 'print(1)' });
  assert.equal((await got).code, 'print(1)');
  got = once(a, 'code:update');
  b.emit('code:change', { code: 'print(2)' });
  assert.equal((await got).code, 'print(2)');

  got = once(b, 'code:language');
  a.emit('code:language', { language: 'python' });
  assert.equal((await got).language, 'python');

  got = once(a, 'cursor:update');
  b.emit('cursor:move', { position: { lineNumber: 1, column: 3 } });
  assert.equal((await got).name, 'Sam');

  // chat is stored and delivered to both
  const bothGet = Promise.all([once(a, 'chat:message'), once(b, 'chat:message')]);
  const ack = await emit(b, 'chat:send', { body: '  hello mentor  ' });
  assert.ok(ack.ok);
  const [ma, mb] = await bothGet;
  assert.equal(ma.body, 'hello mentor');
  assert.equal(mb.sender_name, 'Sam');
  assert.match((await emit(b, 'chat:send', { body: '   ' })).error, /empty/);
  const hist = await api(ctx.base, `/api/sessions/${id}/messages`, { token: mentor.token });
  assert.ok(hist.body.messages.some((m) => m.body === 'hello mentor'));

  // WebRTC signaling relays to the other person only
  got = once(b, 'rtc:signal');
  a.emit('rtc:signal', { description: { type: 'offer', sdp: 'x' } });
  const sig = await got;
  assert.equal(sig.from, mentor.user.id);
  assert.equal(sig.description.type, 'offer');

  got = once(a, 'media:state');
  b.emit('media:state', { audio: false, video: true });
  assert.deepEqual(await got, { userId: student.user.id, audio: false, video: true });

  // refresh: student reconnects within the grace period, the state comes back
  const left = once(a, 'peer:left');
  b.close();
  assert.equal((await left).final, false);
  const b2 = await connect(ctx.base, student.token);
  const rejoined = once(a, 'peer:joined');
  const jb2 = await emit(b2, 'session:join', { sessionId: id });
  await rejoined;
  assert.equal(jb2.code, 'print(2)');
  assert.equal(jb2.language, 'python');
  await sleep(300);
  const hist2 = await api(ctx.base, `/api/sessions/${id}/messages`, { token: mentor.token });
  assert.ok(!hist2.body.messages.some((m) => m.body.includes('left')), 'quick reconnect is not announced as leaving');

  // second tab replaces the first
  const b3 = await connect(ctx.base, student.token);
  const replaced = once(b2, 'session:replaced');
  await emit(b3, 'session:join', { sessionId: id });
  await replaced;

  // mentor ends: both told, code saved
  const ended = Promise.all([once(a, 'session:ended'), once(b3, 'session:ended')]);
  await api(ctx.base, `/api/sessions/${id}/end`, { method: 'POST', token: mentor.token });
  const [ea] = await ended;
  assert.equal(ea.session.status, 'ended');
  const after = await ctx.store.getSession(id);
  assert.equal(after.code, 'print(2)');
  assert.equal((await emit(a, 'session:join', { sessionId: id })).ended, true);
  [a, b2, b3].forEach((s) => s.close());
});

test('leaving is announced and an empty live room times out', async () => {
  const { mentor, student, id } = await liveSession();
  const a = await connect(ctx.base, mentor.token);
  const b = await connect(ctx.base, student.token);
  await emit(a, 'session:join', { sessionId: id });
  await emit(b, 'session:join', { sessionId: id });
  const msg = new Promise((resolve) => a.on('chat:message', (m) => m.body.includes('left') && resolve(m)));
  b.emit('session:leave');
  assert.match((await msg).body, /Sam left/);
  a.close();
  await sleep(800); // grace (200ms) + idle timeout (300ms)
  const s = await ctx.store.getSession(id);
  assert.equal(s.status, 'ended');
});
