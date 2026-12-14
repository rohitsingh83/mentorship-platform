import { createClient } from '@supabase/supabase-js';

// Postgres store backed by Supabase. The server uses the service-role key, so the
// tables have RLS turned on with no policies: browsers can't read them directly,
// every read/write goes through this server's authorization checks.
export function createSupabaseStore(admin) {
  const must = ({ data, error }) => {
    if (error) throw new Error(`Database error: ${error.message}`);
    return data;
  };

  return {
    kind: 'supabase',
    admin,
    async getProfile(id) {
      return must(await admin.from('profiles').select('*').eq('id', id).maybeSingle());
    },
    async upsertProfile({ id, email, name, role }) {
      const existing = await this.getProfile(id);
      if (existing) return existing; // role is fixed once stored
      return must(
        await admin
          .from('profiles')
          .upsert({ id, email, name, role }, { onConflict: 'id', ignoreDuplicates: true })
          .select()
          .maybeSingle(),
      ) || this.getProfile(id);
    },
    async createSession({ mentorId, title, language }) {
      return must(
        await admin
          .from('sessions')
          .insert({ mentor_id: mentorId, title, language })
          .select()
          .single(),
      );
    },
    async getSession(id) {
      return must(await admin.from('sessions').select('*').eq('id', id).maybeSingle());
    },
    async updateSession(id, patch) {
      return must(await admin.from('sessions').update(patch).eq('id', id).select().maybeSingle());
    },
    async claimStudentSeat(id, studentId) {
      // Only fills an empty seat, so two students can't both claim it.
      must(
        await admin.from('sessions').update({ student_id: studentId }).eq('id', id).is('student_id', null),
      );
      return this.getSession(id);
    },
    async listSessionsForUser(userId) {
      return must(
        await admin
          .from('sessions')
          .select('*')
          .or(`mentor_id.eq.${userId},student_id.eq.${userId}`)
          .order('created_at', { ascending: false })
          .limit(50),
      );
    },
    async addMessage({ sessionId, senderId, senderName, kind, body }) {
      return must(
        await admin
          .from('messages')
          .insert({ session_id: sessionId, sender_id: senderId, sender_name: senderName, kind, body })
          .select()
          .single(),
      );
    },
    async listMessages(sessionId, limit = 200) {
      const rows = must(
        await admin
          .from('messages')
          .select('*')
          .eq('session_id', sessionId)
          .order('created_at', { ascending: false })
          .limit(limit),
      );
      return rows.reverse();
    },
  };
}

export function createSupabaseAdmin(url, serviceKey) {
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
