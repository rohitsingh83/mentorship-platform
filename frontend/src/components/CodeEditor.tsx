"use client";

import Editor, { loader, type OnMount } from "@monaco-editor/react";
import { useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { LANGUAGES } from "@/lib/config";

// Load Monaco from our own /public folder (copied there on install) instead of a CDN.
loader.config({ paths: { vs: "/monaco/vs" } });

type MonacoEditor = Parameters<OnMount>[0];
type Monaco = Parameters<OnMount>[1];

const SEND_EVERY_MS = 80; // throttle: at most ~12 full-document updates a second
const CURSOR_EVERY_MS = 120;

function throttle<A extends unknown[]>(fn: (...a: A) => void, ms: number) {
  let last = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: A | null = null;
  const run = () => {
    last = Date.now();
    timer = null;
    if (pending) fn(...pending);
    pending = null;
  };
  const t = (...a: A) => {
    pending = a;
    const wait = ms - (Date.now() - last);
    if (wait <= 0) run();
    else if (!timer) timer = setTimeout(run, wait);
  };
  t.flush = () => {
    if (timer) clearTimeout(timer);
    if (pending) run();
  };
  t.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    pending = null;
  };
  return t;
}

interface Props {
  socket: Socket | null;
  initial: { code: string; language: string; rev: number } | null;
  readOnly: boolean;
  peerName?: string;
}

// The shared editor. Sync is whole-document, last-write-wins (as the brief asks, no CRDT):
// local edits are sent (throttled) and remote ones are applied as a minimal edit, so the
// local cursor doesn't jump.
export function CodeEditor({ socket, initial, readOnly, peerName }: Props) {
  const editorRef = useRef<MonacoEditor | null>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const applyingRemote = useRef(false);
  const decorations = useRef<string[]>([]);
  const [language, setLanguage] = useState(initial?.language ?? "javascript");
  const [peerLine, setPeerLine] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const socketRef = useRef(socket);
  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  const sendCode = useRef(throttle((s: Socket, code: string) => s.emit("code:change", { code }), SEND_EVERY_MS));
  const sendCursor = useRef(
    throttle((s: Socket, position: unknown, selection: unknown) => s.emit("cursor:move", { position, selection }), CURSOR_EVERY_MS),
  );

  // Apply text from the other person: replace only the part that differs.
  function applyRemote(code: string) {
    const model = editorRef.current?.getModel();
    if (!model) return;
    const current = model.getValue();
    if (current === code) return;
    let start = 0;
    while (start < current.length && start < code.length && current[start] === code[start]) start++;
    let endCur = current.length;
    let endNew = code.length;
    while (endCur > start && endNew > start && current[endCur - 1] === code[endNew - 1]) {
      endCur--;
      endNew--;
    }
    const from = model.getPositionAt(start);
    const to = model.getPositionAt(endCur);
    applyingRemote.current = true;
    try {
      model.pushEditOperations(
        editorRef.current!.getSelections(),
        [{ range: { startLineNumber: from.lineNumber, startColumn: from.column, endLineNumber: to.lineNumber, endColumn: to.column }, text: code.slice(start, endNew), forceMoveMarkers: true }],
        () => null,
      );
    } finally {
      applyingRemote.current = false;
    }
  }

  // New join state (first load or after a reconnect): the server's copy wins.
  useEffect(() => {
    if (!initial || !ready) return;
    sendCode.current.cancel();
    applyRemote(initial.code);
    setLanguage(initial.language);
  }, [initial, ready]);

  useEffect(() => {
    if (!socket) return;
    const onCode = ({ code }: { code: string }) => applyRemote(code);
    const onLang = ({ language }: { language: string }) => setLanguage(language);
    const onCursor = ({ position, selection }: { position?: { lineNumber: number; column: number }; selection?: { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number } }) => {
      const editor = editorRef.current;
      if (!editor || !position) return;
      setPeerLine(position.lineNumber);
      const ranges = [
        {
          range: { startLineNumber: position.lineNumber, startColumn: position.column, endLineNumber: position.lineNumber, endColumn: position.column },
          options: { beforeContentClassName: "remote-cursor", stickiness: 1 },
        },
      ];
      if (selection && (selection.startLineNumber !== selection.endLineNumber || selection.startColumn !== selection.endColumn)) {
        ranges.push({ range: selection, options: { className: "remote-selection" } as never });
      }
      decorations.current = editor.deltaDecorations(decorations.current, ranges);
    };
    const onPeerLeft = () => {
      setPeerLine(null);
      if (editorRef.current) decorations.current = editorRef.current.deltaDecorations(decorations.current, []);
    };
    socket.on("code:update", onCode);
    socket.on("code:language", onLang);
    socket.on("cursor:update", onCursor);
    socket.on("peer:left", onPeerLeft);
    return () => {
      socket.off("code:update", onCode);
      socket.off("code:language", onLang);
      socket.off("cursor:update", onCursor);
      socket.off("peer:left", onPeerLeft);
    };
  }, [socket]);

  const onMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    editor.onDidChangeCursorSelection((e) => {
      const s = socketRef.current;
      if (s && !applyingRemote.current) {
        const p = e.selection.getPosition();
        sendCursor.current(s, { lineNumber: p.lineNumber, column: p.column }, {
          startLineNumber: e.selection.startLineNumber,
          startColumn: e.selection.startColumn,
          endLineNumber: e.selection.endLineNumber,
          endColumn: e.selection.endColumn,
        });
      }
    });
    setReady(true);
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-[#1e1e1e]">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-slate-900/80 px-3 py-2">
        <div className="flex items-center gap-2">
          <label htmlFor="lang" className="text-xs text-slate-400">Language</label>
          <select
            id="lang"
            className="rounded-md border border-white/10 bg-slate-800 px-2 py-1 text-xs text-slate-100"
            value={language}
            disabled={readOnly}
            onChange={(e) => {
              setLanguage(e.target.value);
              socket?.emit("code:language", { language: e.target.value });
            }}
          >
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>{l.label}</option>
            ))}
          </select>
        </div>
        <span className="truncate text-xs text-pink-300" data-testid="peer-cursor">
          {peerName && peerLine ? `${peerName} is on line ${peerLine}` : ""}
        </span>
      </div>
      <div className="min-h-0 flex-1" data-testid="editor">
        <Editor
          theme="vs-dark"
          language={language}
          defaultValue={initial?.code ?? ""}
          onMount={onMount}
          onChange={(value) => {
            if (applyingRemote.current || !socket) return;
            sendCode.current(socket, value ?? "");
          }}
          loading={<span className="text-sm text-slate-400">Loading editor…</span>}
          options={{
            readOnly,
            minimap: { enabled: false },
            fontSize: 14,
            fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
            scrollBeyondLastLine: false,
            automaticLayout: true,
            tabSize: 2,
            padding: { top: 12 },
          }}
        />
      </div>
    </div>
  );
}
