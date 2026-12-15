import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  sendJson,
  verifyFirebaseBearerUser,
  type ApiRequestLike,
  type ApiResponseLike,
} from './apiHandlers.ts';

export interface MeetParticipantInfo {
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

export interface MeetChatMessage {
  id: string;
  uid: string;
  name: string;
  text: string;
  createdAtMs: number;
}

interface ConnectedParticipant extends MeetParticipantInfo {
  ws: WebSocket;
}

interface MeetRoom {
  roomId: string;
  hostUid: string;
  startedAtMs: number;
  participants: Map<string, ConnectedParticipant>;
  messages: MeetChatMessage[];
}

const rooms = new Map<string, MeetRoom>();

function sanitizeRoomId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return /^[a-zA-Z0-9_-]{2,128}$/.test(trimmed) ? trimmed : '';
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function toPublicParticipant(p: ConnectedParticipant): MeetParticipantInfo {
  return {
    uid: p.uid,
    name: p.name,
    avatarUrl: p.avatarUrl,
    verified: p.verified,
    micMuted: p.micMuted,
    camOff: p.camOff,
    screenSharing: p.screenSharing,
    handRaised: p.handRaised,
    speaking: p.speaking,
    joinedAtMs: p.joinedAtMs,
  };
}

function sendWsJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore closed socket race
    }
  }
}

function broadcastRoom(
  room: MeetRoom,
  payload: Record<string, unknown>,
  excludeUid?: string,
): void {
  for (const [uid, peer] of room.participants.entries()) {
    if (excludeUid && uid === excludeUid) continue;
    sendWsJson(peer.ws, payload);
  }
}

function removeParticipant(roomId: string, uid: string, targetWs?: WebSocket): void {
  const room = rooms.get(roomId);
  if (!room) return;
  const current = room.participants.get(uid);
  if (!current) return;
  if (targetWs && current.ws !== targetWs) {
    // Reconnected with a newer socket already; do not evict the new one
    return;
  }

  room.participants.delete(uid);
  if (room.participants.size === 0) {
    rooms.delete(roomId);
    return;
  }

  if (room.hostUid === uid) {
    const nextHost = room.participants.values().next().value as
      | ConnectedParticipant
      | undefined;
    if (nextHost) {
      room.hostUid = nextHost.uid;
    }
  }

  broadcastRoom(room, {
    type: 'peer:left',
    roomId,
    uid,
    hostUid: room.hostUid,
  });
}

export function handleGroupMeetStatus(
  req: ApiRequestLike | IncomingMessage,
  res: ApiResponseLike | ServerResponse,
): void {
  const parsed = new URL(req.url || '/api/group-meet/status', 'http://localhost');
  const rawIds = parsed.searchParams.get('groupIds') || '';
  const requestedIds = rawIds
    .split(',')
    .map((id) => sanitizeRoomId(id))
    .filter(Boolean);

  const activeRooms: Record<
    string,
    {
      count: number;
      startedAtMs: number;
      hostName: string;
      screenSharing: boolean;
    }
  > = {};

  const targetIds =
    requestedIds.length > 0 ? requestedIds : Array.from(rooms.keys());

  for (const id of targetIds) {
    const room = rooms.get(id);
    if (!room || room.participants.size === 0) continue;
    const host =
      room.participants.get(room.hostUid) ||
      room.participants.values().next().value;
    let anyScreen = false;
    for (const p of room.participants.values()) {
      if (p.screenSharing) {
        anyScreen = true;
        break;
      }
    }
    activeRooms[id] = {
      count: room.participants.size,
      startedAtMs: room.startedAtMs,
      hostName: host?.name || 'Group Member',
      screenSharing: anyScreen,
    };
  }

  sendJson(res, 200, { ok: true, activeRooms });
}

