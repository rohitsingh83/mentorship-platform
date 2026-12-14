"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, Clock, Copy } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { languageLabel } from "@/lib/config";
import type { ChatMessage, Session } from "@/lib/types";
import { Navbar } from "./Navbar";
import { StatusPill } from "./StatusPill";

export function formatDuration(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}h ${m}m` : m ? `${m}m ${s}s` : `${s}s`;
}

// What participants see after a session ends: the final code and the chat transcript.
export function SessionSummary({ session }: { session: Session }) {
  const { getToken, user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    getToken()
      .then((token) => api<{ messages: ChatMessage[] }>(`/api/sessions/${session.id}/messages`, { token }))
      .then((r) => setMessages(r.messages))
      .catch(() => setMessages([]));
  }, [session.id, getToken]);

  const duration =
    session.startedAt && session.endedAt ? formatDuration(Date.parse(session.endedAt) - Date.parse(session.startedAt)) : null;

  return (
    <>
      <Navbar />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Link href="/dashboard" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Dashboard
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold text-white">{session.title}</h1>
          <StatusPill status={session.status} />
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-slate-400">
          <span>Mentor: {session.mentor?.name}</span>
          <span>Student: {session.student?.name ?? "nobody joined"}</span>
          <span>{languageLabel(session.language)}</span>
          {duration && (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" /> {duration}
            </span>
          )}
        </p>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-2">
              <h2 className="text-sm font-medium text-slate-200">Final code</h2>
              <button
                className="btn-ghost px-2.5 py-1 text-xs"
                disabled={!session.code}
                onClick={async () => {
                  await navigator.clipboard.writeText(session.code ?? "").catch(() => {});
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy code"}
              </button>
            </div>
            <pre className="max-h-[60vh] overflow-auto bg-[#1e1e1e] p-4 font-mono text-sm leading-6 text-slate-200" data-testid="final-code">
              {session.code || "// No code was written in this session."}
            </pre>
          </section>
          <section className="card flex max-h-[70vh] flex-col overflow-hidden">
            <h2 className="border-b border-white/10 px-4 py-2 text-sm font-medium text-slate-200">Chat transcript</h2>
            <div className="flex-1 space-y-2 overflow-y-auto p-4 text-sm">
              {!messages ? (
                <p className="text-slate-500">Loading…</p>
              ) : messages.length === 0 ? (
                <p className="text-slate-500">No messages.</p>
              ) : (
                messages.map((m) =>
                  m.kind === "system" ? (
                    <p key={m.id} className="text-center text-[11px] text-slate-500">{m.body}</p>
                  ) : (
                    <p key={m.id}>
                      <span className={m.sender_id === user?.id ? "text-indigo-300" : "text-pink-300"}>{m.sender_name}</span>
                      <span className="ml-2 text-[10px] text-slate-500">
                        {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                      <br />
                      <span className="whitespace-pre-wrap break-words text-slate-200">{m.body}</span>
                    </p>
                  ),
                )
              )}
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
