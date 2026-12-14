"use client";

import { useState } from "react";
import { Check, Link2 } from "lucide-react";

export function CopyLink({ sessionId, className = "" }: { sessionId: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={`btn-ghost px-3 py-1.5 ${className}`}
      onClick={async () => {
        const url = `${window.location.origin}/session/${sessionId}`;
        try {
          await navigator.clipboard.writeText(url);
        } catch {
          window.prompt("Copy this link:", url);
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Link2 className="h-4 w-4" />}
      {copied ? "Copied" : "Copy invite link"}
    </button>
  );
}
