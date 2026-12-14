import {
  publishFirestoreChannelPost,
  sendFirestoreGroupMessage,
} from './firestoreSocial';
import { fetchLiveDataPlansSummaryForBot, queryDeepThink } from './thinkApi';

export type BotTargetKind = 'channel' | 'group';

export type BotPresetType =
  | 'forex_lesson'
  | 'risk_tip'
  | 'academy_promo'
  | 'vtu_promo'
  | 'custom';

export type BotLanguageMode = 'ha' | 'en' | 'bilingual';

export interface BotScheduleItem {
  scheduleId: string;
  ownerId: string;
  targetKind: BotTargetKind;
  targetId: string;
  targetName: string;
  presetType: BotPresetType;
  topic: string;
  language: BotLanguageMode;
  intervalHours: number;
  enabled: boolean;
  lastRunAtMs: number;
  nextRunAtMs: number;
  createdAtMs: number;
  updatedAtMs: number;
}

const MAX_SCHEDULES_PER_USER = 25;

function schedulesStorageKey(userId: string): string {
  return `usyfx_bot_schedules_${userId}`;
}

function groupAutoReplyStorageKey(userId: string): string {
  return `usyfx_group_bot_autoreply_${userId}`;
}

export function loadBotSchedules(userId: string): BotScheduleItem[] {
  if (!userId || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(schedulesStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is BotScheduleItem =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.scheduleId === 'string' &&
          typeof item.targetId === 'string' &&
          (item.targetKind === 'channel' || item.targetKind === 'group'),
      )
      .slice(0, MAX_SCHEDULES_PER_USER);
  } catch {
    return [];
  }
}

export function saveBotSchedules(
  userId: string,
  schedules: BotScheduleItem[],
): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      schedulesStorageKey(userId),
      JSON.stringify(schedules.slice(0, MAX_SCHEDULES_PER_USER)),
    );
  } catch {
    // Ignore quota errors
  }
}

