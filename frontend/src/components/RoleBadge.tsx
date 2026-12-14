import type { Role } from "@/lib/types";

export function RoleBadge({ role }: { role: Role }) {
  const cls = role === "mentor" ? "bg-amber-400/15 text-amber-300" : "bg-sky-400/15 text-sky-300";
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${cls}`}>{role}</span>;
}
