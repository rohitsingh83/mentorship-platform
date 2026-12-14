# PairUp: 1-on-1 Mentorship Platform

A web app where a **mentor** and a **student** meet in a private session with a **live video call**, a **chat**, and a **shared code editor** that both can type in at the same time.

> Built a real-time 1-on-1 mentoring platform with authentication, session-based collaboration, a live code editor using sockets, an integrated chat system, and WebRTC-based video calling.

![Live session](docs/screenshots/session-mentor.png)

## Features

| Area | What it does |
| --- | --- |
| **Auth & roles** | Sign up / log in with Supabase Auth, protected by a **Cloudflare Turnstile** bot check (the server verifies the token before creating the account or accepting the login). Pick **mentor** or **student** at signup; the role is stored in `profiles` and can't be changed afterwards. `/dashboard` and `/session/*` are protected by Next.js route protection (`src/proxy.ts`). The socket server checks the user's JWT on every connection. |
| **Sessions** | A mentor creates a session and shares the invite link. The first student who opens it takes the single student seat (strictly 1-on-1). The mentor starts and ends the session. The dashboard shows each session's status (not started / live / ended). |
| **Shared code editor** | Monaco editor (the VS Code editor) with 12 languages. Edits sync in real time over Socket.io, **throttled** to about 12 updates a second, with **last-write-wins** on the whole document (no CRDT, as the brief asks). Remote edits are applied as a minimal diff so your cursor doesn't jump. **Cursor sync**: you see the other person's cursor and selection. The code is saved to the database. |
| **Chat** | Chat per session with timestamps and **system messages** (joined, started, left, ended). Messages are stored in the database and reload after a refresh. |
| **Video call** | 1-on-1 WebRTC call with **mic and camera toggles**. SDP offers/answers and ICE candidates are exchanged through Socket.io (signaling); the audio and video then go directly between the two browsers. Out of scope on purpose: recording, group calls, screen sharing. |
| **Session summary** | After a session ends, both people can open it from the dashboard to see the final code (with a copy button), the chat transcript and how long it lasted. A live timer shows in the room while it runs. |
| **Edge cases** | **Refresh / network drop**: the socket reconnects, rejoins the room, gets the latest code and chat, and the call restarts on its own. A short drop is not announced as "left". **Leave mid-session**: the other person is told. **Same account in two tabs**: the newest tab wins. **Timeout**: a live session ends automatically when nobody has been in the room for 10 minutes. **No camera**: you join with audio only or receive-only. |

## Architecture

```
 Browser (Next.js on Vercel)                         Node server (Render)
 ┌───────────────────────────┐   REST (JWT)    ┌──────────────────────────┐
 │ Supabase Auth (login)     │ ──────────────▶ │ Express: /api/sessions   │
 │ Dashboard / Session room  │                 │   create, join, start,   │
 │  ├ Monaco editor          │ ◀────────────▶  │   end, messages          │
 │  ├ Chat panel             │   Socket.io     │ Socket.io hub:           │
 │  └ Video (WebRTC)         │   (JWT in       │   code sync, cursors,    │
 └─────────────┬─────────────┘   handshake)    │   chat, RTC signaling,   │
               │                                │   presence, timeouts     │
               │ WebRTC media (peer-to-peer)    └────────────┬─────────────┘
               ▼                                             │ service role
         the other browser                       Supabase Postgres
                                                 profiles · sessions · messages
```

- **Frontend** (`frontend/`): Next.js 16, React 19, Tailwind 4, `@monaco-editor/react` (Monaco is served from our own `/public`, no CDN), `socket.io-client`, `@supabase/ssr`.
- **Backend** (`backend/`): Node 22, Express 5, Socket.io 4, `@supabase/supabase-js`. WebSockets need a long-running server, which is why it runs on Render instead of Vercel.
- **Database** (`supabase/schema.sql`): `profiles`, `sessions`, `messages`. RLS is on with no policies, so the browser's public key can't read the tables directly. Every read and write goes through the server's authorization checks.

### How the editor sync works
1. You type → Monaco `onChange` → a throttled `code:change` with the full document.
2. The server stores it as the room's current code (last write wins) and sends `code:update` to the other person. It saves to the database 1.5 s after the last change, and right away when a session ends or the room empties.
3. The receiver computes the changed range (common prefix/suffix) and applies only that edit, so their cursor stays put.

### How the video call connects
The **mentor always makes the offer** and the **student always answers**. Each attempt has its own `callId`, so stale messages from an older attempt (for example, after a refresh) are ignored. ICE candidates that arrive early are buffered. If the connection fails, a new attempt starts automatically. STUN uses Google's public servers. For strict networks you can add a TURN server with the `NEXT_PUBLIC_TURN_*` variables.

