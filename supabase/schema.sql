-- Mentorship platform schema. Run once in the Supabase SQL editor.
-- The Node server reads/writes these tables with the service-role key. RLS is on with
-- no policies, so the public anon key in the browser can't touch them directly.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text not null,
  role text not null check (role in ('mentor', 'student')),
  created_at timestamptz not null default now()
);

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Mentorship session',
  language text not null default 'javascript',
  mentor_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid references public.profiles (id) on delete set null,
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'ended')),
  code text not null default '',
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz
);
create index if not exists sessions_mentor_idx on public.sessions (mentor_id, created_at desc);
create index if not exists sessions_student_idx on public.sessions (student_id, created_at desc);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  sender_name text not null,
  kind text not null default 'user' check (kind in ('user', 'system')),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists messages_session_idx on public.messages (session_id, created_at);

alter table public.profiles enable row level security;
alter table public.sessions enable row level security;
alter table public.messages enable row level security;
