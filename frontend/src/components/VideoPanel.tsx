"use client";

import { useEffect, useRef } from "react";
import { Mic, MicOff, Video, VideoOff, UserRound } from "lucide-react";
import type { CallState } from "@/hooks/useCall";
import type { MediaState } from "@/lib/types";

function VideoEl({ stream, muted, mirrored, testId }: { stream: MediaStream | null; muted?: boolean; mirrored?: boolean; testId: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  return (
    <video
      ref={ref}
      data-testid={testId}
      autoPlay
      playsInline
      muted={muted}
      className={`h-full w-full object-cover ${mirrored ? "-scale-x-100" : ""}`}
    />
  );
}

const stateText: Record<CallState, string> = {
  off: "Video starts when the mentor starts the session",
  waiting: "Waiting for the other person to join",
  connecting: "Connecting video…",
  connected: "Connected",
  failed: "Video connection failed. Retrying…",
};

interface Props {
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  state: CallState;
  mic: boolean;
  cam: boolean;
  mediaError: string;
  peerName?: string;
  peerMedia?: MediaState;
  onToggle: (kind: "audio" | "video") => void;
}

export function VideoPanel({ localStream, remoteStream, state, mic, cam, mediaError, peerName, peerMedia, onToggle }: Props) {
  const showRemote = state === "connected" && remoteStream && peerMedia?.video !== false;
  return (
    <section className="overflow-hidden rounded-xl border border-white/10 bg-slate-900/60">
      <div className="relative aspect-video bg-slate-950">
        {remoteStream && <div className={showRemote ? "h-full" : "hidden"}><VideoEl stream={remoteStream} testId="remote-video" /></div>}
        {!showRemote && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-sm text-slate-400">
            <UserRound className="h-10 w-10 text-slate-600" />
            {state === "connected" && peerMedia?.video === false ? `${peerName ?? "They"} turned their camera off` : stateText[state]}
          </div>
        )}
        {peerName && state !== "off" && (
          <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-md bg-black/60 px-2 py-0.5 text-xs text-white" data-testid="call-state" data-state={state}>
            {peerMedia?.audio === false && <MicOff className="h-3 w-3 text-rose-300" />}
            {peerName}
          </span>
        )}
        {localStream && (
          <div className="absolute right-2 top-2 aspect-video w-28 overflow-hidden rounded-lg border border-white/20 bg-slate-800 shadow-lg">
            {cam ? <VideoEl stream={localStream} muted mirrored testId="local-video" /> : (
              <div className="flex h-full items-center justify-center text-[10px] text-slate-400">Camera off</div>
            )}
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <p className="truncate text-xs text-amber-300">{mediaError}</p>
        <div className="flex shrink-0 gap-2">
          <button
            onClick={() => onToggle("audio")}
            disabled={!localStream?.getAudioTracks().length}
            className={`btn px-2.5 py-1.5 ${mic ? "bg-white/10 text-white hover:bg-white/20" : "bg-rose-600 text-white hover:bg-rose-500"}`}
            aria-label={mic ? "Mute microphone" : "Unmute microphone"}
            title={mic ? "Mute" : "Unmute"}
          >
            {mic ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          </button>
          <button
            onClick={() => onToggle("video")}
            disabled={!localStream?.getVideoTracks().length}
            className={`btn px-2.5 py-1.5 ${cam ? "bg-white/10 text-white hover:bg-white/20" : "bg-rose-600 text-white hover:bg-rose-500"}`}
            aria-label={cam ? "Turn camera off" : "Turn camera on"}
            title={cam ? "Camera off" : "Camera on"}
          >
            {cam ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </section>
  );
}
