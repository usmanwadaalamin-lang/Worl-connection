import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  readJsonBody,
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

interface RoomEvent {
  seq: number;
  toUid?: string; // if omitted, broadcast to all in room (except optional excludeUid)
  excludeUid?: string;
  payload: Record<string, unknown>;
}

interface ConnectedParticipant extends MeetParticipantInfo {
  ws: WebSocket | null;
  lastSeenMs: number;
}

interface MeetRoom {
  roomId: string;
  hostUid: string;
  startedAtMs: number;
  participants: Map<string, ConnectedParticipant>;
  messages: MeetChatMessage[];
  eventSeq: number;
  events: RoomEvent[];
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

function sendWsJson(ws: WebSocket | null, payload: Record<string, unknown>): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore closed socket race
    }
  }
}

function pushRoomEvent(
  room: MeetRoom,
  payload: Record<string, unknown>,
  options?: { toUid?: string; excludeUid?: string },
): void {
  room.eventSeq += 1;
  room.events.push({
    seq: room.eventSeq,
    toUid: options?.toUid,
    excludeUid: options?.excludeUid,
    payload,
  });
  if (room.events.length > 400) {
    room.events = room.events.slice(-300);
  }

  if (options?.toUid) {
    const target = room.participants.get(options.toUid);
    if (target?.ws) sendWsJson(target.ws, payload);
    return;
  }

  for (const [uid, peer] of room.participants.entries()) {
    if (options?.excludeUid && uid === options.excludeUid) continue;
    if (peer.ws) sendWsJson(peer.ws, payload);
  }
}

function pruneStaleHttpPeers(room: MeetRoom): void {
  const cutoff = Date.now() - 30000;
  for (const [uid, p] of room.participants.entries()) {
    if (!p.ws && p.lastSeenMs < cutoff) {
      removeParticipant(room.roomId, uid);
    }
  }
}

