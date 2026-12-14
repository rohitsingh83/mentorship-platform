import { randomUUID } from 'node:crypto';

// In-memory store used for local development and tests (no Supabase needed).
export function createMemoryStore() {
  const users = new Map(); // demo auth accounts: id -> { id, email, name, role, password_hash }
  const profiles = new Map();
  const sessions = new Map();
  const messages = new Map(); // sessionId -> []
  const now = () => new Date().toISOString();

  return {
    kind: 'memory',
    async createUser({ email, name, role, passwordHash }) {
      const id = randomUUID();
      const user = { id, email, name, role, password_hash: passwordHash };
      users.set(id, user);
      return user;
    },
    async findUserByEmail(email) {
      for (const u of users.values()) if (u.email === email) return u;
      return null;
    },
    async getProfile(id) {
      return profiles.get(id) || null;
    },
    async upsertProfile({ id, email, name, role }) {
      const existing = profiles.get(id);
      if (existing) return existing; // role is fixed once stored
      const p = { id, email, name, role, created_at: now() };
      profiles.set(id, p);
      return p;
    },
    async createSession({ mentorId, title, language }) {
      const s = {
        id: randomUUID(),
        title,
        language,
        mentor_id: mentorId,
        student_id: null,
        status: 'scheduled',
        code: '',
        created_at: now(),
        started_at: null,
        ended_at: null,
      };
      sessions.set(s.id, s);
      return { ...s };
    },
    async getSession(id) {
      const s = sessions.get(id);
      return s ? { ...s } : null;
    },
    async updateSession(id, patch) {
      const s = sessions.get(id);
      if (!s) return null;
      Object.assign(s, patch);
      return { ...s };
    },
    async claimStudentSeat(id, studentId) {
      const s = sessions.get(id);
      if (!s) return null;
      if (!s.student_id) s.student_id = studentId;
      return { ...s };
    },
    async listSessionsForUser(userId) {
      return [...sessions.values()]
        .filter((s) => s.mentor_id === userId || s.student_id === userId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((s) => ({ ...s }));
    },
    async addMessage({ sessionId, senderId, senderName, kind, body }) {
      const m = {
        id: randomUUID(),
        session_id: sessionId,
        sender_id: senderId,
        sender_name: senderName,
        kind,
        body,
        created_at: now(),
      };
      if (!messages.has(sessionId)) messages.set(sessionId, []);
      messages.get(sessionId).push(m);
      return m;
    },
    async listMessages(sessionId, limit = 200) {
      return (messages.get(sessionId) || []).slice(-limit);
    },
  };
}