export function createBotSchedule(params: {
  ownerId: string;
  targetKind: BotTargetKind;
  targetId: string;
  targetName: string;
  presetType: BotPresetType;
  topic: string;
  language: BotLanguageMode;
  intervalHours: number;
}): BotScheduleItem[] {
  const now = Date.now();
  const safeHours = Math.max(1, Math.min(168, Math.round(params.intervalHours || 24)));
  const item: BotScheduleItem = {
    scheduleId: `bot_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    ownerId: params.ownerId,
    targetKind: params.targetKind,
    targetId: params.targetId,
    targetName: params.targetName.trim().slice(0, 100) || 'Channel',
    presetType: params.presetType,
    topic: params.topic.trim().slice(0, 200) || defaultTopicForPreset(params.presetType),
    language: params.language,
    intervalHours: safeHours,
    enabled: true,
    lastRunAtMs: 0,
    nextRunAtMs: now + safeHours * 60 * 60 * 1000,
    createdAtMs: now,
    updatedAtMs: now,
  };
  const next = [item, ...loadBotSchedules(params.ownerId)].slice(
    0,
    MAX_SCHEDULES_PER_USER,
  );
  saveBotSchedules(params.ownerId, next);
  return next;
}

export function toggleBotSchedule(
  userId: string,
  scheduleId: string,
): BotScheduleItem[] {
  const now = Date.now();
  const next = loadBotSchedules(userId).map((item) => {
    if (item.scheduleId !== scheduleId) return item;
    const nextEnabled = !item.enabled;
    return {
      ...item,
      enabled: nextEnabled,
      nextRunAtMs: nextEnabled
        ? Math.max(now + 60_000, item.nextRunAtMs)
        : item.nextRunAtMs,
      updatedAtMs: now,
    };
  });
  saveBotSchedules(userId, next);
  return next;
}

export function deleteBotSchedule(
  userId: string,
  scheduleId: string,
): BotScheduleItem[] {
  const next = loadBotSchedules(userId).filter(
    (item) => item.scheduleId !== scheduleId,
  );
  saveBotSchedules(userId, next);
  return next;
}

export function markBotScheduleExecuted(
  userId: string,
  scheduleId: string,
): BotScheduleItem[] {
  const now = Date.now();
  const next = loadBotSchedules(userId).map((item) => {
    if (item.scheduleId !== scheduleId) return item;
    return {
      ...item,
      lastRunAtMs: now,
      nextRunAtMs: now + Math.max(1, item.intervalHours) * 60 * 60 * 1000,
      updatedAtMs: now,
    };
  });
  saveBotSchedules(userId, next);
  return next;
}

export function loadGroupAutoReplyMap(userId: string): Record<string, boolean> {
  if (!userId || typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(groupAutoReplyStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, boolean>)
      : {};
  } catch {
    return {};
  }
}

export function setGroupAutoReplyEnabled(
  userId: string,
  groupId: string,
  enabled: boolean,
): Record<string, boolean> {
  const current = loadGroupAutoReplyMap(userId);
  const next = { ...current, [groupId]: enabled };
  if (typeof window !== 'undefined' && userId) {
    try {
      window.localStorage.setItem(
        groupAutoReplyStorageKey(userId),
        JSON.stringify(next),
      );
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function defaultTopicForPreset(preset: BotPresetType): string {
  switch (preset) {
    case 'forex_lesson':
      return 'Understanding Support, Resistance, and Patience Before Entry';
    case 'risk_tip':
      return 'Why 1% Risk Per Trade & Always Using Stop Loss Protects Your Account';
    case 'academy_promo':
      return 'Learn Step-by-Step in Usy FX Academy (Free, Paid & VIP Classes)';
    case 'vtu_promo':
      return 'Affordable Live MTN, Airtel, Glo & 9mobile Data + Instant Bills on USY FX';
    case 'custom':
    default:
      return 'Daily Community Market & Learning Update';
  }
}

export async function generateBotBroadcastDraft(params: {
  targetName: string;
  targetKind: BotTargetKind;
  presetType: BotPresetType;
  topic: string;
  language: BotLanguageMode;
}): Promise<string> {
  let liveDataContext = '';
  if (params.presetType === 'vtu_promo') {
    try {
      const liveSummary = await fetchLiveDataPlansSummaryForBot(
        params.language === 'en' ? 'en' : 'ha',
      );
      if (liveSummary.plans.length > 0) {
        liveDataContext = `Live USY FX Data Prices:\n${liveSummary.text}`;
      }
    } catch {
      // Fall back without blocking draft generation
    }
  }

  const languageLabel =
    params.language === 'ha'
      ? 'Hausa'
      : params.language === 'en'
        ? 'English'
        : 'Bilingual (Hausa + English)';

  const presetLabelMap: Record<BotPresetType, string> = {
    forex_lesson: 'Educational Forex Lesson',
    risk_tip: 'Trading Risk Management & Psychology Tip',
    academy_promo: 'Usy FX Academy & VIP Channel Invitation',
    vtu_promo: 'USY FX Live Data, Airtime & Utility Bills Update',
    custom: 'Custom Community Broadcast',
  };

  const topicText =
    params.topic.trim() || defaultTopicForPreset(params.presetType);

  const prompt = [
    `Create a ${presetLabelMap[params.presetType]} for ${params.targetKind === 'channel' ? 'Channel' : 'Group'} "${params.targetName}".`,
    `Topic / Angle: ${topicText}`,
    `Language: ${languageLabel}.`,
    'Keep the message under 1250 characters, engaging, practical, and easy to read on mobile.',
  ].join('\n');

  const res = await queryDeepThink({
    mode: 'channel_bot',
    prompt,
    context: liveDataContext || undefined,
  });

  return res.answer.trim().slice(0, 1850);
}

export async function publishBotBroadcastToTarget(params: {
  targetKind: BotTargetKind;
  targetId: string;
  senderId: string;
  senderName: string;
  text: string;
  knownGroupMeta?: { memberIds: string[]; messageSeq: number };
  knownChannelMeta?: {
    isVip: boolean;
    creatorId?: string;
    vipMemberIds?: string[];
    messageSeq: number;
  };
}): Promise<string> {
  const body = params.text.trim();
  if (!body) {
    throw new Error('Broadcast message cannot be empty.');
  }

  const prefix = body.startsWith('🤖') ? '' : '🤖 USY FX Bot\n\n';
  const finalText = `${prefix}${body}`.slice(0, 1980);
  const botAuthorName = `${params.senderName.trim().slice(0, 66) || 'USY FX'} · 🤖 Bot`;

  if (params.targetKind === 'channel') {
    await publishFirestoreChannelPost({
      channelId: params.targetId,
      authorId: params.senderId,
      authorName: botAuthorName,
      text: finalText,
      knownChannelMeta: params.knownChannelMeta,
    });
  } else {
    await sendFirestoreGroupMessage({
      groupId: params.targetId,
      senderId: params.senderId,
      senderName: botAuthorName,
      text: finalText,
      knownGroupMeta: params.knownGroupMeta,
    });
  }

  return finalText;
}