export function attachGroupMeetServer(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    const reqUrl = req.url || '';
    if (!reqUrl.startsWith('/ws/group-meet')) {
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws: WebSocket) => {
    let joinedRoomId = '';
    let joinedUid = '';

    ws.on('message', async (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';
      if (type === 'ping') {
        sendWsJson(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (type === 'join') {
        const roomId = sanitizeRoomId(msg.roomId);
        const idToken = typeof msg.idToken === 'string' ? msg.idToken.trim() : '';
        if (!roomId || !idToken) {
          sendWsJson(ws, {
            type: 'error',
            error: 'Valid group room and authentication token are required.',
          });
          return;
        }

        let verifiedUid = '';
        let verifiedEmail = '';
        try {
          const authUser = await verifyFirebaseBearerUser({
            headers: { authorization: `Bearer ${idToken}` },
          });
          if (!authUser.emailVerified && !authUser.uid) {
            throw new Error('Authentication required.');
          }
          verifiedUid = authUser.uid;
          verifiedEmail = authUser.email;
        } catch {
          sendWsJson(ws, {
            type: 'error',
            error: 'Session verification failed. Please refresh and try again.',
          });
          return;
        }

        const displayName =
          sanitizeText(msg.name, 80) ||
          (verifiedEmail ? verifiedEmail.split('@')[0] : 'USY FX Member');
        const avatarUrl = sanitizeText(msg.avatarUrl, 500);
        const verified = Boolean(msg.verified);

        let room = rooms.get(roomId);
        if (!room) {
          room = {
            roomId,
            hostUid: verifiedUid,
            startedAtMs: Date.now(),
            participants: new Map(),
            messages: [],
          };
          rooms.set(roomId, room);
        }

        const existing = room.participants.get(verifiedUid);
        if (existing && existing.ws !== ws) {
          try {
            existing.ws.close(4000, 'Replaced by new session');
          } catch {
            // ignore
          }
        }

        const participant: ConnectedParticipant = {
          uid: verifiedUid,
          name: displayName,
          avatarUrl,
          verified,
          micMuted: Boolean(msg.micMuted),
          camOff: Boolean(msg.camOff),
          screenSharing: false,
          handRaised: false,
          speaking: false,
          joinedAtMs: existing?.joinedAtMs || Date.now(),
          ws,
        };

        joinedRoomId = roomId;
        joinedUid = verifiedUid;
        room.participants.set(verifiedUid, participant);

        sendWsJson(ws, {
          type: 'room:state',
          roomId,
          hostUid: room.hostUid,
          selfUid: verifiedUid,
          startedAtMs: room.startedAtMs,
          participants: Array.from(room.participants.values()).map(toPublicParticipant),
          messages: room.messages.slice(-50),
        });

        broadcastRoom(
          room,
          {
            type: 'peer:joined',
            roomId,
            hostUid: room.hostUid,
            participant: toPublicParticipant(participant),
          },
          verifiedUid,
        );
        return;
      }

      if (!joinedRoomId || !joinedUid) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      const sender = room.participants.get(joinedUid);
      if (!sender) return;

      if (type === 'signal') {
        const toUid = sanitizeRoomId(msg.toUid);
        const signalType = msg.signalType;
        if (
          !toUid ||
          (signalType !== 'offer' && signalType !== 'answer' && signalType !== 'ice')
        ) {
          return;
        }
        const target = room.participants.get(toUid);
        if (!target) return;
        sendWsJson(target.ws, {
          type: 'signal',
          roomId: joinedRoomId,
          fromUid: joinedUid,
          signalType,
          payload: msg.payload,
        });
        return;
      }

      if (type === 'media:update') {
        const patch: Partial<MeetParticipantInfo> = {};
        if (typeof msg.micMuted === 'boolean') {
          sender.micMuted = msg.micMuted;
          patch.micMuted = msg.micMuted;
        }
        if (typeof msg.camOff === 'boolean') {
          sender.camOff = msg.camOff;
          patch.camOff = msg.camOff;
        }
        if (typeof msg.screenSharing === 'boolean') {
          sender.screenSharing = msg.screenSharing;
          patch.screenSharing = msg.screenSharing;
        }
        if (typeof msg.handRaised === 'boolean') {
          sender.handRaised = msg.handRaised;
          patch.handRaised = msg.handRaised;
        }
        if (typeof msg.speaking === 'boolean') {
          sender.speaking = msg.speaking;
          patch.speaking = msg.speaking;
        }
        broadcastRoom(room, {
          type: 'peer:updated',
          roomId: joinedRoomId,
          uid: joinedUid,
          patch,
        });
        return;
      }

      if (type === 'chat:send') {
        const text = sanitizeText(msg.text, 600);
        if (!text) return;
        const chatMsg: MeetChatMessage = {
          id: `mc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          uid: joinedUid,
          name: sender.name,
          text,
          createdAtMs: Date.now(),
        };
        room.messages.push(chatMsg);
        if (room.messages.length > 100) {
          room.messages = room.messages.slice(-100);
        }
        broadcastRoom(room, {
          type: 'chat:message',
          roomId: joinedRoomId,
          message: chatMsg,
        });
        return;
      }

      if (type === 'reaction:send') {
        const allowed = ['👍', '👏', '❤️', '🔥', '🎉', '😂'];
        const emoji = typeof msg.emoji === 'string' && allowed.includes(msg.emoji)
          ? msg.emoji
          : '👍';
        broadcastRoom(room, {
          type: 'reaction',
          roomId: joinedRoomId,
          id: `rx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          uid: joinedUid,
          name: sender.name,
          emoji,
        });
        return;
      }

      if (type === 'host:action') {
        if (room.hostUid !== joinedUid) return;
        if (msg.action === 'mute_all') {
          for (const [uid, p] of room.participants.entries()) {
            if (uid !== joinedUid) {
              p.micMuted = true;
              sendWsJson(p.ws, {
                type: 'host:mute',
                roomId: joinedRoomId,
                byName: sender.name,
              });
              broadcastRoom(room, {
                type: 'peer:updated',
                roomId: joinedRoomId,
                uid,
                patch: { micMuted: true },
              });
            }
          }
          return;
        }
        if (msg.action === 'end_room') {
          broadcastRoom(room, {
            type: 'room:ended',
            roomId: joinedRoomId,
            byName: sender.name,
          });
          rooms.delete(joinedRoomId);
          return;
        }
      }
    });

    ws.on('close', () => {
      if (joinedRoomId && joinedUid) {
        removeParticipant(joinedRoomId, joinedUid, ws);
      }
    });

    ws.on('error', () => {
      if (joinedRoomId && joinedUid) {
        removeParticipant(joinedRoomId, joinedUid, ws);
      }
    });
  });
}
