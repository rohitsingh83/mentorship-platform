import type { SessionStatus } from "@/lib/types";

const styles: Record<SessionStatus, string> = {
  scheduled: "bg-slate-400/15 text-slate-300",
  live: "bg-emerald-400/15 text-emerald-300",
  ended: "bg-rose-400/10 text-rose-300",
};
const labels: Record<SessionStatus, string> = { scheduled: "Not started", live: "Live", ended: "Ended" };

export function StatusPill({ status }: { status: SessionStatus }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${styles[status]}`}>
      {status === "live" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />}
      {labels[status]}
    </span>
  );
}
