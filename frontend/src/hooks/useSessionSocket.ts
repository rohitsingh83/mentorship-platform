"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { API_URL } from "@/lib/config";
import type { ChatMessage, Peer, Session } from "@/lib/types";

export type Connection = "connecting" | "connected" | "reconnecting" | "offline";

interface JoinReply {
  error?: string;
  ended?: boolean;
  session?: Session;
  code?: string;
  language?: string;
  messages?: ChatMessage[];
  peers?: Peer[];
}

// One Socket.io connection per open session room. It (re)joins the room on every
// connect, so a dropped network or a server restart picks up where it left off.
export function useSessionSocket(sessionId: string, getToken: () => Promise<string | null>) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [session, setSession] = useState<Session | null>(null);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [initial, setInitial] = useState<{ code: string; language: string; rev: number } | null>(null);
  const [error, setError] = useState("");
  const [ended, setEnded] = useState<string | null>(null);
  const [replaced, setReplaced] = useState(false);
  const revRef = useRef(0);

  useEffect(() => {
    const s = io(API_URL, {
      auth: (cb) => {
        getToken().then((token) => cb({ token }));
      },
      transports: ["websocket", "polling"],
      reconnectionDelayMax: 5000,
    });
    setSocket(s);

    const join = () => {
      s.emit("session:join", { sessionId }, (r: JoinReply) => {
        if (r.error) {
          if (r.ended) setEnded(r.error);
          else setError(r.error);
          return;
        }
        setError("");
        setSession(r.session!);
        setPeers(r.peers ?? []);
        setMessages(r.messages ?? []);
        revRef.current += 1;
        setInitial({ code: r.code ?? "", language: r.language ?? "javascript", rev: revRef.current });
        setConnection("connected");
      });
    };

    s.on("connect", join);
    s.on("disconnect", (reason) => setConnection(reason === "io client disconnect" ? "offline" : "reconnecting"));
    s.on("connect_error", (err) => {
      setConnection("reconnecting");
      if (/token|log in|Unauthorized|Account/i.test(err.message)) setError(err.message);
    });
    s.on("session:status", ({ session: next }: { session: Session }) =>
      setSession((prev) => (prev ? { ...next, myRole: prev.myRole } : prev)),
    );
    s.on("session:ended", ({ reason }: { reason: string }) => {
      setEnded(reason);
      setSession((prev) => (prev ? { ...prev, status: "ended" } : prev));
    });
    s.on("session:replaced", () => {
      setReplaced(true);
      s.disconnect();
    });
    s.on("peer:joined", ({ peer }: { peer: Peer }) =>
      setPeers((prev) => [...prev.filter((p) => p.id !== peer.id), peer]),
    );
    s.on("peer:left", ({ userId, final }: { userId: string; final: boolean }) => {
      if (final) setPeers((prev) => prev.filter((p) => p.id !== userId));
    });
    s.on("media:state", ({ userId, audio, video }: { userId: string; audio: boolean; video: boolean }) =>
      setPeers((prev) => prev.map((p) => (p.id === userId ? { ...p, media: { audio, video } } : p))),
    );
    s.on("chat:message", (m: ChatMessage) =>
      setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m])),
    );

    return () => {
      s.removeAllListeners();
      s.disconnect();
      setSocket(null);
    };
  }, [sessionId, getToken]);

  const reconnect = useCallback(() => {
    setReplaced(false);
    socket?.connect();
  }, [socket]);

  const leave = useCallback(() => {
    socket?.emit("session:leave");
    socket?.disconnect();
  }, [socket]);

  return { socket, connection, session, setSession, peers, messages, initial, error, ended, replaced, reconnect, leave };
}
