export type Role = "mentor" | "student";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface Person {
  id: string;
  name: string;
}

export type SessionStatus = "scheduled" | "live" | "ended";

export interface Session {
  id: string;
  title: string;
  language: string;
  status: SessionStatus;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  mentor: Person | null;
  student: Person | null;
  myRole: Role | null;
  code?: string;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  sender_id: string | null;
  sender_name: string;
  kind: "user" | "system";
  body: string;
  created_at: string;
}

export interface MediaState {
  audio: boolean;
  video: boolean;
}

export interface Peer extends User {
  media: MediaState;
}