function removeParticipant(roomId: string, uid: string, targetWs?: WebSocket): void {
  const room = rooms.get(roomId);
  if (!room) return;
  const current = room.participants.get(uid);
  if (!current) return;
  if (targetWs && current.ws !== targetWs) {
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

  pushRoomEvent(room, {
    type: 'peer:left',
    roomId,
    uid,
    hostUid: room.hostUid,
  });
}

async function verifyAuthTokenFromString(idToken: string): Promise<{
  uid: string;
  email: string;
}> {
  const clean = idToken.trim();
  if (!clean) throw new Error('Missing token');
  const authUser = await verifyFirebaseBearerUser({
    headers: { authorization: `Bearer ${clean}` },
  });
  return { uid: authUser.uid, email: authUser.email };
}

function joinOrUpdateRoom(params: {
  roomId: string;
  uid: string;
  email: string;
  name?: unknown;
  avatarUrl?: unknown;
  verified?: unknown;
  micMuted?: unknown;
  camOff?: unknown;
  ws: WebSocket | null;
}): { room: MeetRoom; statePayload: Record<string, unknown> } {
  const displayName =
    sanitizeText(params.name, 80) ||
    (params.email ? params.email.split('@')[0] : 'USY FX Member');
  const avatarUrl = sanitizeText(params.avatarUrl, 500);
  const verified = Boolean(params.verified);

  let room = rooms.get(params.roomId);
  if (!room) {
    room = {
      roomId: params.roomId,
      hostUid: params.uid,
      startedAtMs: Date.now(),
      participants: new Map(),
      messages: [],
      eventSeq: 0,
      events: [],
    };
    rooms.set(params.roomId, room);
  } else {
    pruneStaleHttpPeers(room);
  }

  const existing = room.participants.get(params.uid);
  if (existing?.ws && params.ws && existing.ws !== params.ws) {
    try {
      existing.ws.close(4000, 'Replaced by new session');
    } catch {
      // ignore
    }
  }

  const participant: ConnectedParticipant = {
    uid: params.uid,
    name: displayName,
    avatarUrl,
    verified,
    micMuted: Boolean(params.micMuted),
    camOff: Boolean(params.camOff),
    screenSharing: false,
    handRaised: false,
    speaking: false,
    joinedAtMs: existing?.joinedAtMs || Date.now(),
    ws: params.ws,
    lastSeenMs: Date.now(),
  };

  room.participants.set(params.uid, participant);

  const statePayload: Record<string, unknown> = {
    type: 'room:state',
    roomId: params.roomId,
    hostUid: room.hostUid,
    selfUid: params.uid,
    startedAtMs: room.startedAtMs,
    cursor: room.eventSeq,
    participants: Array.from(room.participants.values()).map(toPublicParticipant),
    messages: room.messages.slice(-50),
  };

  pushRoomEvent(
    room,
    {
      type: 'peer:joined',
      roomId: params.roomId,
      hostUid: room.hostUid,
      participant: toPublicParticipant(participant),
    },
    { excludeUid: params.uid },
  );

  return { room, statePayload };
}

function handleRoomActionMessage(
  room: MeetRoom,
  senderUid: string,
  msg: Record<string, unknown>,
): void {
  const sender = room.participants.get(senderUid);
  if (!sender) return;
  sender.lastSeenMs = Date.now();

  const type = typeof msg.type === 'string' ? msg.type : '';

  if (type === 'leave') {
    removeParticipant(room.roomId, senderUid);
    return;
  }

  if (type === 'signal') {
    const toUid = sanitizeRoomId(msg.toUid);
    const signalType = msg.signalType;
    if (
      !toUid ||
      (signalType !== 'offer' && signalType !== 'answer' && signalType !== 'ice')
    ) {
      return;
    }
    if (!room.participants.has(toUid)) return;
    pushRoomEvent(
      room,
      {
        type: 'signal',
        roomId: room.roomId,
        fromUid: senderUid,
        signalType,
        payload: msg.payload,
      },
      { toUid },
    );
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
    pushRoomEvent(room, {
      type: 'peer:updated',
      roomId: room.roomId,
      uid: senderUid,
      patch,
    });
    return;
  }

  if (type === 'chat:send') {
    const text = sanitizeText(msg.text, 600);
    if (!text) return;
    const chatMsg: MeetChatMessage = {
      id: `mc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      uid: senderUid,
      name: sender.name,
      text,
      createdAtMs: Date.now(),
    };
    room.messages.push(chatMsg);
    if (room.messages.length > 100) {
      room.messages = room.messages.slice(-100);
    }
    pushRoomEvent(room, {
      type: 'chat:message',
      roomId: room.roomId,
      message: chatMsg,
    });
    return;
  }

  if (type === 'reaction:send') {
    const allowed = ['👍', '👏', '❤️', '🔥', '🎉', '😂'];
    const emoji =
      typeof msg.emoji === 'string' && allowed.includes(msg.emoji)
        ? msg.emoji
        : '👍';
    pushRoomEvent(room, {
      type: 'reaction',
      roomId: room.roomId,
      id: `rx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      uid: senderUid,
      name: sender.name,
      emoji,
    });
    return;
  }

  if (type === 'host:action') {
    if (room.hostUid !== senderUid) return;
    if (msg.action === 'mute_all') {
      for (const [uid, p] of room.participants.entries()) {
        if (uid !== senderUid) {
          p.micMuted = true;
          pushRoomEvent(
            room,
            {
              type: 'host:mute',
              roomId: room.roomId,
              byName: sender.name,
            },
            { toUid: uid },
          );
          pushRoomEvent(room, {
            type: 'peer:updated',
            roomId: room.roomId,
            uid,
            patch: { micMuted: true },
          });
        }
      }
      return;
    }
    if (msg.action === 'end_room') {
      pushRoomEvent(room, {
        type: 'room:ended',
        roomId: room.roomId,
        byName: sender.name,
      });
      rooms.delete(room.roomId);
    }
  }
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
    if (!room) continue;
    pruneStaleHttpPeers(room);
    if (room.participants.size === 0) continue;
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

export async function handleGroupMeetHttp(
  req: ApiRequestLike | IncomingMessage,
  res: ApiResponseLike | ServerResponse,
): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  const parsed = new URL(req.url || '/api/group-meet/poll', 'http://localhost');

  if (method === 'GET') {
    const roomId = sanitizeRoomId(parsed.searchParams.get('roomId'));
    const since = Math.max(0, Number(parsed.searchParams.get('since')) || 0);
    if (!roomId) {
      sendJson(res, 400, { error: 'roomId is required.' });
      return;
    }

    let callerUid = '';
    try {
      const user = await verifyFirebaseBearerUser(req);
      callerUid = user.uid;
    } catch {
      sendJson(res, 401, { error: 'Authentication required.' });
      return;
    }

    const room = rooms.get(roomId);
    if (!room) {
      sendJson(res, 200, {
        ok: true,
        cursor: since,
        events: [],
        participants: [],
      });
      return;
    }

    pruneStaleHttpPeers(room);
    const self = room.participants.get(callerUid);
    if (self) {
      self.lastSeenMs = Date.now();
    }

    const events = room.events
      .filter((evt) => {
        if (evt.seq <= since) return false;
        if (evt.toUid) return evt.toUid === callerUid;
        if (evt.excludeUid && evt.excludeUid === callerUid) return false;
        return true;
      })
      .map((evt) => evt.payload);

    sendJson(res, 200, {
      ok: true,
      cursor: room.eventSeq,
      hostUid: room.hostUid,
      participants: Array.from(room.participants.values()).map(toPublicParticipant),
      events,
    });
    return;
  }

  if (method !== 'POST') {
    sendJson(res, 405, { error: 'Unsupported method.' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON body.' });
    return;
  }

  const roomId = sanitizeRoomId(body.roomId);
  const type = typeof body.type === 'string' ? body.type : '';
  if (!roomId || !type) {
    sendJson(res, 400, { error: 'roomId and type are required.' });
    return;
  }

  let authInfo: { uid: string; email: string };
  try {
    const headerToken =
      typeof req.headers.authorization === 'string'
        ? req.headers.authorization.replace(/^Bearer\s+/i, '').trim()
        : '';
    const token =
      typeof body.idToken === 'string' && body.idToken.trim()
        ? body.idToken.trim()
        : headerToken;
    authInfo = await verifyAuthTokenFromString(token);
  } catch {
    sendJson(res, 401, { error: 'Session verification failed.' });
    return;
  }

  if (type === 'join') {
    const { statePayload } = joinOrUpdateRoom({
      roomId,
      uid: authInfo.uid,
      email: authInfo.email,
      name: body.name,
      avatarUrl: body.avatarUrl,
      verified: body.verified,
      micMuted: body.micMuted,
      camOff: body.camOff,
      ws: null,
    });
    sendJson(res, 200, { ok: true, state: statePayload });
    return;
  }

  const room = rooms.get(roomId);
  if (!room) {
    sendJson(res, 200, { ok: true });
    return;
  }

  handleRoomActionMessage(room, authInfo.uid, body);
  sendJson(res, 200, { ok: true, cursor: room.eventSeq });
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

        let authInfo: { uid: string; email: string };
        try {
          authInfo = await verifyAuthTokenFromString(idToken);
        } catch {
          sendWsJson(ws, {
            type: 'error',
            error: 'Session verification failed. Please refresh and try again.',
          });
          return;
        }

        joinedRoomId = roomId;
        joinedUid = authInfo.uid;
        const { statePayload } = joinOrUpdateRoom({
          roomId,
          uid: authInfo.uid,
          email: authInfo.email,
          name: msg.name,
          avatarUrl: msg.avatarUrl,
          verified: msg.verified,
          micMuted: msg.micMuted,
          camOff: msg.camOff,
          ws,
        });
        sendWsJson(ws, statePayload);
        return;
      }

      if (!joinedRoomId || !joinedUid) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      handleRoomActionMessage(room, joinedUid, msg);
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
