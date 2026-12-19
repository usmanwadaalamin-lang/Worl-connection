import type { IncomingMessage, ServerResponse } from 'http';
import {
  handleAudioSpaces,
  handleGrowthHub,
  handleMarketPulse,
} from '../server/growthHandlers.ts';
import {
  handleGroupMeetHttp,
  handleGroupMeetStatus,
} from '../server/groupMeetWs.ts';
import { handlePropFirmRouter } from '../server/propfirmHandlers.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const rawUrl = String(req.url || '/api/growth');
  let route = '';
  try {
    route = new URL(rawUrl, 'http://localhost').searchParams.get('route') || '';
  } catch {
    route = '';
  }

  if (route === 'spaces' || rawUrl.includes('/api/spaces')) {
    await handleAudioSpaces(req, res);
    return;
  }
  if (route === 'market-pulse' || rawUrl.includes('/api/market-pulse')) {
    await handleMarketPulse(req, res);
    return;
  }
  if (route === 'group-meet-status' || rawUrl.includes('/api/group-meet/status')) {
    handleGroupMeetStatus(req, res);
    return;
  }
  if (
    route === 'group-meet-http' ||
    rawUrl.includes('/api/group-meet/action') ||
    rawUrl.includes('/api/group-meet/poll')
  ) {
    await handleGroupMeetHttp(req, res);
    return;
  }
  if (route === 'propfirm' || rawUrl.includes('/api/propfirm')) {
    await handlePropFirmRouter(req, res);
    return;
  }

  await handleGrowthHub(req, res);
}
