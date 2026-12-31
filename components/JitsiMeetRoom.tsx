"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface SignalMessage {
  seq: number;
  senderRole: "DOCTOR" | "PATIENT";
  type: "hello" | "offer" | "answer" | "ice-candidate" | "leave";
  payload: unknown;
  timestamp: number;
}

interface JitsiMeetRoomProps {
  roomName: string;
  displayName: string;
  peerName?: string;
  consultationId?: string;
  role?: "DOCTOR" | "PATIENT";
  onJoined?: () => void;
  onLeft?: () => void;
  className?: string;
}

function getRtcConfig(): RTCConfiguration {
  const raw = process.env.NEXT_PUBLIC_WEBRTC_ICE_SERVERS;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as RTCIceServer[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return { iceServers: parsed };
      }
    } catch {
      // fallback to default Google STUN server
    }
  }
  return {
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
  };
}

const RTC_CONFIG: RTCConfiguration = getRtcConfig();

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function getInitials(name: string): string {
  const cleaned = name.replace(/^Dr\.\s*/i, "").trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "TP";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function JitsiMeetRoom({
  roomName,
  displayName,
  peerName = "Teleconsultation Peer",
  consultationId,
  role = "PATIENT",
  onJoined,
  onLeft,
  className = "",
}: JitsiMeetRoomProps) {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const sinceSeqRef = useRef(0);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const localCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const joinedNotifiedRef = useRef(false);

  const [connectionState, setConnectionState] = useState<
    "waiting" | "connecting" | "connected"
  >("waiting");
  const [rtcDetailState, setRtcDetailState] = useState<string>("new");
  const [peerOnline, setPeerOnline] = useState(false);
  const [hasRemoteStream, setHasRemoteStream] = useState(false);
  const [localMediaStatus, setLocalMediaStatus] = useState<
    "initializing" | "active" | "audio-only" | "no-device"
  >("initializing");
  const [mediaNotice, setMediaNotice] = useState("");
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [copied, setCopied] = useState(false);
  const [reconnectToken, setReconnectToken] = useState(0);

  const logRtc = useCallback(
    (label: string, detail?: unknown) => {
      if (process.env.NODE_ENV !== "production") {
        console.debug(`[Tabura WebRTC][${role}] ${label}`, detail ?? "");
      }
    },
    [role]
  );

  const postSignal = useCallback(
    async (
      type: "hello" | "offer" | "answer" | "ice-candidate" | "leave",
      payload?: unknown
    ) => {
      if (!consultationId) return;
      try {
        await fetch(`/api/consultations/${consultationId}/signal`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type, payload }),
        });
      } catch {
        // ignore transient network errors during signaling
      }
    },
    [consultationId]
  );

  const stopTracks = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((track) => track.stop());
      remoteStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }
  }, []);

  const closePeerConnection = useCallback(() => {
    if (pcRef.current) {
      try {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.oniceconnectionstatechange = null;
        pcRef.current.onsignalingstatechange = null;
        pcRef.current.close();
      } catch {
        // ignore close errors
      }
      pcRef.current = null;
    }
    pendingIceRef.current = [];
    localCandidatesRef.current = [];
  }, []);

  // Call timer
  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Main WebRTC + HTTP Signaling lifecycle
  useEffect(() => {
    let active = true;
    sinceSeqRef.current = 0;
    joinedNotifiedRef.current = false;
    setConnectionState("waiting");
    setRtcDetailState("initializing");
    setHasRemoteStream(false);
    setPeerOnline(false);
    setLocalMediaStatus("initializing");
    setMediaNotice("");

    const setupRoom = async () => {
      // 1. Acquire local media (handles NotReadableError when two windows share one webcam)
      let stream: MediaStream | null = null;
      let hasVideo = false;
      let hasAudio = false;

      if (navigator.mediaDevices?.getUserMedia) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: true,
          });
          hasVideo = true;
          hasAudio = true;
        } catch (err) {
          logRtc("getUserMedia(video+audio) fallback", (err as Error)?.name);
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
            hasVideo = true;
            if (active) {
              setMediaNotice("Microphone unavailable; video-only active.");
            }
          } catch (videoErr) {
            logRtc(
              "getUserMedia(video-only) fallback",
              (videoErr as Error)?.name
            );
            try {
              stream = await navigator.mediaDevices.getUserMedia({
                video: false,
                audio: true,
              });
              hasAudio = true;
              if (active) {
                const isLocked =
                  (videoErr as Error)?.name === "NotReadableError";
                setMediaNotice(
                  isLocked
                    ? "Camera is in use by another window; audio-only + remote video active."
                    : "Camera unavailable; audio-only + remote video active."
                );
              }
            } catch {
              stream = null;
              if (active) {
                setMediaNotice(
                  "Camera/mic unavailable. Receiving remote audio/video only."
                );
              }
            }
          }
        }
      } else if (active) {
        setMediaNotice(
          "Browser media devices unavailable. Receiving remote stream only."
        );
      }

      if (!active) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }

      if (stream) {
        localStreamRef.current = stream;
        setLocalMediaStatus(hasVideo ? "active" : "audio-only");
        if (hasVideo && localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
      } else {
        setLocalMediaStatus("no-device");
      }

      // 2. Create RTCPeerConnection
      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStream;
      }

      if (stream) {
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
      }
      if (!hasVideo) {
        pc.addTransceiver("video", { direction: "recvonly" });
      }
      if (!hasAudio) {
        pc.addTransceiver("audio", { direction: "recvonly" });
      }

      const syncDetailState = () => {
        if (!active) return;
        const summary = `${pc.connectionState}/${pc.iceConnectionState}/${pc.signalingState}`;
        setRtcDetailState(pc.iceConnectionState || pc.connectionState);
        logRtc("state", summary);
      };

      pc.ontrack = (event) => {
        if (!active) return;
        logRtc("ontrack", event.track.kind);
        const incoming = event.streams[0];
        if (incoming) {
          remoteStreamRef.current = incoming;
          if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = incoming;
          }
        } else if (event.track) {
          remoteStream.addTrack(event.track);
          if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = remoteStream;
          }
        }
        setHasRemoteStream(true);
        setConnectionState("connected");
        if (!joinedNotifiedRef.current) {
          joinedNotifiedRef.current = true;
          onJoined?.();
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          const json = event.candidate.toJSON();
          localCandidatesRef.current.push(json);
          void postSignal("ice-candidate", json);
        }
      };

      pc.onconnectionstatechange = () => {
        syncDetailState();
        if (!active) return;
        const st = pc.connectionState;
        if (st === "connected") {
          setConnectionState("connected");
          if (!joinedNotifiedRef.current) {
            joinedNotifiedRef.current = true;
            onJoined?.();
          }
        } else if (st === "connecting") {
          setConnectionState("connecting");
        } else if (st === "failed" || st === "closed") {
          setHasRemoteStream(false);
          setConnectionState("waiting");
        }
      };

      pc.oniceconnectionstatechange = () => {
        syncDetailState();
        if (!active) return;
        if (
          pc.iceConnectionState === "connected" ||
          pc.iceConnectionState === "completed"
        ) {
          setConnectionState("connected");
        }
      };

      pc.onsignalingstatechange = syncDetailState;

      const sendOffer = async (resendExisting = false) => {
        if (!active || role !== "DOCTOR" || !pcRef.current) return;
        try {
          setConnectionState("connecting");
          if (
            resendExisting &&
            pcRef.current.signalingState === "have-local-offer" &&
            pcRef.current.localDescription
          ) {
            logRtc("re-sending existing offer + cached ICE");
            await postSignal("offer", pcRef.current.localDescription);
            for (const cand of localCandidatesRef.current) {
              await postSignal("ice-candidate", cand);
            }
            return;
          }

          if (pcRef.current.signalingState !== "stable") {
            return;
          }
          const offer = await pcRef.current.createOffer();
          await pcRef.current.setLocalDescription(offer);
          logRtc("sent initial offer");
          await postSignal("offer", offer);
        } catch (err) {
          logRtc("sendOffer error", err);
        }
      };

      const flushPendingIce = async () => {
        if (!pcRef.current || !pcRef.current.remoteDescription) return;
        const queued = pendingIceRef.current.splice(0);
        for (const candidate of queued) {
          try {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
          } catch (err) {
            logRtc("addIceCandidate flush error", err);
          }
        }
      };

      const handleSignalMessage = async (msg: SignalMessage) => {
        const currentPc = pcRef.current;
        if (!currentPc || !active) return;

        if (msg.type === "hello" && role === "DOCTOR") {
          logRtc("received hello from PATIENT");
          await sendOffer(true);
        } else if (msg.type === "offer" && role === "PATIENT") {
          try {
            logRtc("received offer from DOCTOR");
            setConnectionState("connecting");
            if (currentPc.signalingState !== "stable") {
              await currentPc.setLocalDescription({ type: "rollback" });
            }
            const desc = msg.payload as RTCSessionDescriptionInit;
            await currentPc.setRemoteDescription(new RTCSessionDescription(desc));
            await flushPendingIce();
            const answer = await currentPc.createAnswer();
            await currentPc.setLocalDescription(answer);
            logRtc("sent answer to DOCTOR");
            await postSignal("answer", answer);
          } catch (err) {
            logRtc("handle offer error", err);
          }
        } else if (msg.type === "answer" && role === "DOCTOR") {
          try {
            if (currentPc.signalingState === "have-local-offer") {
              logRtc("received answer from PATIENT");
              const desc = msg.payload as RTCSessionDescriptionInit;
              await currentPc.setRemoteDescription(
                new RTCSessionDescription(desc)
              );
              await flushPendingIce();
            }
          } catch (err) {
            logRtc("handle answer error", err);
          }
        } else if (msg.type === "ice-candidate" && msg.payload) {
          const candidate = msg.payload as RTCIceCandidateInit;
          if (currentPc.remoteDescription) {
            try {
              await currentPc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch (err) {
              logRtc("addIceCandidate error", err);
            }
          } else {
            pendingIceRef.current.push(candidate);
          }
        } else if (msg.type === "leave") {
          logRtc("peer left room");
          setHasRemoteStream(false);
          setConnectionState("waiting");
          onLeft?.();
        }
      };

      // Announce readiness or send initial offer
      if (consultationId) {
        if (role === "DOCTOR") {
          await sendOffer(false);
        } else {
          logRtc("sending hello to DOCTOR");
          await postSignal("hello", { displayName });
        }
      }

      // 3. Poll signaling endpoint every 1000ms
      const pollOnce = async () => {
        if (!active || !consultationId) return;
        try {
          const res = await fetch(
            `/api/consultations/${consultationId}/signal?since=${sinceSeqRef.current}`,
            { cache: "no-store" }
          );
          if (!res.ok || !active) return;
          const data = (await res.json()) as {
            messages?: SignalMessage[];
            latestSeq?: number;
            peerOnline?: boolean;
          };

          setPeerOnline(Boolean(data.peerOnline));

          const msgs = data.messages ?? [];
          for (const msg of msgs) {
            if (msg.seq > sinceSeqRef.current) {
              sinceSeqRef.current = msg.seq;
            }
            await handleSignalMessage(msg);
          }
          if (
            typeof data.latestSeq === "number" &&
            data.latestSeq > sinceSeqRef.current
          ) {
            sinceSeqRef.current = data.latestSeq;
          }
        } catch {
          // ignore transient poll errors
        }
      };

      void pollOnce();
      const pollInterval = window.setInterval(() => {
        void pollOnce();
      }, 1000);

      return () => {
        window.clearInterval(pollInterval);
      };
    };

    let cleanupPoll: (() => void) | undefined;
    void setupRoom().then((fn) => {
      cleanupPoll = fn;
    });

    return () => {
      active = false;
      cleanupPoll?.();
      closePeerConnection();
      stopTracks();
    };
  }, [
    closePeerConnection,
    consultationId,
    displayName,
    logRtc,
    onJoined,
    onLeft,
    postSignal,
    reconnectToken,
    role,
    stopTracks,
  ]);

  const toggleAudio = () => {
    const next = !audioMuted;
    setAudioMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
  };

  const toggleVideo = () => {
    const next = !videoMuted;
    setVideoMuted(next);
    localStreamRef.current?.getVideoTracks().forEach((track) => {
      track.enabled = !next;
    });
  };

  const handleCopyRoom = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleReconnect = async () => {
    if (consultationId) {
      await fetch(`/api/consultations/${consultationId}/signal`, {
        method: "DELETE",
      }).catch(() => {});
    }
    setReconnectToken((prev) => prev + 1);
  };

  const statusBadgeText =
    connectionState === "connected" && hasRemoteStream
      ? "WebRTC • Live P2P"
      : connectionState === "connecting" || peerOnline
      ? `Connecting (${rtcDetailState})…`
      : `Waiting for Peer (${rtcDetailState})`;

  return (
    <div className={`flex flex-col h-full w-full ${className}`}>
      {/* Video Stage */}
      <div className="relative flex-1 rounded-2xl border border-[#063B2E] bg-[#022019] overflow-hidden min-h-[420px]">
        {/* Top Overlay Strip */}
        <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#063B2E]/90 backdrop-blur-xs border border-secondary-fixed/40 text-secondary-fixed text-[11px] font-bold">
              <span
                className={`w-2 h-2 rounded-full ${
                  connectionState === "connected" && hasRemoteStream
                    ? "bg-secondary-fixed"
                    : "bg-amber-400 animate-pulse"
                }`}
              />
              <span>{statusBadgeText}</span>
            </span>
            <span className="px-3 py-1 rounded-full bg-primary/85 backdrop-blur-xs border border-white/10 font-mono text-[11px] text-primary-fixed-dim">
              {roomName}
            </span>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#063B2E]/90 backdrop-blur-xs border border-white/10 font-mono text-xs text-white tabular-nums">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>{formatTimer(elapsedSec)}</span>
          </div>
        </div>

        {/* Full-Frame Remote Video */}
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className={`w-full h-full min-h-[420px] object-cover ${
            hasRemoteStream ? "block" : "hidden"
          }`}
        />

        {/* Waiting Overlay until Remote Stream Arrives */}
        {!hasRemoteStream && (
          <div className="absolute inset-0 bg-[#022019] flex flex-col items-center justify-center gap-4 p-6 text-center">
            <div className="w-20 h-20 rounded-full bg-[#063B2E] border-2 border-secondary-fixed/60 flex items-center justify-center text-secondary-fixed font-bold text-2xl">
              {getInitials(peerName)}
            </div>
            <div className="space-y-1.5 max-w-md">
              <p className="text-base font-bold text-white">
                {peerOnline
                  ? `Connecting to ${peerName}…`
                  : `Waiting for ${peerName} to join…`}
              </p>
              <p className="text-xs text-primary-fixed-dim">
                {mediaNotice ||
                  "Peer-to-peer WebRTC video & audio will start automatically as soon as both participants are in the room."}
              </p>
            </div>
          </div>
        )}

        {/* Corner Local Self-View PiP */}
        <div className="absolute bottom-3 right-3 z-20 w-44 sm:w-52 aspect-video rounded-xl bg-[#063B2E] border border-white/15 overflow-hidden shadow-xl flex items-center justify-center">
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${
              localMediaStatus === "active" && !videoMuted ? "block" : "hidden"
            }`}
          />

          {(localMediaStatus !== "active" || videoMuted) && (
            <div className="flex flex-col items-center justify-center gap-1 p-2 text-center">
              <span className="material-symbols-outlined text-[24px] text-primary-fixed-dim">
                {videoMuted
                  ? "videocam_off"
                  : localMediaStatus === "audio-only"
                  ? "mic"
                  : "person"}
              </span>
              <span className="text-[11px] font-semibold text-white truncate max-w-full">
                {displayName}
              </span>
            </div>
          )}

          <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-black/55 backdrop-blur-xs text-[10px] text-white">
            <span className="truncate font-semibold">{displayName} (You)</span>
            <span className="material-symbols-outlined text-[13px] text-secondary-fixed shrink-0">
              {audioMuted ? "mic_off" : "mic"}
            </span>
          </div>
        </div>
      </div>

      {/* Controls Strip */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleAudio}
            disabled={
              localMediaStatus !== "active" && localMediaStatus !== "audio-only"
            }
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-40 ${
              audioMuted
                ? "bg-error text-on-error border-error"
                : "bg-[#063B2E] text-white border-white/15 hover:bg-white/10"
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">
              {audioMuted ? "mic_off" : "mic"}
            </span>
            <span>{audioMuted ? "Unmute Mic" : "Mute Mic"}</span>
          </button>

          <button
            type="button"
            onClick={toggleVideo}
            disabled={localMediaStatus !== "active"}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-40 ${
              videoMuted
                ? "bg-error text-on-error border-error"
                : "bg-[#063B2E] text-white border-white/15 hover:bg-white/10"
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">
              {videoMuted ? "videocam_off" : "videocam"}
            </span>
            <span>{videoMuted ? "Start Camera" : "Stop Camera"}</span>
          </button>

          <button
            type="button"
            onClick={handleReconnect}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold border bg-[#063B2E] text-secondary-fixed border-secondary-fixed/30 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">
              refresh
            </span>
            <span>Reconnect</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleCopyRoom}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#063B2E] text-primary-fixed-dim border border-white/10 text-xs font-medium hover:text-white cursor-pointer"
        >
          <span className="material-symbols-outlined text-[15px]">
            content_copy
          </span>
          <span>{copied ? "Copied!" : "Copy Room URL"}</span>
        </button>
      </div>
    </div>
  );
}
