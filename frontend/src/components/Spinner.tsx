import { Loader2 } from "lucide-react";

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-1 items-center justify-center gap-2 p-10 text-slate-400">
      <Loader2 className="h-5 w-5 animate-spin" /> {label ?? "Loading…"}
    </div>
  );
}
