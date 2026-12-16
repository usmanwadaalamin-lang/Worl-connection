import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Hand,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Pin,
  PinOff,
  RefreshCw,
  Send,
  Shield,
  Smile,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { Language } from '../lib/i18n';
import { useBackHandler } from '../lib/backNavigation';
import { GroupRoom, UserProfile } from '../types/social';
import { Avatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';

export interface GroupMeetParticipant {
  uid: string;
  name: string;
  avatarUrl: string;
  verified: boolean;
  micMuted: boolean;
  camOff: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  speaking: boolean;
  joinedAtMs: number;
}

interface MeetChatMessage {
  id: string;
  uid: string;
  name: string;
  text: string;
  createdAtMs: number;
}

interface FloatingReaction {
  id: string;
  uid: string;
  name: string;
  emoji: string;
}

interface PeerState {
  pc: RTCPeerConnection;
  audioSender: RTCRtpSender;
  videoSender: RTCRtpSender;
  remoteStream: MediaStream;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  pendingCandidates: RTCIceCandidateInit[];
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
        'stun:stun2.l.google.com:19302',
        'stun:stun3.l.google.com:19302',
        'stun:stun.cloudflare.com:3478',
      ],
    },
  ],
};

function formatMeetDuration(startedAtMs: number, nowMs: number): string {
  const totalSec = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface ParticipantTileProps {
  participant: GroupMeetParticipant;
  stream: MediaStream | null;
  isSelf: boolean;
  isHost: boolean;
  isPinned: boolean;
  stageMode?: boolean;
  language: Language;
  onTogglePin: () => void;
}

function ParticipantTile({
  participant,
  stream,
  isSelf,
  isHost,
  isPinned,
  stageMode = false,
  language,
  onTogglePin,
}: ParticipantTileProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const isHa = language === 'ha';

  const hasLiveVideo = Boolean(
    stream &&
      stream.getVideoTracks().some((tr) => tr.readyState === 'live') &&
      (!participant.camOff || participant.screenSharing),
  );

  useEffect(() => {
    if (videoRef.current && videoRef.current.srcObject !== stream) {
      videoRef.current.srcObject = stream;
    }
    if (!isSelf && audioRef.current && audioRef.current.srcObject !== stream) {
      audioRef.current.srcObject = stream;
    }
  }, [stream, isSelf, hasLiveVideo]);

  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-slate-900 border transition-all flex items-center justify-center select-none ${
        participant.speaking && !participant.micMuted
          ? 'border-emerald-400 ring-2 ring-emerald-400/50'
          : participant.screenSharing
            ? 'border-sky-400/70'
            : 'border-slate-800'
      } ${stageMode ? 'w-full h-full min-h-[240px]' : 'w-full h-full min-h-[160px]'}`}
    >
      {!isSelf && <audio ref={audioRef} autoPlay playsInline className="hidden" />}

      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isSelf}
        className={`w-full h-full transition-opacity ${
          participant.screenSharing
            ? 'object-contain bg-black'
            : isSelf
              ? 'object-cover -scale-x-100'
              : 'object-cover'
        } ${hasLiveVideo ? 'opacity-100' : 'opacity-0 pointer-events-none absolute inset-0'}`}
      />

      {!hasLiveVideo && (
        <div className="flex flex-col items-center justify-center gap-2 p-4 text-center">
          <div className="relative">
            <Avatar
              name={participant.name}
              src={participant.avatarUrl}
              size={stageMode ? 'xl' : 'lg'}
            />
            {participant.speaking && !participant.micMuted && (
              <span className="absolute -inset-1 rounded-full border-2 border-emerald-400 animate-ping opacity-60 pointer-events-none" />
            )}
          </div>
          <p className="text-xs font-semibold text-slate-300 truncate max-w-[180px]">
            {participant.camOff
              ? isHa
                ? 'Kamara a kashe'
                : 'Camera off'
              : participant.name}
          </p>
        </div>
      )}

      <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-1.5 flex-wrap">
          {participant.screenSharing && (
            <span className="px-2 py-1 rounded-lg bg-sky-600/95 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow">
              <MonitorUp className="w-3 h-3" />
              <span>{isHa ? 'Yana Nuna Screen' : 'Presenting'}</span>
            </span>
          )}
          {participant.handRaised && (
            <span className="px-2 py-1 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-bold inline-flex items-center gap-1 shadow">
              <Hand className="w-3 h-3" />
              <span>{isHa ? 'Hannu a sama' : 'Hand raised'}</span>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onTogglePin}
          aria-label={isPinned ? 'Unpin' : 'Pin'}
          className="pointer-events-auto min-h-[34px] min-w-[34px] rounded-lg bg-slate-950/65 hover:bg-slate-950/90 text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
        </button>
      </div>

      <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950/75 backdrop-blur-xs text-white text-xs font-semibold max-w-[85%] truncate">
          {participant.micMuted ? (
            <MicOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          ) : (
            <Mic
              className={`w-3.5 h-3.5 shrink-0 ${
                participant.speaking ? 'text-emerald-400' : 'text-slate-200'
              }`}
            />
          )}
          <span className="truncate">
            {participant.name}
            {isSelf ? (isHa ? ' (Kai)' : ' (You)') : ''}
          </span>
          <VerifiedBadge verified={participant.verified} size="sm" />
          {isHost && (
            <span className="text-[10px] text-amber-300 font-bold ml-0.5">
              · {isHa ? 'Jagora' : 'Host'}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

interface GroupMeetOverlayProps {
  group: GroupRoom;
  currentUser: UserProfile;
  isCurrentUserVerified?: boolean;
  initialMode: 'video' | 'audio';
  language: Language;
  onClose: (statusMessage?: string) => void;
  onToast: (msg: string) => void;
}

const REACTION_EMOJIS = ['👍', '👏', '❤️', '🔥', '🎉', '😂'];

export function GroupMeetOverlay({
  group,
  currentUser,
  isCurrentUserVerified = false,
  initialMode,
  language,
  onClose,
  onToast,
}: GroupMeetOverlayProps) {
  const isHa = language === 'ha';
  const [connState, setConnState] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [participants, setParticipants] = useState<GroupMeetParticipant[]>([
    {
      uid: currentUser.id,
      name: currentUser.name,
      avatarUrl: currentUser.avatarUrl,
      verified: isCurrentUserVerified,
      micMuted: false,
      camOff: initialMode === 'audio',
      screenSharing: false,
      handRaised: false,
      speaking: false,
      joinedAtMs: Date.now(),
    },
  ]);
  const [hostUid, setHostUid] = useState<string>(group.creatorId || currentUser.id);
  const [startedAtMs, setStartedAtMs] = useState<number>(Date.now());
  const [nowMs, setNowMs] = useState<number>(Date.now());

  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(initialMode === 'audio');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);

  const [pinnedUid, setPinnedUid] = useState<string | null>(null);
  const [sidePanel, setSidePanel] = useState<'none' | 'chat' | 'people'>('none');
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [chatMessages, setChatMessages] = useState<MeetChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [showReactionsBar, setShowReactionsBar] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [streamTick, setStreamTick] = useState(0);

  // Refs to keep the room lifecycle effect stable across parent re-renders
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;
  const userMetaRef = useRef({
    name: currentUser.name,
    avatarUrl: currentUser.avatarUrl,
    verified: isCurrentUserVerified,
    groupName: group.name,
    isHa,
  });
  userMetaRef.current = {
    name: currentUser.name,
    avatarUrl: currentUser.avatarUrl,
    verified: isCurrentUserVerified,
    groupName: group.name,
    isHa,
  };

  const containerRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const transportModeRef = useRef<'ws' | 'http'>('ws');
  const idTokenRef = useRef<string>('');
  const httpCursorRef = useRef<number>(0);
  const peersRef = useRef<Map<string, PeerState>>(new Map());
  const localPreviewStreamRef = useRef<MediaStream>(new MediaStream());
  const micTrackRef = useRef<MediaStreamTrack | null>(null);
  const cameraTrackRef = useRef<MediaStreamTrack | null>(null);
  const screenTrackRef = useRef<MediaStreamTrack | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const closedRef = useRef(false);
  const sidePanelRef = useRef(sidePanel);
  sidePanelRef.current = sidePanel;
  const speakingRef = useRef(false);
  const micMutedRef = useRef(micMuted);
  micMutedRef.current = micMuted;

  const sendSignalPayload = useCallback(
    (payload: Record<string, unknown>) => {
      const ws = wsRef.current;
      if (transportModeRef.current === 'ws' && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
        return;
      }
      if (transportModeRef.current === 'http') {
        const token = idTokenRef.current;
        if (!token) return;
        void fetch('/api/group-meet/action', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ...payload,
            roomId: group.id,
          }),
        }).catch(() => {});
      }
    },
    [group.id],
  );

  const syncLocalPreviewStream = useCallback(() => {
    const stream = localPreviewStreamRef.current;
    for (const old of stream.getTracks()) {
      stream.removeTrack(old);
    }
    if (micTrackRef.current && micTrackRef.current.readyState === 'live') {
      stream.addTrack(micTrackRef.current);
    }
    const activeVideo =
      screenTrackRef.current && screenTrackRef.current.readyState === 'live'
        ? screenTrackRef.current
        : cameraTrackRef.current && cameraTrackRef.current.readyState === 'live'
          ? cameraTrackRef.current
          : null;
    if (activeVideo) {
      stream.addTrack(activeVideo);
    }
    setStreamTick((v) => v + 1);
  }, []);

  const replaceVideoTrackForAllPeers = useCallback(async (track: MediaStreamTrack | null) => {
    const jobs: Promise<void>[] = [];
    for (const peer of peersRef.current.values()) {
      jobs.push(
        peer.videoSender.replaceTrack(track).catch(() => {
          // Ignore closed sender errors
        }),
      );
    }
    await Promise.all(jobs);
  }, []);

  const replaceAudioTrackForAllPeers = useCallback(async (track: MediaStreamTrack | null) => {
    const jobs: Promise<void>[] = [];
    for (const peer of peersRef.current.values()) {
      jobs.push(
        peer.audioSender.replaceTrack(track).catch(() => {
          // Ignore closed sender errors
        }),
      );
    }
    await Promise.all(jobs);
  }, []);

  const closeAllPeersAndMedia = useCallback(() => {
    for (const peer of peersRef.current.values()) {
      peer.pc.onicecandidate = null;
      peer.pc.ontrack = null;
      peer.pc.onnegotiationneeded = null;
      peer.pc.close();
    }
    peersRef.current.clear();

    if (micTrackRef.current) {
      micTrackRef.current.stop();
      micTrackRef.current = null;
    }
    if (cameraTrackRef.current) {
      cameraTrackRef.current.stop();
      cameraTrackRef.current = null;
    }
    if (screenTrackRef.current) {
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
    }
    if (screenStreamRef.current) {
      for (const tr of screenStreamRef.current.getTracks()) tr.stop();
      screenStreamRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close(1000, 'Left meeting');
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
  }, []);

  const handleLeave = useCallback(
    (msg?: string) => {
      if (closedRef.current) return;
      closedRef.current = true;
      if (transportModeRef.current === 'http' && idTokenRef.current) {
        void fetch('/api/group-meet/action', {
          method: 'POST',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idTokenRef.current}`,
          },
          body: JSON.stringify({
            type: 'leave',
            roomId: group.id,
          }),
        }).catch(() => {});
      }
      closeAllPeersAndMedia();
      onCloseRef.current(msg);
    },
    [closeAllPeersAndMedia, group.id],
  );

  useBackHandler(true, () => {
    if (sidePanel !== 'none') {
      setSidePanel('none');
      return;
    }
    handleLeave();
  });

  const getOrCreatePeer = useCallback(
    (remoteUid: string): PeerState => {
      const existing = peersRef.current.get(remoteUid);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      const remoteStream = new MediaStream();
      const audioTx = pc.addTransceiver('audio', { direction: 'sendrecv' });
      const videoTx = pc.addTransceiver('video', { direction: 'sendrecv' });

      if (micTrackRef.current && micTrackRef.current.readyState === 'live') {
        void audioTx.sender.replaceTrack(micTrackRef.current);
      }
      const activeVideo =
        screenTrackRef.current && screenTrackRef.current.readyState === 'live'
          ? screenTrackRef.current
          : cameraTrackRef.current && cameraTrackRef.current.readyState === 'live'
            ? cameraTrackRef.current
            : null;
      if (activeVideo) {
        void videoTx.sender.replaceTrack(activeVideo);
      }

      const peerState: PeerState = {
        pc,
        audioSender: audioTx.sender,
        videoSender: videoTx.sender,
        remoteStream,
        polite: currentUser.id < remoteUid,
        makingOffer: false,
        ignoreOffer: false,
        isSettingRemoteAnswerPending: false,
        pendingCandidates: [],
      };
      peersRef.current.set(remoteUid, peerState);

      pc.ontrack = (event) => {
        if (event.track) {
          const already = remoteStream
            .getTracks()
            .some((t) => t.id === event.track.id);
          if (!already) {
            remoteStream.addTrack(event.track);
          }
          event.track.onunmute = () => setStreamTick((v) => v + 1);
          event.track.onended = () => setStreamTick((v) => v + 1);
        }
        setStreamTick((v) => v + 1);
      };

      pc.onicecandidate = (event) => {
        if (!event.candidate || closedRef.current) return;
        sendSignalPayload({
          type: 'signal',
          toUid: remoteUid,
          signalType: 'ice',
          payload: event.candidate.toJSON(),
        });
      };

      const sendOffer = async () => {
        if (peerState.makingOffer || pc.signalingState !== 'stable') return;
        try {
          peerState.makingOffer = true;
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendSignalPayload({
            type: 'signal',
            toUid: remoteUid,
            signalType: 'offer',
            payload: pc.localDescription?.toJSON() ?? offer,
          });
        } catch {
          // Ignore transient negotiation race
        } finally {
          peerState.makingOffer = false;
        }
      };

      pc.onnegotiationneeded = () => {
        void sendOffer();
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed' && !peerState.makingOffer) {
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        }
      };

      return peerState;
    },
    [currentUser.id, sendSignalPayload],
  );

  // Duration timer
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Initialize local media & connect signaling room (WS primary with automatic HTTP polling fallback)
  useEffect(() => {
    closedRef.current = false;
    let active = true;
    let pingTimer: number | null = null;
    let pollTimer: number | null = null;
    let wsFallbackTimer: number | null = null;
    let speakingTimer: number | null = null;
    let audioCtx: AudioContext | null = null;

    const processIncomingEvent = async (msg: Record<string, unknown>) => {
      if (!active || closedRef.current) return;
      const type = String(msg.type || '');

      if (type === 'error') {
        setConnState('error');
        setErrorMsg(String(msg.error || 'Unable to connect to meeting room.'));
        return;
      }

      if (type === 'room:state') {
        setConnState('connected');
        setErrorMsg(null);
        if (wsFallbackTimer !== null) {
          window.clearTimeout(wsFallbackTimer);
          wsFallbackTimer = null;
        }
        if (typeof msg.cursor === 'number') {
          httpCursorRef.current = msg.cursor;
        }
        if (typeof msg.hostUid === 'string') setHostUid(msg.hostUid);
        if (typeof msg.startedAtMs === 'number') setStartedAtMs(msg.startedAtMs);
        const list = Array.isArray(msg.participants)
          ? (msg.participants as GroupMeetParticipant[])
          : [];
        setParticipants(list);
        if (Array.isArray(msg.messages)) {
          setChatMessages(msg.messages as MeetChatMessage[]);
        }
        for (const p of list) {
          if (p.uid !== currentUser.id) {
            getOrCreatePeer(p.uid);
          }
        }
        return;
      }

      if (type === 'peer:joined') {
        const p = msg.participant as GroupMeetParticipant | undefined;
        if (!p) return;
        if (typeof msg.hostUid === 'string') setHostUid(msg.hostUid);
        setParticipants((prev) => {
          const filtered = prev.filter((item) => item.uid !== p.uid);
          return [...filtered, p];
        });
        if (p.uid !== currentUser.id) {
          getOrCreatePeer(p.uid);
        }
        return;
      }

      if (type === 'peer:updated') {
        const uid = String(msg.uid || '');
        const patch = (msg.patch || {}) as Partial<GroupMeetParticipant>;
        setParticipants((prev) =>
          prev.map((item) => (item.uid === uid ? { ...item, ...patch } : item)),
        );
        return;
      }

      if (type === 'peer:left') {
        const uid = String(msg.uid || '');
        if (typeof msg.hostUid === 'string') setHostUid(msg.hostUid);
        setParticipants((prev) => prev.filter((item) => item.uid !== uid));
        const peer = peersRef.current.get(uid);
        if (peer) {
          peer.pc.close();
          peersRef.current.delete(uid);
        }
        setPinnedUid((prev) => (prev === uid ? null : prev));
        setStreamTick((v) => v + 1);
        return;
      }

      if (type === 'signal') {
        const fromUid = String(msg.fromUid || '');
        const signalType = String(msg.signalType || '');
        if (!fromUid || fromUid === currentUser.id) return;
        const peer = getOrCreatePeer(fromUid);

        if (signalType === 'ice') {
          const cand = msg.payload as RTCIceCandidateInit | undefined;
          if (!cand) return;
          if (peer.pc.remoteDescription) {
            await peer.pc.addIceCandidate(cand).catch(() => {});
          } else {
            peer.pendingCandidates.push(cand);
          }
          return;
        }

        if (signalType === 'offer' || signalType === 'answer') {
          const description = msg.payload as RTCSessionDescriptionInit | undefined;
          if (!description) return;
          const readyForOffer =
            !peer.makingOffer &&
            (peer.pc.signalingState === 'stable' ||
              peer.isSettingRemoteAnswerPending);
          const offerCollision = description.type === 'offer' && !readyForOffer;
          peer.ignoreOffer = !peer.polite && offerCollision;
          if (peer.ignoreOffer) return;

          try {
            if (offerCollision && peer.polite) {
              await peer.pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
            }
            peer.isSettingRemoteAnswerPending = description.type === 'answer';
            await peer.pc.setRemoteDescription(description);
            peer.isSettingRemoteAnswerPending = false;

            while (peer.pendingCandidates.length > 0) {
              const cand = peer.pendingCandidates.shift();
              if (cand) {
                await peer.pc.addIceCandidate(cand).catch(() => {});
              }
            }

            if (description.type === 'offer') {
              const answer = await peer.pc.createAnswer();
              await peer.pc.setLocalDescription(answer);
              sendSignalPayload({
                type: 'signal',
                toUid: fromUid,
                signalType: 'answer',
                payload: peer.pc.localDescription?.toJSON() ?? answer,
              });
            }
          } catch {
            peer.isSettingRemoteAnswerPending = false;
          }
        }
        return;
      }

      if (type === 'chat:message') {
        const chatMsg = msg.message as MeetChatMessage | undefined;
        if (!chatMsg) return;
        setChatMessages((prev) =>
          prev.some((m) => m.id === chatMsg.id) ? prev : [...prev, chatMsg],
        );
        if (sidePanelRef.current !== 'chat' && chatMsg.uid !== currentUser.id) {
          setUnreadChatCount((c) => c + 1);
        }
        return;
      }

      if (type === 'reaction') {
        const rx: FloatingReaction = {
          id: String(msg.id || Date.now()),
          uid: String(msg.uid || ''),
          name: String(msg.name || ''),
          emoji: String(msg.emoji || '👍'),
        };
        setFloatingReactions((prev) => [...prev.slice(-8), rx]);
        window.setTimeout(() => {
          setFloatingReactions((prev) => prev.filter((item) => item.id !== rx.id));
        }, 3000);
        return;
      }

      if (type === 'host:mute') {
        if (micTrackRef.current) {
          micTrackRef.current.enabled = false;
        }
        setMicMuted(true);
        onToastRef.current(
          userMetaRef.current.isHa
            ? `Jagora (${String(msg.byName || '')}) ya kashe makirufon kowa.`
            : `Host (${String(msg.byName || '')}) muted everyone.`,
        );
        return;
      }

      if (type === 'room:ended') {
        handleLeave(
          userMetaRef.current.isHa
            ? `An rufe taron "${userMetaRef.current.groupName}".`
            : `Meeting ended by ${String(msg.byName || 'host')}.`,
        );
      }
    };

    const startHttpFallback = async (
      idToken: string,
      initialMicMuted: boolean,
      initialCamOff: boolean,
    ) => {
      if (!active || closedRef.current || transportModeRef.current === 'http') return;
      transportModeRef.current = 'http';
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }

      try {
        const meta = userMetaRef.current;
        const joinRes = await fetch('/api/group-meet/action', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            type: 'join',
            roomId: group.id,
            idToken,
            name: meta.name,
            avatarUrl: meta.avatarUrl,
            verified: meta.verified,
            micMuted: initialMicMuted,
            camOff: initialCamOff,
          }),
        });
        const joinData = await joinRes.json().catch(() => null);
        if (!joinRes.ok || !joinData?.ok || !joinData?.state) {
          throw new Error(joinData?.error || 'Unable to join meeting room.');
        }
        await processIncomingEvent(joinData.state as Record<string, unknown>);

        const runPoll = async () => {
          if (!active || closedRef.current || transportModeRef.current !== 'http') return;
          try {
            const freshToken = (await auth.currentUser?.getIdToken()) || idToken;
            idTokenRef.current = freshToken;
            const res = await fetch(
              `/api/group-meet/poll?roomId=${encodeURIComponent(group.id)}&since=${httpCursorRef.current}`,
              {
                headers: {
                  Accept: 'application/json',
                  Authorization: `Bearer ${freshToken}`,
                },
              },
            );
            const data = await res.json().catch(() => null);
            if (!active || closedRef.current) return;
            if (res.ok && data?.ok) {
              if (typeof data.cursor === 'number') {
                httpCursorRef.current = data.cursor;
              }
              if (Array.isArray(data.participants)) {
                setParticipants(data.participants as GroupMeetParticipant[]);
              }
              if (Array.isArray(data.events)) {
                for (const evt of data.events) {
                  await processIncomingEvent(evt as Record<string, unknown>);
                }
              }
            }
          } catch {
            // Keep polling across transient drops
          }
        };

        pollTimer = window.setInterval(() => {
          void runPoll();
        }, 1200);
      } catch (err) {
        if (!active || closedRef.current) return;
        setConnState('error');
        setErrorMsg(
          err instanceof Error
            ? err.message
            : userMetaRef.current.isHa
              ? 'An kasa haɗa ɗakin taron bidiyo.'
              : 'Could not connect to live meeting room.',
        );
      }
    };

    const startRoom = async () => {
      try {
        let acquiredStream: MediaStream | null = null;
        if (navigator.mediaDevices?.getUserMedia) {
          if (initialMode === 'video') {
            try {
              acquiredStream = await navigator.mediaDevices.getUserMedia({
                video: {
                  facingMode: 'user',
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                },
                audio: { echoCancellation: true, noiseSuppression: true },
              });
            } catch {
              try {
                acquiredStream = await navigator.mediaDevices.getUserMedia({
                  audio: { echoCancellation: true, noiseSuppression: true },
                });
                if (active) setCamOff(true);
              } catch {
                acquiredStream = null;
              }
            }
          } else {
            try {
              acquiredStream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: true, noiseSuppression: true },
              });
            } catch {
              acquiredStream = null;
            }
          }
        }

        if (!active || closedRef.current) {
          acquiredStream?.getTracks().forEach((tr) => tr.stop());
          return;
        }

        let initialMicMuted = false;
        let initialCamOff = initialMode === 'audio';

        if (acquiredStream) {
          const aTrack = acquiredStream.getAudioTracks()[0] ?? null;
          const vTrack = acquiredStream.getVideoTracks()[0] ?? null;
          micTrackRef.current = aTrack;
          cameraTrackRef.current = vTrack;
          if (!aTrack) initialMicMuted = true;
          if (!vTrack) initialCamOff = true;
          setMicMuted(initialMicMuted);
          setCamOff(initialCamOff);
          syncLocalPreviewStream();

          if (aTrack) {
            try {
              const AudioCtx =
                window.AudioContext ||
                (window as unknown as { webkitAudioContext: typeof AudioContext })
                  .webkitAudioContext;
              if (AudioCtx) {
                audioCtx = new AudioCtx();
                const src = audioCtx.createMediaStreamSource(
                  new MediaStream([aTrack]),
                );
                const analyser = audioCtx.createAnalyser();
                analyser.fftSize = 256;
                src.connect(analyser);
                const dataArr = new Uint8Array(analyser.frequencyBinCount);
                speakingTimer = window.setInterval(() => {
                  if (!active || closedRef.current) return;
                  if (micMutedRef.current) {
                    if (speakingRef.current) {
                      speakingRef.current = false;
                      sendSignalPayload({ type: 'media:update', speaking: false });
                    }
                    return;
                  }
                  analyser.getByteFrequencyData(dataArr);
                  let sum = 0;
                  for (let i = 0; i < dataArr.length; i += 1) sum += dataArr[i];
                  const avg = sum / dataArr.length;
                  const nowSpeaking = avg > 16;
                  if (nowSpeaking !== speakingRef.current) {
                    speakingRef.current = nowSpeaking;
                    sendSignalPayload({ type: 'media:update', speaking: nowSpeaking });
                  }
                }, 260);
              }
            } catch {
              // Ignore Web Audio API restrictions
            }
          }
        } else {
          initialMicMuted = true;
          initialCamOff = true;
          setMicMuted(true);
          setCamOff(true);
          onToastRef.current(
            userMetaRef.current.isHa
              ? 'An shiga a yanayin saurare (babu izinin makirufo/kamara).'
              : 'Joined in listen-only mode (mic/camera unavailable).',
          );
        }

        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) {
          throw new Error(
            userMetaRef.current.isHa
              ? 'Ana buƙatar shiga asusu kafin fara taron bidiyo.'
              : 'Sign in required before joining the meeting.',
          );
        }
        idTokenRef.current = idToken;

        if (!active || closedRef.current) return;
        transportModeRef.current = 'ws';
        let wsConnectedState = false;

        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${proto}//${window.location.host}/ws/group-meet`);
        wsRef.current = ws;

        wsFallbackTimer = window.setTimeout(() => {
          if (!wsConnectedState && active && !closedRef.current) {
            void startHttpFallback(idToken, initialMicMuted, initialCamOff);
          }
        }, 2500);

        ws.onopen = () => {
          if (!active || closedRef.current || transportModeRef.current !== 'ws') return;
          const meta = userMetaRef.current;
          ws.send(
            JSON.stringify({
              type: 'join',
              roomId: group.id,
              idToken,
              name: meta.name,
              avatarUrl: meta.avatarUrl,
              verified: meta.verified,
              micMuted: initialMicMuted,
              camOff: initialCamOff,
            }),
          );
          pingTimer = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 20000);
        };

        ws.onmessage = async (evt) => {
          if (!active || closedRef.current) return;
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
          } catch {
            return;
          }
          if (msg.type === 'room:state') {
            wsConnectedState = true;
          }
          await processIncomingEvent(msg);
        };

        ws.onerror = () => {
          if (!active || closedRef.current) return;
          if (!wsConnectedState) {
            void startHttpFallback(idToken, initialMicMuted, initialCamOff);
          }
        };

        ws.onclose = () => {
          if (pingTimer !== null) window.clearInterval(pingTimer);
          if (!wsConnectedState && active && !closedRef.current && transportModeRef.current === 'ws') {
            void startHttpFallback(idToken, initialMicMuted, initialCamOff);
          }
        };
      } catch (err) {
        if (!active || closedRef.current) return;
        setConnState('error');
        setErrorMsg(
          err instanceof Error
            ? err.message
            : userMetaRef.current.isHa
              ? 'An samu matsalar shiga taron bidiyo.'
              : 'Failed to join live meeting.',
        );
      }
    };

    void startRoom();

    return () => {
      active = false;
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (wsFallbackTimer !== null) window.clearTimeout(wsFallbackTimer);
      if (speakingTimer !== null) window.clearInterval(speakingTimer);
      if (audioCtx) {
        audioCtx.close().catch(() => {});
      }
      closeAllPeersAndMedia();
    };
  }, [
    group.id,
    currentUser.id,
    initialMode,
    closeAllPeersAndMedia,
    getOrCreatePeer,
    handleLeave,
    sendSignalPayload,
    syncLocalPreviewStream,
  ]);

  const toggleMic = async () => {
    const nextMuted = !micMuted;
    if (!nextMuted && !micTrackRef.current && navigator.mediaDevices?.getUserMedia) {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        const aTrack = s.getAudioTracks()[0] ?? null;
        if (aTrack) {
          micTrackRef.current = aTrack;
          await replaceAudioTrackForAllPeers(aTrack);
          syncLocalPreviewStream();
        }
      } catch {
        onToastRef.current(
          isHa
            ? 'Ba a ba da izinin makirufo a wannan browser ba.'
            : 'Microphone permission was denied.',
        );
        return;
      }
    }
    if (micTrackRef.current) {
      micTrackRef.current.enabled = !nextMuted;
    }
    setMicMuted(nextMuted);
    sendSignalPayload({ type: 'media:update', micMuted: nextMuted });
  };

  const toggleCamera = async () => {
    const nextCamOff = !camOff;
    if (!nextCamOff && !cameraTrackRef.current && navigator.mediaDevices?.getUserMedia) {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode,
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
        const vTrack = s.getVideoTracks()[0] ?? null;
        if (vTrack) {
          cameraTrackRef.current = vTrack;
          if (!screenTrackRef.current) {
            await replaceVideoTrackForAllPeers(vTrack);
          }
          syncLocalPreviewStream();
        }
      } catch {
        onToastRef.current(
          isHa
            ? 'Ba a sami izinin kamara ba.'
            : 'Camera access was denied or unavailable.',
        );
        return;
      }
    }
    if (cameraTrackRef.current) {
      cameraTrackRef.current.enabled = !nextCamOff;
      if (!screenTrackRef.current) {
        await replaceVideoTrackForAllPeers(nextCamOff ? null : cameraTrackRef.current);
      }
    }
    setCamOff(nextCamOff);
    syncLocalPreviewStream();
    sendSignalPayload({ type: 'media:update', camOff: nextCamOff });
  };

  const switchCamera = async () => {
    if (camOff || screenSharing || !navigator.mediaDevices?.getUserMedia) return;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: nextFacing,
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      const newTrack = s.getVideoTracks()[0];
      if (!newTrack) return;
      cameraTrackRef.current?.stop();
      cameraTrackRef.current = newTrack;
      setFacingMode(nextFacing);
      await replaceVideoTrackForAllPeers(newTrack);
      syncLocalPreviewStream();
    } catch {
      onToastRef.current(isHa ? 'Ba a iya juya kamara ba.' : 'Unable to switch camera.');
    }
  };

  const stopScreenShare = useCallback(async () => {
    if (screenTrackRef.current) {
      screenTrackRef.current.onended = null;
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
    }
    if (screenStreamRef.current) {
      for (const tr of screenStreamRef.current.getTracks()) tr.stop();
      screenStreamRef.current = null;
    }
    setScreenSharing(false);
    const fallbackCam =
      !camOff && cameraTrackRef.current && cameraTrackRef.current.readyState === 'live'
        ? cameraTrackRef.current
        : null;
    await replaceVideoTrackForAllPeers(fallbackCam);
    syncLocalPreviewStream();
    sendSignalPayload({ type: 'media:update', screenSharing: false });
  }, [camOff, replaceVideoTrackForAllPeers, sendSignalPayload, syncLocalPreviewStream]);

  const toggleScreenShare = async () => {
    if (screenSharing) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      onToastRef.current(
        isHa
          ? 'Wannan wayar/browser ba ta goyan bayan screen share kai tsaye (yi amfani da Chrome/Edge a kwamfuta ko Android).'
          : 'Screen sharing is not supported on this mobile browser. Use Chrome/Desktop to present.',
      );
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const displayTrack = displayStream.getVideoTracks()[0];
      if (!displayTrack) return;

      screenStreamRef.current = displayStream;
      screenTrackRef.current = displayTrack;
      setScreenSharing(true);

      displayTrack.onended = () => {
        void stopScreenShare();
      };

      await replaceVideoTrackForAllPeers(displayTrack);
      syncLocalPreviewStream();
      sendSignalPayload({ type: 'media:update', screenSharing: true });
    } catch {
      // User cancelled screen picker
    }
  };

  const toggleHandRaise = () => {
    const next = !handRaised;
    setHandRaised(next);
    sendSignalPayload({ type: 'media:update', handRaised: next });
  };

  const sendReaction = (emoji: string) => {
    sendSignalPayload({ type: 'reaction:send', emoji });
    setShowReactionsBar(false);
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatInput.trim();
    if (!clean) return;
    sendSignalPayload({ type: 'chat:send', text: clean });
    setChatInput('');
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // ignore fullscreen restrictions
    }
  };

  const presenterUid = useMemo(() => {
    if (pinnedUid && participants.some((p) => p.uid === pinnedUid)) {
      return pinnedUid;
    }
    const sharer = participants.find((p) => p.screenSharing);
    return sharer ? sharer.uid : null;
  }, [pinnedUid, participants]);

  const presenterParticipant = useMemo(
    () => (presenterUid ? participants.find((p) => p.uid === presenterUid) ?? null : null),
    [presenterUid, participants],
  );

  const filmstripParticipants = useMemo(
    () =>
      presenterParticipant
        ? participants.filter((p) => p.uid !== presenterParticipant.uid)
        : participants,
    [presenterParticipant, participants],
  );

  const getParticipantStream = (uid: string): MediaStream | null => {
    void streamTick;
    if (uid === currentUser.id) return localPreviewStreamRef.current;
    return peersRef.current.get(uid)?.remoteStream ?? null;
  };

  const gridClass =
    participants.length <= 1
      ? 'grid-cols-1 max-w-3xl mx-auto'
      : participants.length === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : participants.length <= 4
          ? 'grid-cols-2'
          : 'grid-cols-2 lg:grid-cols-3';

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${group.name} Live Meet`}
      className="fixed inset-0 z-[75] bg-[#18191c] text-white flex flex-col overflow-hidden"
    >
      <header className="shrink-0 h-14 px-3 sm:px-5 border-b border-white/10 flex items-center justify-between gap-3 bg-[#1f2024]">
        <div className="min-w-0 flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[11px] font-bold tracking-wide shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            <span>LIVE</span>
          </span>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold truncate">{group.name}</h2>
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <span className="tabular-nums">{formatMeetDuration(startedAtMs, nowMs)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {participants.length}{' '}
                {isHa ? 'cikin taro' : participants.length === 1 ? 'participant' : 'participants'}
              </span>
              {screenSharing && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-sky-400 font-semibold">
                    {isHa ? 'Kana raba screen' : 'Presenting'}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {screenSharing && (
            <button
              type="button"
              onClick={() => void stopScreenShare()}
              className="min-h-[36px] px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <MonitorOff className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {isHa ? 'Dakatar da Screen' : 'Stop Presenting'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        <div className="flex-1 min-w-0 min-h-0 p-2.5 sm:p-4 flex flex-col gap-3 overflow-hidden relative">
          {connState === 'connecting' && (
            <div className="shrink-0 mx-auto px-3 py-1.5 rounded-full bg-white/10 text-xs font-medium text-slate-200 inline-flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
              <span>{isHa ? 'Ana haɗa ɗakin Google Meet...' : 'Connecting live room...'}</span>
            </div>
          )}

          {connState === 'error' && errorMsg && (
            <div className="shrink-0 mx-auto px-4 py-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs font-semibold text-rose-200">
              {errorMsg}
            </div>
          )}

          {presenterParticipant ? (
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3">
              <div className="flex-1 min-h-0">
                <ParticipantTile
                  participant={presenterParticipant}
                  stream={getParticipantStream(presenterParticipant.uid)}
                  isSelf={presenterParticipant.uid === currentUser.id}
                  isHost={presenterParticipant.uid === hostUid}
                  isPinned={pinnedUid === presenterParticipant.uid}
                  stageMode
                  language={language}
                  onTogglePin={() =>
                    setPinnedUid((prev) =>
                      prev === presenterParticipant.uid ? null : presenterParticipant.uid,
                    )
                  }
                />
              </div>

              {filmstripParticipants.length > 0 && (
                <div className="shrink-0 lg:w-64 flex lg:flex-col gap-2.5 overflow-x-auto lg:overflow-y-auto pb-1 lg:pb-0">
                  {filmstripParticipants.map((p) => (
                    <div
                      key={p.uid}
                      className="w-44 h-32 lg:w-full lg:h-40 shrink-0"
                    >
                      <ParticipantTile
                        participant={p}
                        stream={getParticipantStream(p.uid)}
                        isSelf={p.uid === currentUser.id}
                        isHost={p.uid === hostUid}
                        isPinned={pinnedUid === p.uid}
                        language={language}
                        onTogglePin={() =>
                          setPinnedUid((prev) => (prev === p.uid ? null : p.uid))
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className={`flex-1 min-h-0 w-full grid gap-2.5 sm:gap-3 auto-rows-fr ${gridClass}`}>
              {participants.map((p) => (
                <ParticipantTile
                  key={p.uid}
                  participant={p}
                  stream={getParticipantStream(p.uid)}
                  isSelf={p.uid === currentUser.id}
                  isHost={p.uid === hostUid}
                  isPinned={pinnedUid === p.uid}
                  language={language}
                  onTogglePin={() =>
                    setPinnedUid((prev) => (prev === p.uid ? null : p.uid))
                  }
                />
              ))}
            </div>
          )}

          {floatingReactions.length > 0 && (
            <div className="pointer-events-none absolute bottom-4 left-4 flex flex-col gap-1.5 z-20">
              {floatingReactions.map((rx) => (
                <div
                  key={rx.id}
                  className="px-2.5 py-1 rounded-full bg-slate-900/85 border border-white/15 text-xs font-semibold inline-flex items-center gap-1.5 shadow-lg animate-bounce"
                >
                  <span className="text-base">{rx.emoji}</span>
                  <span>{rx.name}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {sidePanel !== 'none' && (
          <aside className="w-full sm:w-80 shrink-0 bg-[#1f2024] border-l border-white/10 flex flex-col absolute sm:static inset-0 z-30">
            <div className="h-12 px-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSidePanel('people')}
                  className={`text-xs font-bold py-1.5 border-b-2 cursor-pointer ${
                    sidePanel === 'people'
                      ? 'border-emerald-400 text-white'
                      : 'border-transparent text-slate-400'
                  }`}
                >
                  {isHa ? `Mahalarta (${participants.length})` : `People (${participants.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSidePanel('chat');
                    setUnreadChatCount(0);
                  }}
                  className={`text-xs font-bold py-1.5 border-b-2 cursor-pointer ${
                    sidePanel === 'chat'
                      ? 'border-emerald-400 text-white'
                      : 'border-transparent text-slate-400'
                  }`}
                >
                  {isHa ? 'Saƙon Taro' : 'In-Call Chat'}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSidePanel('none')}
                aria-label="Close panel"
                className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sidePanel === 'people' ? (
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {hostUid === currentUser.id && participants.length > 1 && (
                  <div className="p-2.5 rounded-xl bg-white/5 border border-white/10 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => sendSignalPayload({ type: 'host:action', action: 'mute_all' })}
                      className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <MicOff className="w-3.5 h-3.5 text-amber-400" />
                      <span>{isHa ? 'Kashe Mic na Kowa' : 'Mute All'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => sendSignalPayload({ type: 'host:action', action: 'end_room' })}
                      className="min-h-[36px] px-2.5 rounded-lg bg-rose-600/85 hover:bg-rose-600 text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      <span>{isHa ? 'Rufe Taro' : 'End Meet'}</span>
                    </button>
                  </div>
                )}

                {participants.map((p) => (
                  <div
                    key={p.uid}
                    className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-white/5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={p.name} src={p.avatarUrl} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate flex items-center gap-1">
                          <span>{p.name}</span>
                          <VerifiedBadge verified={p.verified} size="sm" />
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {p.uid === hostUid
                            ? isHa
                              ? 'Jagora'
                              : 'Host'
                            : p.screenSharing
                              ? isHa
                                ? 'Yana nuna screen'
                                : 'Presenting'
                              : isHa
                                ? 'Mamba'
                                : 'Member'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 text-slate-300">
                      {p.handRaised && <Hand className="w-3.5 h-3.5 text-amber-400" />}
                      {p.screenSharing && <MonitorUp className="w-3.5 h-3.5 text-sky-400" />}
                      {p.micMuted ? (
                        <MicOff className="w-3.5 h-3.5 text-rose-400" />
                      ) : (
                        <Mic className="w-3.5 h-3.5 text-emerald-400" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col">
                <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                  {chatMessages.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-8">
                      {isHa
                        ? 'Saƙonnin da aka tura a nan duka mahalartan taro za su gani.'
                        : 'Messages sent here are visible to everyone in this Meet.'}
                    </p>
                  ) : (
                    chatMessages.map((m) => (
                      <div key={m.id} className="rounded-xl bg-white/5 p-2.5 space-y-0.5">
                        <p className="text-[11px] font-bold text-emerald-400">
                          {m.name}
                          <span className="text-slate-500 font-normal ml-1.5">
                            {new Date(m.createdAtMs).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </p>
                        <p className="text-xs text-slate-100 whitespace-pre-wrap break-words">
                          {m.text}
                        </p>
                      </div>
                    ))
                  )}
                </div>
                <form
                  onSubmit={handleSendChat}
                  className="p-2.5 border-t border-white/10 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={isHa ? 'Rubuta saƙo a taro...' : 'Send a message...'}
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-slate-900 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    aria-label="Send"
                    className="min-h-[40px] min-w-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}
          </aside>
        )}
      </div>

      <footer className="shrink-0 px-3 py-3 bg-[#1f2024] border-t border-white/10 relative">
        {showReactionsBar && (
          <div className="absolute -top-14 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-2xl bg-slate-900 border border-white/15 shadow-xl flex items-center gap-1.5 z-30">
            {REACTION_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => sendReaction(emoji)}
                className="w-9 h-9 rounded-xl hover:bg-white/10 text-lg flex items-center justify-center cursor-pointer"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => void toggleMic()}
            aria-label={micMuted ? 'Unmute mic' : 'Mute mic'}
            title={micMuted ? (isHa ? 'Buɗe Mic' : 'Unmute') : (isHa ? 'Kashe Mic' : 'Mute')}
            className={`min-h-[46px] min-w-[46px] px-3 rounded-full flex items-center justify-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
              micMuted
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-slate-800 hover:bg-slate-700 text-white'
            }`}
          >
            {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span className="hidden md:inline">
              {micMuted ? (isHa ? 'Mic a kashe' : 'Muted') : 'Mic'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void toggleCamera()}
            aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
            title={camOff ? (isHa ? 'Kunna Kamara' : 'Turn on camera') : (isHa ? 'Kashe Kamara' : 'Turn off camera')}
            className={`min-h-[46px] min-w-[46px] px-3 rounded-full flex items-center justify-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
              camOff
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-slate-800 hover:bg-slate-700 text-white'
            }`}
          >
            {camOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
            <span className="hidden md:inline">
              {camOff ? (isHa ? 'Kamara a kashe' : 'Cam off') : (isHa ? 'Bidiyo' : 'Camera')}
            </span>
          </button>

          {!camOff && !screenSharing && (
            <button
              type="button"
              onClick={() => void switchCamera()}
              aria-label={isHa ? 'Juya kamara' : 'Switch camera'}
              title={isHa ? 'Juya kamara' : 'Switch camera'}
              className="min-h-[46px] min-w-[46px] rounded-full bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => void toggleScreenShare()}
            aria-label={screenSharing ? 'Stop sharing screen' : 'Share screen'}
            title={isHa ? 'Raba Screen (Screen Share)' : 'Present Screen'}
            className={`min-h-[46px] px-3.5 rounded-full flex items-center justify-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
              screenSharing
                ? 'bg-sky-600 hover:bg-sky-700 text-white'
                : 'bg-slate-800 hover:bg-slate-700 text-white'
            }`}
          >
            {screenSharing ? <MonitorOff className="w-4 h-4" /> : <MonitorUp className="w-4 h-4" />}
            <span className="hidden sm:inline">
              {screenSharing
                ? isHa
                  ? 'Dakatar'
                  : 'Stop Share'
                : isHa
                  ? 'Raba Screen'
                  : 'Share Screen'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleHandRaise}
            aria-label={isHa ? 'Ɗaga hannu' : 'Raise hand'}
            title={isHa ? 'Ɗaga hannu' : 'Raise hand'}
            className={`min-h-[46px] min-w-[46px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              handRaised
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-800 hover:bg-slate-700 text-white'
            }`}
          >
            <Hand className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowReactionsBar((v) => !v)}
            aria-label="Reactions"
            className="min-h-[46px] min-w-[46px] rounded-full bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center cursor-pointer"
          >
            <Smile className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setSidePanel((prev) => (prev === 'chat' ? 'none' : 'chat'));
              setUnreadChatCount(0);
            }}
            aria-label="Meeting chat"
            className={`relative min-h-[46px] min-w-[46px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              sidePanel === 'chat'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-800 hover:bg-slate-700 text-white'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            {unreadChatCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadChatCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              setSidePanel((prev) => (prev === 'people' ? 'none' : 'people'))
            }
            aria-label="Participants"
            className={`min-h-[46px] px-3 rounded-full flex items-center justify-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
              sidePanel === 'people'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-800 hover:bg-slate-700 text-white'
            }`}
          >
            <Users className="w-4 h-4" />
            <span className="tabular-nums">{participants.length}</span>
          </button>

          <button
            type="button"
            onClick={() => handleLeave()}
            aria-label={isHa ? 'Fita daga taro' : 'Leave meeting'}
            className="min-h-[46px] px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-lg"
          >
            <PhoneOff className="w-4 h-4" />
            <span>{isHa ? 'Fita' : 'Leave'}</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
