"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { iceServers } from "@/lib/config";

export type CallState = "off" | "waiting" | "connecting" | "connected" | "failed";

interface Options {
  socket: Socket | null;
  enabled: boolean; // session is live and I'm connected to the room
  peerPresent: boolean;
  isCaller: boolean; // the mentor always places the call, the student answers
  joinRev: number; // changes every time we (re)join the room
}

type Signal =
  | { type: "offer" | "answer"; callId: string; description: RTCSessionDescriptionInit }
  | { type: "candidate"; callId: string; candidate: RTCIceCandidateInit }
  | { type: "restart" };

// 1-on-1 WebRTC call. Socket.io carries the signaling (SDP offer/answer + ICE
// candidates); audio and video then flow directly between the two browsers.
//
// To keep it simple and race-free, the mentor always makes the offer and the
// student always answers. Every attempt has its own callId, so late messages from
// an older attempt (e.g. after a refresh) are ignored.
export function useCall({ socket, enabled, peerPresent, isCaller, joinRev }: Options) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [state, setState] = useState<CallState>("off");
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [mediaError, setMediaError] = useState("");
  const [mediaReady, setMediaReady] = useState(false); // camera request finished (granted or not)

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const callIdRef = useRef<string | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const pendingCandidates = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const pendingOffer = useRef<{ callId: string; description: RTCSessionDescriptionInit } | null>(null);
  const restartRef = useRef<() => void>(() => {});
  const startTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef({ socket, enabled, peerPresent, isCaller, mediaReady });
  useEffect(() => {
    live.current = { socket, enabled, peerPresent, isCaller, mediaReady };
  });

  const send = (data: Signal) => live.current.socket?.emit("rtc:signal", data);

  const closePeer = useCallback(() => {
    const pc = pcRef.current;
    pcRef.current = null;
    callIdRef.current = null;
    if (retryTimer.current) clearTimeout(retryTimer.current);
    if (pc) {
      pc.ontrack = pc.onicecandidate = pc.onconnectionstatechange = null;
      pc.close();
    }
    setRemoteStream(null);
  }, []);

  const createPeer = useCallback((callId: string) => {
    closePeer();
    const pc = new RTCPeerConnection({ iceServers: iceServers() });
    pcRef.current = pc;
    callIdRef.current = callId;
    setState("connecting");

    const local = localRef.current;
    if (local) local.getTracks().forEach((t) => pc.addTrack(t, local));
    // Always be ready to receive both kinds, even with no camera/mic of our own.
    if (!local?.getAudioTracks().length) pc.addTransceiver("audio", { direction: "recvonly" });
    if (!local?.getVideoTracks().length) pc.addTransceiver("video", { direction: "recvonly" });

    pc.ontrack = (e) => {
      setRemoteStream((prev) => {
        const stream = prev ?? new MediaStream();
        if (!stream.getTracks().includes(e.track)) stream.addTrack(e.track);
        return new MediaStream(stream.getTracks());
      });
    };
    pc.onicecandidate = (e) => {
      if (e.candidate) send({ type: "candidate", callId, candidate: e.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (pcRef.current !== pc) return;
      const s = pc.connectionState;
      if (s === "connected") setState("connected");
      else if (s === "connecting" || s === "new") setState("connecting");
      else if (s === "failed" || s === "disconnected") {
        setState(s === "failed" ? "failed" : "connecting");
        // Give a blip a moment to recover, then start over with a fresh call.
        if (retryTimer.current) clearTimeout(retryTimer.current);
        retryTimer.current = setTimeout(() => {
          if (pcRef.current === pc && pc.connectionState !== "connected") {
            if (live.current.isCaller) restartRef.current();
            else send({ type: "restart" });
          }
        }, s === "failed" ? 1000 : 5000);
      }
    };
    return pc;
  }, [closePeer]);

  const flushCandidates = async (pc: RTCPeerConnection, callId: string) => {
    const list = pendingCandidates.current.get(callId) ?? [];
    pendingCandidates.current.delete(callId);
    for (const c of list) await pc.addIceCandidate(c).catch(() => {});
  };

  // Caller: start a brand-new call attempt.
  const startCall = useCallback(async () => {
    const { enabled, peerPresent, mediaReady, isCaller } = live.current;
    if (!isCaller || !enabled || !peerPresent || !mediaReady) return;
    const callId = crypto.randomUUID();
    pendingCandidates.current.clear();
    const pc = createPeer(callId);
    try {
      const offer = await pc.createOffer();
      if (pcRef.current !== pc) return;
      await pc.setLocalDescription(offer);
      send({ type: "offer", callId, description: offer });
    } catch (err) {
      console.warn("Could not create the call offer", err);
    }
  }, [createPeer]);

  // Several triggers can fire together (peer joined + state change); start once.
  const scheduleStart = useCallback(() => {
    if (startTimer.current) clearTimeout(startTimer.current);
    startTimer.current = setTimeout(() => {
      startTimer.current = null;
      startCall();
    }, 50);
  }, [startCall]);
  useEffect(() => {
    restartRef.current = scheduleStart;
  }, [scheduleStart]);

  // Callee: answer an offer once our own camera request has finished.
  const answerOffer = useCallback(async () => {
    const offer = pendingOffer.current;
    if (!offer || !live.current.mediaReady) return;
    pendingOffer.current = null;
    const pc = createPeer(offer.callId);
    try {
      await pc.setRemoteDescription(offer.description);
      await flushCandidates(pc, offer.callId);
      const answer = await pc.createAnswer();
      if (pcRef.current !== pc) return;
      await pc.setLocalDescription(answer);
      send({ type: "answer", callId: offer.callId, description: answer });
    } catch (err) {
      console.warn("Could not answer the call", err);
    }
  }, [createPeer]);

  // Ask for camera + mic once the session is live.
  useEffect(() => {
    if (!enabled || localRef.current || mediaReady) return;
    let cancelled = false;
    (async () => {
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { width: 640, height: 360 } });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          setMediaError("Camera not available. You're in with audio only.");
        } catch {
          setMediaError("Camera and mic are blocked or missing. You can still see and hear the other person.");
        }
      }
      if (cancelled) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }
      localRef.current = stream;
      setLocalStream(stream);
      const audio = Boolean(stream?.getAudioTracks().length);
      const video = Boolean(stream?.getVideoTracks().length);
      setMic(audio);
      setCam(video);
      live.current.socket?.emit("media:state", { audio, video });
      setMediaReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, mediaReady]);

  // Start / stop the call as the session, the other person and our media change.
  useEffect(() => {
    if (!enabled) {
      closePeer();
      setState("off");
      return;
    }
    if (!peerPresent) {
      closePeer();
      setState("waiting");
      return;
    }
    if (isCaller) scheduleStart();
    else answerOffer();
  }, [enabled, peerPresent, mediaReady, joinRev, isCaller, closePeer, scheduleStart, answerOffer]);

  // Signaling from the other person (via the server).
  useEffect(() => {
    if (!socket) return;
    const onSignal = async (msg: Signal) => {
      if (msg.type === "restart") {
        if (live.current.isCaller) scheduleStart();
        return;
      }
      if (msg.type === "offer") {
        if (live.current.isCaller) return;
        pendingCandidates.current.forEach((_v, k) => k !== msg.callId && pendingCandidates.current.delete(k));
        pendingOffer.current = { callId: msg.callId, description: msg.description };
        answerOffer();
        return;
      }
      const pc = pcRef.current;
      if (msg.type === "answer") {
        if (!pc || msg.callId !== callIdRef.current || pc.signalingState !== "have-local-offer") return;
        try {
          await pc.setRemoteDescription(msg.description);
          await flushCandidates(pc, msg.callId);
        } catch (err) {
          console.warn("Could not apply the answer", err);
        }
        return;
      }
      if (msg.type === "candidate") {
        if (pc && msg.callId === callIdRef.current && pc.remoteDescription) {
          await pc.addIceCandidate(msg.candidate).catch(() => {});
        } else {
          const list = pendingCandidates.current.get(msg.callId) ?? [];
          list.push(msg.candidate);
          pendingCandidates.current.set(msg.callId, list);
        }
      }
    };
    // The other person (re)joined, e.g. after a refresh: the old call is dead.
    const onPeerJoined = () => {
      closePeer();
      if (live.current.isCaller) scheduleStart();
      else if (live.current.enabled) setState("connecting");
    };
    const onPeerLeft = () => {
      closePeer();
      pendingOffer.current = null;
      if (live.current.enabled) setState("waiting");
    };
    socket.on("rtc:signal", onSignal);
    socket.on("peer:joined", onPeerJoined);
    socket.on("peer:left", onPeerLeft);
    return () => {
      socket.off("rtc:signal", onSignal);
      socket.off("peer:joined", onPeerJoined);
      socket.off("peer:left", onPeerLeft);
    };
  }, [socket, closePeer, scheduleStart, answerOffer]);

  const stopMedia = useCallback(() => {
    if (startTimer.current) clearTimeout(startTimer.current);
    closePeer();
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    setLocalStream(null);
  }, [closePeer]);

  // Turn the camera off when leaving the page.
  useEffect(() => stopMedia, [stopMedia]);

  const toggle = useCallback(
    (kind: "audio" | "video") => {
      const tracks = kind === "audio" ? localRef.current?.getAudioTracks() : localRef.current?.getVideoTracks();
      if (!tracks?.length) return;
      const on = !tracks[0].enabled;
      tracks.forEach((t) => (t.enabled = on));
      const nextMic = kind === "audio" ? on : mic;
      const nextCam = kind === "video" ? on : cam;
      setMic(nextMic);
      setCam(nextCam);
      live.current.socket?.emit("media:state", { audio: nextMic, video: nextCam });
    },
    [mic, cam],
  );

  return { localStream, remoteStream, state, mic, cam, mediaError, toggle, stopMedia };
}
