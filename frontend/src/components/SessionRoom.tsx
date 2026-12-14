"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, DoorOpen, Play, Square, WifiOff, Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import type { Session } from "@/lib/types";
import { useSessionSocket } from "@/hooks/useSessionSocket";
import { useCall } from "@/hooks/useCall";
import { Brand } from "./Brand";
import { CodeEditor } from "./CodeEditor";
import { ChatPanel } from "./ChatPanel";
import { VideoPanel } from "./VideoPanel";
import { StatusPill } from "./StatusPill";
import { CopyLink } from "./CopyLink";
import { RoleBadge } from "./RoleBadge";
import { formatDuration } from "./SessionSummary";

export function SessionRoom({ initialSession }: { initialSession: Session }) {
  const { user, getToken } = useAuth();
  const router = useRouter();
  const live = useSessionSocket(initialSession.id, getToken);
  const session = live.session ?? initialSession;
  const isMentor = session.myRole === "mentor";
  const peer = live.peers[0];
  const isLive = session.status === "live" && !live.ended;
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  const call = useCall({
    socket: live.socket,
    enabled: isLive && live.connection === "connected" && !live.replaced,
    peerPresent: Boolean(peer),
    isCaller: isMentor,
    joinRev: live.initial?.rev ?? 0,
  });
  const { stopMedia } = call;

  // Release the camera as soon as the session ends.
  useEffect(() => {
    if (live.ended) stopMedia();
  }, [live.ended, stopMedia]);

  async function act(path: "start" | "end") {
    if (path === "end" && !window.confirm("End this session for both of you?")) return;
    setBusy(true);
    setActionError("");
    try {
      const { session: next } = await api<{ session: Session }>(`/api/sessions/${session.id}/${path}`, {
        method: "POST",
        token: await getToken(),
      });
      live.setSession(next);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  function leave() {
    live.leave();
    stopMedia();
    router.push("/dashboard");
  }

  if (live.ended) {
    return (
      <CenterCard title="Session ended" text={live.ended}>
        <div className="flex justify-center gap-2">
          <button className="btn-primary" onClick={() => window.location.reload()}>View summary</button>
          <Link href="/dashboard" className="btn-ghost">Dashboard</Link>
        </div>
      </CenterCard>
    );
  }
  if (live.replaced) {
    return (
      <CenterCard title="Open in another tab" text="You opened this session somewhere else, so this tab was disconnected.">
        <button className="btn-primary" onClick={live.reconnect}>Use this tab instead</button>
      </CenterCard>
    );
  }
  if (live.error && !live.session) {
    return (
      <CenterCard title="Can't open this session" text={live.error}>
        <Link href="/dashboard" className="btn-primary">Back to dashboard</Link>
      </CenterCard>
    );
  }

  const disconnected = live.connection !== "connected";
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-white/10 bg-slate-950/70 px-4 py-2">
        <Link href="/dashboard" className="text-slate-400 hover:text-white" aria-label="Back to dashboard">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="hidden sm:block"><Brand /></div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate font-medium text-white" data-testid="session-title">{session.title}</h1>
            <span data-testid="session-status"><StatusPill status={session.status} /></span>
            {session.status === "live" && session.startedAt && <Elapsed since={session.startedAt} />}
          </div>
          <p className="truncate text-xs text-slate-400">
            {session.mentor?.name} (mentor) · {session.student ? `${session.student.name} (student)` : "no student yet"} · you are{" "}
            <RoleBadge role={session.myRole!} />
          </p>
        </div>
        <span className={`flex items-center gap-1.5 text-xs ${peer ? "text-emerald-300" : "text-slate-500"}`} data-testid="peer-presence">
          <span className={`h-2 w-2 rounded-full ${peer ? "bg-emerald-400" : "bg-slate-600"}`} />
          {peer ? `${peer.name} is here` : `${isMentor ? "Student" : "Mentor"} not in the room`}
        </span>
        {isMentor && <CopyLink sessionId={session.id} />}
        {isMentor && session.status === "scheduled" && (
          <button className="btn-primary px-3 py-1.5" onClick={() => act("start")} disabled={busy || disconnected}>
            <Play className="h-4 w-4" /> Start session
          </button>
        )}
        {isMentor && session.status === "live" && (
          <button className="btn-danger px-3 py-1.5" onClick={() => act("end")} disabled={busy}>
            <Square className="h-4 w-4" /> End session
          </button>
        )}
        <button className="btn-ghost px-3 py-1.5" onClick={leave}>
          <DoorOpen className="h-4 w-4" /> Leave
        </button>
      </header>

      {(disconnected || actionError) && (
        <div className={`flex items-center gap-2 px-4 py-1.5 text-xs ${actionError ? "bg-rose-500/15 text-rose-200" : "bg-amber-500/15 text-amber-200"}`} role="status">
          {actionError ? actionError : (
            <>
              {live.connection === "connecting" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <WifiOff className="h-3.5 w-3.5" />}
              {live.connection === "connecting" ? "Connecting to the session…" : "Connection lost. Reconnecting… your code is safe on the server."}
              {live.error && ` (${live.error})`}
            </>
          )}
        </div>
      )}

      <main className="grid min-h-0 flex-1 gap-3 p-3 lg:grid-cols-[1fr_380px]">
        <div className="relative min-h-[50vh] lg:min-h-0">
          <CodeEditor socket={live.socket} initial={live.initial} readOnly={!isLive || disconnected} peerName={peer?.name} />
          {session.status === "scheduled" && (
            <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-slate-950/70 backdrop-blur-sm">
              <div className="card max-w-sm space-y-3 p-6 text-center">
                <h2 className="text-lg font-semibold text-white">{isMentor ? "Ready when you are" : "Waiting for your mentor"}</h2>
                <p className="text-sm text-slate-400">
                  {isMentor
                    ? peer
                      ? `${peer.name} is in the room. Start the session to unlock the editor and video.`
                      : "Share the invite link with your student. You can start now or wait for them to join."
                    : `${session.mentor?.name ?? "Your mentor"} will start the session. The editor and video unlock then.`}
                </p>
                {isMentor && (
                  <button className="btn-primary w-full" onClick={() => act("start")} disabled={busy || disconnected}>
                    <Play className="h-4 w-4" /> Start session
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
        <aside className="flex min-h-[70vh] flex-col gap-3 lg:min-h-0">
          <VideoPanel
            localStream={call.localStream}
            remoteStream={call.remoteStream}
            state={call.state}
            mic={call.mic}
            cam={call.cam}
            mediaError={call.mediaError}
            peerName={peer?.name}
            peerMedia={peer?.media}
            onToggle={call.toggle}
          />
          <ChatPanel socket={live.socket} messages={live.messages} meId={user!.id} disabled={disconnected} />
        </aside>
      </main>
    </div>
  );
}

function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="font-mono text-xs tabular-nums text-slate-400">{formatDuration(now - Date.parse(since))}</span>;
}

function CenterCard({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center px-4">
      <div className="card max-w-md space-y-4 p-6 text-center">
        <h1 className="text-xl font-semibold text-white">{title}</h1>
        <p className="text-sm text-slate-400">{text}</p>
        {children}
      </div>
    </main>
  );
}
