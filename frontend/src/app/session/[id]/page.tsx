"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import type { Session } from "@/lib/types";
import { Spinner } from "@/components/Spinner";
import { Navbar } from "@/components/Navbar";
import { SessionRoom } from "@/components/SessionRoom";
import { SessionSummary } from "@/components/SessionSummary";
import { languageLabel } from "@/lib/config";

export default function SessionPage() {
  const { id } = useParams<{ id: string }>();
  const { user, loading, getToken } = useAuth();
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState("");
  const [joining, setJoining] = useState(false);

  const load = useCallback(async () => {
    try {
      const { session } = await api<{ session: Session }>(`/api/sessions/${id}`, { token: await getToken() });
      setSession(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the session.");
    }
  }, [id, getToken]);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace(`/login?next=/session/${id}`);
      return;
    }
    load();
  }, [loading, user, id, router, load]);

  async function join() {
    setJoining(true);
    setError("");
    try {
      const { session } = await api<{ session: Session }>(`/api/sessions/${id}/join`, { method: "POST", token: await getToken() });
      setSession(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join.");
    } finally {
      setJoining(false);
    }
  }

  if (loading || !user || (!session && !error)) return <Spinner label="Opening session…" />;

  if (session?.myRole && session.status !== "ended") return <SessionRoom initialSession={session} />;
  if (session?.myRole && session.status === "ended") return <SessionSummary session={session} />;

  // Not a participant yet, the session ended, or something went wrong.
  return (
    <>
      <Navbar />
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="card w-full max-w-md space-y-4 p-6 text-center">
          {session ? (
            <>
              <p className="text-xs uppercase tracking-wide text-slate-500">
                {session.status === "ended" ? "Session ended" : "You're invited to"}
              </p>
              <h1 className="text-xl font-semibold text-white">{session.title}</h1>
              <p className="text-sm text-slate-400">
                Mentor: {session.mentor?.name} · {languageLabel(session.language)}
                {session.student && ` · Student: ${session.student.name}`}
              </p>
              {session.status === "ended" ? (
                <p className="text-sm text-slate-400">
                  This session ended{session.endedAt ? ` at ${new Date(session.endedAt).toLocaleString()}` : ""}.
                </p>
              ) : user.role === "mentor" ? (
                <p className="text-sm text-amber-300">This session belongs to another mentor. Log in as a student to join it.</p>
              ) : session.student ? (
                <p className="text-sm text-amber-300">Another student has already joined. Sessions are 1-on-1.</p>
              ) : (
                <button className="btn-primary w-full" onClick={join} disabled={joining}>
                  {joining ? "Joining…" : "Join session"}
                </button>
              )}
            </>
          ) : null}
          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
          <Link href="/dashboard" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Back to dashboard
          </Link>
        </div>
      </main>
    </>
  );
}
