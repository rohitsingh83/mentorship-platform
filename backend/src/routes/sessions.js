import { Router } from 'express';
import { HttpError } from '../auth.js';

export const LANGUAGES = ['javascript', 'typescript', 'python', 'java', 'cpp', 'c', 'go', 'rust', 'html', 'css', 'sql', 'plaintext'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isParticipant = (s, userId) => s.mentor_id === userId || s.student_id === userId;

// Shapes a session row for the client, adding the names of the two people.
export async function presentSession(store, s, viewer) {
  const [mentor, student] = await Promise.all([
    store.getProfile(s.mentor_id),
    s.student_id ? store.getProfile(s.student_id) : null,
  ]);
  return {
    id: s.id,
    title: s.title,
    language: s.language,
    status: s.status,
    createdAt: s.created_at,
    startedAt: s.started_at,
    endedAt: s.ended_at,
    mentor: mentor && { id: mentor.id, name: mentor.name },
    student: student && { id: student.id, name: student.name },
    myRole: viewer ? (s.mentor_id === viewer.id ? 'mentor' : s.student_id === viewer.id ? 'student' : null) : null,
  };
}

export function sessionsRouter({ store, auth, hub }) {
  const r = Router();
  r.use(auth.requireAuth);

  async function load(id) {
    if (!UUID_RE.test(id)) throw new HttpError(404, 'Session not found.');
    const s = await store.getSession(id);
    if (!s) throw new HttpError(404, 'Session not found.');
    return s;
  }

  // List my sessions (as mentor or student).
  r.get('/', async (req, res) => {
    const rows = await store.listSessionsForUser(req.user.id);
    res.json({ sessions: await Promise.all(rows.map((s) => presentSession(store, s, req.user))) });
  });

  // Mentor creates a session and gets a join link to share.
  r.post('/', async (req, res) => {
    if (req.user.role !== 'mentor') throw new HttpError(403, 'Only mentors can create sessions.');
    const title = String(req.body?.title || '').trim().slice(0, 80) || 'Mentorship session';
    const language = LANGUAGES.includes(req.body?.language) ? req.body.language : 'javascript';
    const s = await store.createSession({ mentorId: req.user.id, title, language });
    res.status(201).json({ session: await presentSession(store, s, req.user) });
  });

  // Details. Anyone logged in can peek (to see the "join" screen); full state comes over the socket.
  r.get('/:id', async (req, res) => {
    const s = await load(req.params.id);
    const session = await presentSession(store, s, req.user);
    // Participants also get the saved code (used for the summary after a session ends).
    if (session.myRole) session.code = hub.currentCode(s.id) ?? s.code;
    res.json({ session });
  });

  // Student joins via link: takes the single student seat.
  r.post('/:id/join', async (req, res) => {
    let s = await load(req.params.id);
    if (isParticipant(s, req.user.id)) return res.json({ session: await presentSession(store, s, req.user) });
    if (req.user.role !== 'student') throw new HttpError(403, 'Only students can join a session as a participant.');
    if (s.status === 'ended') throw new HttpError(410, 'This session has already ended.');
    if (s.student_id) throw new HttpError(409, 'This session already has a student. Sessions are 1-on-1.');
    s = await store.claimStudentSeat(s.id, req.user.id);
    if (s.student_id !== req.user.id) throw new HttpError(409, 'This session already has a student. Sessions are 1-on-1.');
    await hub.onStudentJoined(s, req.user);
    res.json({ session: await presentSession(store, s, req.user) });
  });

  // Mentor starts the session (editor, chat and video unlock).
  r.post('/:id/start', async (req, res) => {
    const s = await load(req.params.id);
    if (s.mentor_id !== req.user.id) throw new HttpError(403, 'Only this session\'s mentor can start it.');
    if (s.status === 'ended') throw new HttpError(410, 'This session has already ended.');
    const updated = s.status === 'live' ? s : await hub.start(s, req.user);
    res.json({ session: await presentSession(store, updated, req.user) });
  });

  // Mentor ends the session for both people.
  r.post('/:id/end', async (req, res) => {
    const s = await load(req.params.id);
    if (s.mentor_id !== req.user.id) throw new HttpError(403, 'Only this session\'s mentor can end it.');
    const updated = s.status === 'ended' ? s : await hub.end(s, `Session ended by ${req.user.name}.`);
    res.json({ session: await presentSession(store, updated, req.user) });
  });

  // Chat history (participants only).
  r.get('/:id/messages', async (req, res) => {
    const s = await load(req.params.id);
    if (!isParticipant(s, req.user.id)) throw new HttpError(403, 'You are not part of this session.');
    res.json({ messages: await store.listMessages(s.id) });
  });

  return r;
}
