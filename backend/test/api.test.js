import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, api, signup } from './helpers.js';

let ctx;
before(async () => { ctx = await startServer(); });
after(() => ctx.close());

test('health reports memory storage', async () => {
  const r = await api(ctx.base, '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.storage, 'memory');
});

test('signup validates input and login works', async () => {
  let r = await api(ctx.base, '/api/auth/signup', { method: 'POST', body: { email: 'bad', name: 'x', password: 'secret123', role: 'mentor' } });
  assert.equal(r.status, 400);
  r = await api(ctx.base, '/api/auth/signup', { method: 'POST', body: { email: 'a@b.co', name: 'x', password: 'secret123', role: 'admin' } });
  assert.equal(r.status, 400);
  const m = await signup(ctx.base, 'mentor', 'Maya');
  assert.equal(m.user.role, 'mentor');
  r = await api(ctx.base, '/api/auth/signup', { method: 'POST', body: { email: m.email, name: 'x', password: 'secret123', role: 'mentor' } });
  assert.equal(r.status, 409);
  r = await api(ctx.base, '/api/auth/login', { method: 'POST', body: { email: m.email, password: 'wrong' } });
  assert.equal(r.status, 401);
  r = await api(ctx.base, '/api/auth/login', { method: 'POST', body: { email: m.email, password: 'secret123' } });
  assert.equal(r.status, 200);
  r = await api(ctx.base, '/api/auth/me', { token: r.body.token });
  assert.equal(r.body.user.name, 'Maya');
});

test('protected routes need a valid token', async () => {
  assert.equal((await api(ctx.base, '/api/sessions')).status, 401);
  assert.equal((await api(ctx.base, '/api/sessions', { token: 'garbage' })).status, 401);
});

test('session lifecycle and authorization checks', async () => {
  const mentor = await signup(ctx.base, 'mentor');
  const student = await signup(ctx.base, 'student');
  const student2 = await signup(ctx.base, 'student');
  const otherMentor = await signup(ctx.base, 'mentor');

  // only mentors create
  let r = await api(ctx.base, '/api/sessions', { method: 'POST', token: student.token, body: { title: 'x' } });
  assert.equal(r.status, 403);
  r = await api(ctx.base, '/api/sessions', { method: 'POST', token: mentor.token, body: { title: 'Arrays 101', language: 'python' } });
  assert.equal(r.status, 201);
  const s = r.body.session;
  assert.equal(s.status, 'scheduled');
  assert.equal(s.language, 'python');
  assert.equal(s.myRole, 'mentor');

  // bad ids
  assert.equal((await api(ctx.base, '/api/sessions/not-a-uuid', { token: mentor.token })).status, 404);

  // another mentor can't take the student seat, start or end
  assert.equal((await api(ctx.base, `/api/sessions/${s.id}/join`, { method: 'POST', token: otherMentor.token })).status, 403);
  assert.equal((await api(ctx.base, `/api/sessions/${s.id}/start`, { method: 'POST', token: otherMentor.token })).status, 403);

  // student joins via link; a second student is refused (1-on-1)
  r = await api(ctx.base, `/api/sessions/${s.id}/join`, { method: 'POST', token: student.token });
  assert.equal(r.status, 200);
  assert.equal(r.body.session.myRole, 'student');
  assert.equal(r.body.session.student.id, student.user.id);
  assert.equal((await api(ctx.base, `/api/sessions/${s.id}/join`, { method: 'POST', token: student2.token })).status, 409);
  // joining again is fine
  assert.equal((await api(ctx.base, `/api/sessions/${s.id}/join`, { method: 'POST', token: student.token })).status, 200);

  // student can't start or end
  assert.equal((await api(ctx.base, `/api/sessions/${s.id}/start`, { method: 'POST', token: student.token })).status, 403);
  r = await api(ctx.base, `/api/sessions/${s.id}/start`, { method: 'POST', token: mentor.token });
  assert.equal(r.body.session.status, 'live');

  // both see it in their list; outsiders can't read messages
  assert.equal((await api(ctx.base, '/api/sessions', { token: student.token })).body.sessions[0].id, s.id);
  assert.equal((await api(ctx.base, `/api/sessions/${s.id}/messages`, { token: student2.token })).status, 403);
  r = await api(ctx.base, `/api/sessions/${s.id}/messages`, { token: student.token });
  assert.ok(r.body.messages.some((m) => m.kind === 'system' && m.body.includes('started')));

  // participants see the code, outsiders don't
  assert.equal(typeof (await api(ctx.base, `/api/sessions/${s.id}`, { token: student.token })).body.session.code, 'string');
  assert.equal((await api(ctx.base, `/api/sessions/${s.id}`, { token: student2.token })).body.session.code, undefined);

  r = await api(ctx.base, `/api/sessions/${s.id}/end`, { method: 'POST', token: mentor.token });
  assert.equal(r.body.session.status, 'ended');
  assert.equal((await api(ctx.base, `/api/sessions/${s.id}/start`, { method: 'POST', token: mentor.token })).status, 410);
});
