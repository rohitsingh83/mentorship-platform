"use client";

import { useEffect, useRef, useState } from "react";
import { SendHorizontal } from "lucide-react";
import type { Socket } from "socket.io-client";
import type { ChatMessage } from "@/lib/types";

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function ChatPanel({ socket, messages, meId, disabled }: { socket: Socket | null; messages: ChatMessage[]; meId: string; disabled: boolean }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || !socket) return;
    setSending(true);
    setError("");
    const timer = setTimeout(() => {
      setSending(false);
      setError("Not sent. Check your connection.");
    }, 8000);
    socket.emit("chat:send", { body }, (r: { ok?: boolean; error?: string }) => {
      clearTimeout(timer);
      setSending(false);
      if (r?.error) setError(r.error);
      else setText("");
    });
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-white/10 bg-slate-900/60">
      <h2 className="border-b border-white/10 px-3 py-2 text-sm font-medium text-slate-200">Chat</h2>
      <div ref={listRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3" data-testid="chat-list">
        {messages.length === 0 && <p className="py-6 text-center text-xs text-slate-500">No messages yet.</p>}
        {messages.map((m) =>
          m.kind === "system" ? (
            <p key={m.id} className="text-center text-[11px] text-slate-500">
              {m.body} · {time(m.created_at)}
            </p>
          ) : (
            <div key={m.id} className={`flex flex-col ${m.sender_id === meId ? "items-end" : "items-start"}`}>
              <div
                className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-1.5 text-sm ${
                  m.sender_id === meId ? "rounded-br-sm bg-indigo-500 text-white" : "rounded-bl-sm bg-slate-800 text-slate-100"
                }`}
              >
                {m.body}
              </div>
              <span className="mt-0.5 text-[10px] text-slate-500">
                {m.sender_id === meId ? "You" : m.sender_name} · {time(m.created_at)}
              </span>
            </div>
          ),
        )}
      </div>
      <form onSubmit={send} className="border-t border-white/10 p-2">
        {error && <p className="mb-1 px-1 text-xs text-rose-300">{error}</p>}
        <div className="flex gap-2">
          <input
            className="input py-1.5"
            placeholder={disabled ? "Chat opens when you're connected" : "Type a message"}
            value={text}
            maxLength={2000}
            disabled={disabled}
            onChange={(e) => setText(e.target.value)}
            aria-label="Message"
          />
          <button className="btn-primary px-3" disabled={disabled || sending || !text.trim()} aria-label="Send">
            <SendHorizontal className="h-4 w-4" />
          </button>
        </div>
      </form>
    </section>
  );
}