## API

Endpoints other than signup and login need `Authorization: Bearer <access token>`.

| Method | Path | Who | What |
| --- | --- | --- | --- |
| POST | `/api/auth/signup` | public | `{ name, email, password, role, captchaToken }`, Turnstile-checked |
| POST | `/api/auth/login` | public | `{ email, password, captchaToken }`, Turnstile-checked |
| GET | `/api/auth/me` | any | The current user and role |
| GET | `/api/sessions` | any | My sessions |
| POST | `/api/sessions` | mentor | Create `{ title, language }` |
| GET | `/api/sessions/:id` | any | Session details (for the join screen) |
| POST | `/api/sessions/:id/join` | student | Take the student seat (409 if taken) |
| POST | `/api/sessions/:id/start` | that mentor | Go live |
| POST | `/api/sessions/:id/end` | that mentor | End for both people |
| GET | `/api/sessions/:id/messages` | participants | Chat history |

**Socket events.** Client → server: `session:join`, `code:change`, `code:language`, `cursor:move`, `chat:send`, `rtc:signal`, `media:state`, `session:leave`. Server → client: `peer:joined`, `peer:left`, `code:update`, `code:language`, `cursor:update`, `chat:message`, `rtc:signal`, `media:state`, `session:status`, `session:ended`, `session:replaced`.

## Run it locally (no accounts needed)

Without Supabase settings, the app runs in **demo mode**: the server keeps data in memory and issues its own JWTs.

```bash
# terminal 1
cd backend && npm install && npm run dev          # http://localhost:4000

# terminal 2
cd frontend && npm install && npm run dev         # http://localhost:3000
```

Open two browser windows (one normal, one private), sign up as a mentor in one and as a student in the other, create a session, and paste the link into the student window.

To use Supabase locally instead, copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env.local` and fill in the keys.

## Tests

```bash
cd backend && npm test               # 8 tests: auth, roles, session rules, socket sync, chat, signaling, refresh, timeout
cd frontend && npm run test:e2e      # Playwright, two browsers with fake cameras: full session, refresh, 1-on-1 limit
```

The end-to-end test signs up a mentor and a student, creates and joins a session, types in both editors, chats both ways, checks that the **video call connects and plays**, refreshes the student mid-session, and ends the session. GitHub Actions runs both suites on every push.

## Deploy

1. **Supabase**: create a project and run `supabase/schema.sql` in the SQL editor. Accounts are created by the server (already confirmed), so no email setup is needed. Optional hardening: turn off *Allow new users to sign up* so accounts can only be created through the app's Turnstile-checked signup.
2. **Cloudflare Turnstile**: *Turnstile → Add widget*, add your Vercel domain (and `localhost`), mode *Managed*. You get a site key and a secret key.
3. **Render** (backend): *New → Blueprint* → this repo (uses `render.yaml`). Set `CLIENT_ORIGIN` (your Vercel URL), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (the Supabase secret key), `TURNSTILE_SECRET_KEY`.
4. **Vercel** (frontend): import the repo with root directory `frontend`. Set `NEXT_PUBLIC_API_URL` (the Render URL), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.

Render's free plan sleeps after 15 minutes without traffic, so the first request after a break takes about a minute. Open the app a minute before a demo.

## Screenshots

| Landing | Sign up with a role |
| --- | --- |
| ![Landing](docs/screenshots/landing.png) | ![Signup](docs/screenshots/signup.png) |
| **Dashboard** | **Waiting room** |
| ![Dashboard](docs/screenshots/dashboard.png) | ![Waiting room](docs/screenshots/waiting-room.png) |

## Project structure

```
backend/
  src/server.js          HTTP + Socket.io bootstrap
  src/app.js             Express app, error handling
  src/auth.js            Supabase / demo JWT verification, roles
  src/routes/            /api/auth, /api/sessions (REST + authorization)
  src/realtime/hub.js    rooms: presence, code sync, chat, signaling, timeouts
  src/store/             memory store (dev/tests) and Supabase store
  test/                  node:test suites
frontend/
  src/proxy.ts           route protection
  src/lib/auth.tsx       auth context (Supabase or demo)
  src/hooks/             useSessionSocket, useCall (WebRTC)
  src/components/        CodeEditor, ChatPanel, VideoPanel, SessionRoom, ...
  e2e/                   Playwright tests
supabase/schema.sql      tables + RLS
render.yaml              Render blueprint
```
