"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Plus, LogIn, ArrowRight } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Spinner } from "@/components/Spinner";
import { CopyLink } from "@/components/CopyLink";
import { StatusPill } from "@/components/StatusPill";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { LANGUAGES, languageLabel } from "@/lib/config";
import type { Session } from "@/lib/types";

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export default function DashboardPage() {
  const { user, loading, getToken } = useAuth();
  const router = useRouter();
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const { sessions } = await api<{ sessions: Session[] }>("/api/sessions", { token: await getToken() });
      setSessions(sessions);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load sessions.");
    }
  }, [getToken]);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login?next=/dashboard");
      return;
    }
    refresh();
  }, [loading, user, router, refresh]);

  if (loading || !user) return <Spinner />;

  return (
    <>
      <Navbar />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <h1 className="text-2xl font-semibold text-white">Hi, {user.name.split(" ")[0]}</h1>
        <p className="mt-1 text-slate-400">
          {user.role === "mentor"
            ? "Create a session, send the invite link to your student, and start when you're both in."
            : "Open the invite link your mentor sent you, or paste it below."}
        </p>

        <div className="mt-6 grid gap-6 lg:grid-cols-[360px_1fr]">
          {user.role === "mentor" ? <CreateSession onCreated={refresh} /> : <JoinSession />}

          <section className="card p-5">
            <h2 className="mb-4 font-medium text-white">Your sessions</h2>
            {error && <p className="mb-3 text-sm text-rose-300">{error}</p>}
            {!sessions ? (
              <Spinner />
            ) : sessions.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                {user.role === "mentor" ? "No sessions yet. Create your first one." : "You haven't joined any sessions yet."}
              </p>
            ) : (
              <ul className="divide-y divide-white/5" data-testid="session-list">
                {sessions.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium text-slate-100">{s.title}</span>
                        <StatusPill status={s.status} />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {languageLabel(s.language)} ·{" "}
                        {user.role === "mentor"
                          ? s.student
                            ? `with ${s.student.name}`
                            : "waiting for a student"
                          : `with ${s.mentor?.name ?? "mentor"}`}{" "}
                        · {new Date(s.createdAt).toLocaleString()}
                      </p>
                    </div>
                    {user.role === "mentor" && s.status !== "ended" && <CopyLink sessionId={s.id} />}
                    <Link href={`/session/${s.id}`} className={s.status === "ended" ? "btn-ghost px-3 py-1.5" : "btn-primary px-3 py-1.5"}>
                      {s.status === "ended" ? "View" : "Open"} <ArrowRight className="h-4 w-4" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
    </>
  );
}

function CreateSession({ onCreated }: { onCreated: () => void }) {
  const { getToken } = useAuth();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [language, setLanguage] = useState("javascript");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { session } = await api<{ session: Session }>("/api/sessions", {
        method: "POST",
        token: await getToken(),
        body: { title, language },
      });
      onCreated();
      router.push(`/session/${session.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the session.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card h-fit space-y-4 p-5">
      <h2 className="font-medium text-white">New session</h2>
      <div>
        <label className="label" htmlFor="title">Title</label>
        <input id="title" className="input" placeholder="e.g. Binary search practice" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
      </div>
      <div>
        <label className="label" htmlFor="language">Starting language</label>
        <select id="language" className="input" value={language} onChange={(e) => setLanguage(e.target.value)}>
          {LANGUAGES.map((l) => (
            <option key={l.id} value={l.id}>{l.label}</option>
          ))}
        </select>
      </div>
      {error && <p className="text-sm text-rose-300">{error}</p>}
      <button className="btn-primary w-full" disabled={busy}>
        <Plus className="h-4 w-4" /> {busy ? "Creating…" : "Create session"}
      </button>
    </form>
  );
}

function JoinSession() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className="card h-fit space-y-4 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const id = value.match(UUID_RE)?.[0];
        if (!id) return setError("That doesn't look like a session link.");
        router.push(`/session/${id}`);
      }}
    >
      <h2 className="font-medium text-white">Join a session</h2>
      <div>
        <label className="label" htmlFor="link">Invite link</label>
        <input id="link" className="input" placeholder="Paste the link from your mentor" value={value} onChange={(e) => { setValue(e.target.value); setError(""); }} />
      </div>
      {error && <p className="text-sm text-rose-300">{error}</p>}
      <button className="btn-primary w-full">
        <LogIn className="h-4 w-4" /> Join
      </button>
    </form>
  );
}
