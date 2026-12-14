import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  CalendarClock,
  CheckCircle2,
  Loader2,
  MessageSquareText,
  Pause,
  Play,
  Send,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  BotLanguageMode,
  BotPresetType,
  BotScheduleItem,
  BotTargetKind,
  createBotSchedule,
  defaultTopicForPreset,
  deleteBotSchedule,
  generateBotBroadcastDraft,
  loadGroupAutoReplyMap,
  markBotScheduleExecuted,
  publishBotBroadcastToTarget,
  setGroupAutoReplyEnabled,
  toggleBotSchedule,
} from '../lib/botAutomation';
import { extractReadableError } from '../lib/thinkApi';
import { Language } from '../lib/i18n';
import { ChannelRoom, GroupRoom } from '../types/social';
import { useBackHandler } from '../lib/backNavigation';
import { EducationalDisclaimer } from './EducationalDisclaimer';

interface ChannelGroupBotModalProps {
  isOpen: boolean;
  language: Language;
  currentUserId: string;
  currentUserName: string;
  isAdmin: boolean;
  channels: ChannelRoom[];
  groups: GroupRoom[];
  initialTargetKind?: BotTargetKind;
  initialTargetId?: string;
  schedules: BotScheduleItem[];
  onSchedulesChange: (next: BotScheduleItem[]) => void;
  onGroupAutoReplyChange?: (map: Record<string, boolean>) => void;
  onShowToast?: (msg: string) => void;
  onClose: () => void;
}

type BotModalTab = 'compose' | 'schedules' | 'autoreply';

export const ChannelGroupBotModal: React.FC<ChannelGroupBotModalProps> = ({
  isOpen,
  language,
  currentUserId,
  currentUserName,
  isAdmin,
  channels,
  groups,
  initialTargetKind,
  initialTargetId,
  schedules,
  onSchedulesChange,
  onGroupAutoReplyChange,
  onShowToast,
  onClose,
}) => {
  useBackHandler(isOpen, onClose);

  const isHa = language === 'ha';

  const eligibleChannels = useMemo(
    () =>
      channels.filter((ch) => isAdmin || ch.creatorId === currentUserId),
    [channels, isAdmin, currentUserId],
  );

  const eligibleGroups = useMemo(
    () =>
      groups.filter((gr) => gr.memberIds.includes(currentUserId)),
    [groups, currentUserId],
  );

  const [activeTab, setActiveTab] = useState<BotModalTab>('compose');
  const [targetKind, setTargetKind] = useState<BotTargetKind>('channel');
  const [targetId, setTargetId] = useState<string>('');
  const [presetType, setPresetType] = useState<BotPresetType>('forex_lesson');
  const [botLanguage, setBotLanguage] = useState<BotLanguageMode>(
    isHa ? 'bilingual' : 'en',
  );
  const [topic, setTopic] = useState<string>('');
  const [draftText, setDraftText] = useState<string>('');
  const [intervalHours, setIntervalHours] = useState<number>(24);

  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [runningScheduleId, setRunningScheduleId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [autoReplyMap, setAutoReplyMap] = useState<Record<string, boolean>>(() =>
    loadGroupAutoReplyMap(currentUserId),
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setAutoReplyMap(loadGroupAutoReplyMap(currentUserId));

    const preferredKind: BotTargetKind =
      initialTargetKind &&
      ((initialTargetKind === 'channel' && eligibleChannels.length > 0) ||
        (initialTargetKind === 'group' && eligibleGroups.length > 0))
        ? initialTargetKind
        : eligibleChannels.length > 0
          ? 'channel'
          : 'group';

    setTargetKind(preferredKind);

    if (preferredKind === 'channel') {
      const found =
        initialTargetId &&
        eligibleChannels.find((ch) => ch.id === initialTargetId);
      setTargetId(found ? found.id : eligibleChannels[0]?.id ?? '');
    } else {
      const found =
        initialTargetId &&
        eligibleGroups.find((gr) => gr.id === initialTargetId);
      setTargetId(found ? found.id : eligibleGroups[0]?.id ?? '');
    }
  }, [
    isOpen,
    currentUserId,
    initialTargetKind,
    initialTargetId,
    eligibleChannels,
    eligibleGroups,
  ]);

  if (!isOpen) return null;

  const targetOptions =
    targetKind === 'channel' ? eligibleChannels : eligibleGroups;

  const selectedTargetName =
    targetOptions.find((item) => item.id === targetId)?.name ?? '';

  const selectedChannel =
    targetKind === 'channel'
      ? eligibleChannels.find((c) => c.id === targetId)
      : undefined;

  const selectedGroup =
    targetKind === 'group'
      ? eligibleGroups.find((g) => g.id === targetId)
      : undefined;

  const presetOptions: Array<{
    id: BotPresetType;
    labelHa: string;
    labelEn: string;
  }> = [
    {
      id: 'forex_lesson',
      labelHa: 'Darasi na Forex',
      labelEn: 'Forex Lesson',
    },
    {
      id: 'risk_tip',
      labelHa: 'Kariyar Asusu (Risk Tip)',
      labelEn: 'Risk Management Tip',
    },
    {
      id: 'academy_promo',
      labelHa: 'Tallar Academy & VIP',
      labelEn: 'VIP & Academy Invite',
    },
    {
      id: 'vtu_promo',
      labelHa: 'Farashin Data & Bills',
      labelEn: 'Live Data & VTU Promo',
    },
    {
      id: 'custom',
      labelHa: 'Rubutu na Musamman',
      labelEn: 'Custom Topic',
    },
  ];

  const handleGenerateDraft = async () => {
    if (!targetId || !selectedTargetName) {
      setErrorMsg(
        isHa
          ? 'Zaɓi Channel ko Group da za a tura wa saƙo tukuna.'
          : 'Please select a Channel or Group first.',
      );
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setGenerating(true);
    try {
      const generated = await generateBotBroadcastDraft({
        targetKind,
        targetName: selectedTargetName,
        presetType,
        topic: topic.trim() || defaultTopicForPreset(presetType),
        language: botLanguage,
      });
      setDraftText(generated);
    } catch (err) {
      setErrorMsg(
        extractReadableError(
          err,
          isHa
            ? 'Ba a iya rubuta saƙon bot a yanzu ba.'
            : 'Unable to generate bot draft right now.',
        ),
      );
    } finally {
      setGenerating(false);
    }
  };

  const handlePublishNow = async () => {
    if (!targetId) {
      setErrorMsg(
        isHa ? 'Zaɓi Channel ko Group tukuna.' : 'Select a target first.',
      );
      return;
    }
    if (!draftText.trim()) {
      setErrorMsg(
        isHa
          ? 'Rubuta saƙo ko danna "Tsara da Bot" tukuna.'
          : 'Write a message or generate one with Bot first.',
      );
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setPublishing(true);
    try {
      await publishBotBroadcastToTarget({
        targetKind,
        targetId,
        senderId: currentUserId,
        senderName: currentUserName,
        text: draftText,
        knownChannelMeta: selectedChannel
          ? {
              isVip: Boolean(selectedChannel.isVip),
              creatorId: selectedChannel.creatorId,
              vipMemberIds: selectedChannel.vipMemberIds,
              messageSeq: selectedChannel.messageSeq ?? 0,
            }
          : undefined,
        knownGroupMeta: selectedGroup
          ? {
              memberIds: selectedGroup.memberIds,
              messageSeq: selectedGroup.messageSeq ?? 0,
            }
          : undefined,
      });
      const doneMsg = isHa
        ? `An tura saƙon bot zuwa "${selectedTargetName}" cikin nasara!`
        : `Bot broadcast posted to "${selectedTargetName}"!`;
      setSuccessMsg(doneMsg);
      setDraftText('');
      onShowToast?.(doneMsg);
    } catch (err) {
      setErrorMsg(
        extractReadableError(
          err,
          isHa
            ? 'Ba a iya tura saƙon zuwa Channel/Group ba.'
            : 'Failed to publish message.',
        ),
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleSaveSchedule = () => {
    if (!targetId || !selectedTargetName) {
      setErrorMsg(
        isHa
          ? 'Zaɓi Channel ko Group domin saita jadawali.'
          : 'Select a target Channel or Group first.',
      );
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    const updated = createBotSchedule({
      ownerId: currentUserId,
      targetKind,
      targetId,
      targetName: selectedTargetName,
      presetType,
      topic: topic.trim() || defaultTopicForPreset(presetType),
      language: botLanguage,
      intervalHours,
    });
    onSchedulesChange(updated);
    const msg = isHa
      ? `An adana jadawalin Bot ga "${selectedTargetName}" (kowace awa ${intervalHours}).`
      : `Schedule saved for "${selectedTargetName}" (every ${intervalHours}h).`;
    setSuccessMsg(msg);
    onShowToast?.(msg);
  };

  const handleRunScheduleNow = async (item: BotScheduleItem) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setRunningScheduleId(item.scheduleId);
    try {
      const generated = await generateBotBroadcastDraft({
        targetKind: item.targetKind,
        targetName: item.targetName,
        presetType: item.presetType,
        topic: item.topic,
        language: item.language,
      });
      const ch =
        item.targetKind === 'channel'
          ? channels.find((c) => c.id === item.targetId)
          : undefined;
      const gr =
        item.targetKind === 'group'
          ? groups.find((g) => g.id === item.targetId)
          : undefined;
      await publishBotBroadcastToTarget({
        targetKind: item.targetKind,
        targetId: item.targetId,
        senderId: currentUserId,
        senderName: currentUserName,
        text: generated,
        knownChannelMeta: ch
          ? {
              isVip: Boolean(ch.isVip),
              creatorId: ch.creatorId,
              vipMemberIds: ch.vipMemberIds,
              messageSeq: ch.messageSeq ?? 0,
            }
          : undefined,
        knownGroupMeta: gr
          ? {
              memberIds: gr.memberIds,
              messageSeq: gr.messageSeq ?? 0,
            }
          : undefined,
      });
      onSchedulesChange(markBotScheduleExecuted(currentUserId, item.scheduleId));
      const msg = isHa
        ? `Bot ya tura sabon saƙo zuwa "${item.targetName}"!`
        : `Bot posted update to "${item.targetName}"!`;
      setSuccessMsg(msg);
      onShowToast?.(msg);
    } catch (err) {
      setErrorMsg(
        extractReadableError(
          err,
          isHa
            ? 'Ba a iya gudanar da jadawalin bot ba.'
            : 'Unable to run scheduled bot post.',
        ),
      );
    } finally {
      setRunningScheduleId(null);
    }
  };

  const handleToggleGroupAutoReply = (groupId: string) => {
    const nextEnabled = !Boolean(autoReplyMap[groupId]);
    const nextMap = setGroupAutoReplyEnabled(currentUserId, groupId, nextEnabled);
    setAutoReplyMap(nextMap);
    onGroupAutoReplyChange?.(nextMap);
    onShowToast?.(
      nextEnabled
        ? isHa
          ? 'An kunna amsar @bot kai-tsaye a wannan Group.'
          : 'Enabled @bot auto-reply for this group.'
        : isHa
          ? 'An kashe amsar @bot a wannan Group.'
          : 'Disabled @bot auto-reply for this group.',
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="usyfx-bot-studio-title"
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-emerald-50/70 dark:bg-emerald-950/30">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="usyfx-bot-studio-title"
                className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate"
              >
                {isHa
                  ? 'USY FX Bot na Channel & Group'
                  : 'USY FX Channel & Group Bot'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                {isHa
                  ? 'Tura darussa, nasihu, da tallace-tallace kai-tsaye'
                  : 'Generate, publish, and schedule broadcasts + @bot replies'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isHa ? 'Rufe' : 'Close'}
            className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center gap-2 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('compose')}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'compose'
                ? 'bg-emerald-600 text-white'
                : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isHa ? 'Tura Saƙo Yanzu' : 'Draft & Post'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('schedules')}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'schedules'
                ? 'bg-emerald-600 text-white'
                : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>
              {isHa ? 'Jadawalin Kai-Tsaye' : 'Auto-Schedule'} (
              {schedules.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('autoreply')}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'autoreply'
                ? 'bg-emerald-600 text-white'
                : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            <MessageSquareText className="w-3.5 h-3.5" />
            <span>{isHa ? 'Amsar @bot a Group' : 'Group @bot Reply'}</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {activeTab === 'autoreply' ? (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {isHa
                  ? 'Idan ka kunna wannan ga wani Group, duk lokacin da memba ya rubuta "@bot <tambaya>" ko "/lot 500 1 25" yayin da kake cikin Group ɗin, Bot zai amsa nan take a cikin Group.'
                  : 'When enabled for a Group, typing "@bot <question>" or "/lot 500 1 25" while you have that Group open triggers an instant USY FX Bot reply in the group chat.'}
              </div>

              {eligibleGroups.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                  {isHa
                    ? 'Baka shiga wani Group ba tukuna. Kirkiri ko shiga Group a sashen Chat.'
                    : 'You are not in any Groups yet. Create or join a Group in Chat.'}
                </div>
              ) : (
                <div className="space-y-2">
                  {eligibleGroups.map((gr) => {
                    const enabled = Boolean(autoReplyMap[gr.id]);
                    return (
                      <div
                        key={gr.id}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                            <Users className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {gr.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {gr.memberIds.length}{' '}
                              {isHa ? 'mambobi' : 'members'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleGroupAutoReply(gr.id)}
                          className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors shrink-0 ${
                            enabled
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {enabled
                            ? isHa
                              ? 'A Kunne'
                              : 'Active'
                            : isHa
                              ? 'Kunna @bot'
                              : 'Enable @bot'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Shared Target & Preset Form */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                    {isHa ? 'Wurin Turawa' : 'Destination Type'}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTargetKind('channel');
                        setTargetId(eligibleChannels[0]?.id ?? '');
                      }}
                      className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold transition-colors ${
                        targetKind === 'channel'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Channel ({eligibleChannels.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTargetKind('group');
                        setTargetId(eligibleGroups[0]?.id ?? '');
                      }}
                      className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold transition-colors ${
                        targetKind === 'group'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Group ({eligibleGroups.length})
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="bot-target-select"
                    className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1"
                  >
                    {targetKind === 'channel'
                      ? isHa
                        ? 'Zaɓi Channel'
                        : 'Select Channel'
                      : isHa
                        ? 'Zaɓi Group'
                        : 'Select Group'}
                  </label>
                  <select
                    id="bot-target-select"
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value)}
                    disabled={targetOptions.length === 0}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    {targetOptions.length === 0 ? (
                      <option value="">
                        {targetKind === 'channel'
                          ? isHa
                            ? 'Babu Channel naka tukuna'
                            : 'No owned channels yet'
                          : isHa
                            ? 'Babu Group tukuna'
                            : 'No groups yet'}
                      </option>
                    ) : (
                      targetOptions.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="bot-preset-select"
                    className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1"
                  >
                    {isHa ? 'Nau’in Saƙo' : 'Content Preset'}
                  </label>
                  <select
                    id="bot-preset-select"
                    value={presetType}
                    onChange={(e) =>
                      setPresetType(e.target.value as BotPresetType)
                    }
                    className="w-full min-h-[38px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    {presetOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {isHa ? p.labelHa : p.labelEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="bot-lang-select"
                    className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1"
                  >
                    {isHa ? 'Harshe' : 'Language'}
                  </label>
                  <select
                    id="bot-lang-select"
                    value={botLanguage}
                    onChange={(e) =>
                      setBotLanguage(e.target.value as BotLanguageMode)
                    }
                    className="w-full min-h-[38px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <option value="ha">Hausa</option>
                    <option value="en">English</option>
                    <option value="bilingual">
                      {isHa ? 'Hausa + English (Duka Biyu)' : 'Bilingual (Hausa + English)'}
                    </option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="bot-topic-input"
                  className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1"
                >
                  {isHa
                    ? 'Taken Saƙo (Zaɓi ne — idan ba a cika ba Bot zai zaɓa)'
                    : 'Topic / Instruction (Optional)'}
                </label>
                <input
                  id="bot-topic-input"
                  type="text"
                  maxLength={200}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder={defaultTopicForPreset(presetType)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              {activeTab === 'compose' ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleGenerateDraft()}
                      disabled={generating || targetOptions.length === 0}
                      className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-2 transition-opacity"
                    >
                      {generating ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Sparkles className="w-4 h-4" />
                      )}
                      <span>
                        {generating
                          ? isHa
                            ? 'Bot yana rubutawa...'
                            : 'Bot is writing...'
                          : isHa
                            ? 'Tsara Saƙo da Bot'
                            : 'Generate Draft with Bot'}
                      </span>
                    </button>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {draftText.length} / 1850
                    </span>
                  </div>

                  <textarea
                    rows={7}
                    maxLength={1850}
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    placeholder={
                      isHa
                        ? 'Danna "Tsara Saƙo da Bot" a sama ko ka rubuta saƙonka anan...'
                        : 'Click "Generate Draft with Bot" above or type your broadcast text here...'
                    }
                    className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => void handlePublishNow()}
                      disabled={
                        publishing ||
                        !draftText.trim() ||
                        targetOptions.length === 0
                      }
                      className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                    >
                      {publishing ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      <span>
                        {publishing
                          ? isHa
                            ? 'Ana turawa...'
                            : 'Publishing...'
                          : targetKind === 'channel'
                            ? isHa
                              ? 'Tura zuwa Channel Yanzu'
                              : 'Post to Channel Now'
                            : isHa
                              ? 'Tura zuwa Group Yanzu'
                              : 'Post to Group Now'}
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-end gap-3">
                    <div className="flex-1">
                      <label
                        htmlFor="bot-interval-select"
                        className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1"
                      >
                        {isHa ? 'Maimaitawa (Kowace Awa)' : 'Repeat Frequency'}
                      </label>
                      <select
                        id="bot-interval-select"
                        value={intervalHours}
                        onChange={(e) =>
                          setIntervalHours(Number(e.target.value))
                        }
                        className="w-full min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                      >
                        <option value={1}>
                          {isHa ? 'Kowace awa 1' : 'Every 1 hour'}
                        </option>
                        <option value={6}>
                          {isHa ? 'Kowace awa 6' : 'Every 6 hours'}
                        </option>
                        <option value={12}>
                          {isHa ? 'Kowace awa 12' : 'Every 12 hours'}
                        </option>
                        <option value={24}>
                          {isHa ? 'Kowace rana (awa 24)' : 'Every 24 hours (Daily)'}
                        </option>
                        <option value={48}>
                          {isHa ? 'Kwana biyu-biyu (awa 48)' : 'Every 48 hours'}
                        </option>
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={handleSaveSchedule}
                      disabled={targetOptions.length === 0}
                      className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <CalendarClock className="w-4 h-4" />
                      <span>
                        {isHa ? 'Saita Auto-Post' : 'Save Auto-Schedule'}
                      </span>
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isHa
                      ? 'Lura: Jadawalin yana tura saƙo kai-tsaye duk lokacin da lokaci ya cika alhali manhajar tana buɗe a na’urarka. Hakanan zaka iya danna "Tura Yanzu" a kowane lokaci.'
                      : 'Note: Scheduled broadcasts run automatically when due while USY FX is open on your device. You can also trigger "Run Now" anytime.'}
                  </p>

                  {schedules.length === 0 ? (
                    <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                      {isHa
                        ? 'Babu jadawalin Auto-Post tukuna. Zaɓi Channel ko Group a sama ka saita.'
                        : 'No auto-post schedules yet. Configure a target above and click Save Auto-Schedule.'}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {schedules.map((item) => {
                        const running = runningScheduleId === item.scheduleId;
                        const nextLabel = new Date(
                          item.nextRunAtMs,
                        ).toLocaleString(isHa ? 'en-NG' : 'en-US', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        });
                        return (
                          <div
                            key={item.scheduleId}
                            className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold uppercase text-slate-700 dark:text-slate-300">
                                    {item.targetKind}
                                  </span>
                                  <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                    {item.targetName}
                                  </p>
                                  <span
                                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                                      item.enabled
                                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                    }`}
                                  >
                                    {item.enabled
                                      ? isHa
                                        ? 'Yana Aiki'
                                        : 'Active'
                                      : isHa
                                        ? 'An Dakatar'
                                        : 'Paused'}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                                  {item.topic}
                                </p>
                                <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                                  {isHa ? 'Kowace awa' : 'Every'}{' '}
                                  {item.intervalHours}h ·{' '}
                                  {isHa ? 'Na gaba:' : 'Next:'} {nextLabel}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void handleRunScheduleNow(item)}
                                  disabled={running}
                                  title={isHa ? 'Tura Yanzu' : 'Run Now'}
                                  className="min-h-[32px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                                >
                                  {running ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Send className="w-3 h-3" />
                                  )}
                                  <span>{isHa ? 'Tura Yanzu' : 'Run'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSchedulesChange(
                                      toggleBotSchedule(
                                        currentUserId,
                                        item.scheduleId,
                                      ),
                                    )
                                  }
                                  title={
                                    item.enabled
                                      ? isHa
                                        ? 'Dakatar'
                                        : 'Pause'
                                      : isHa
                                        ? 'Ci gaba'
                                        : 'Resume'
                                  }
                                  className="min-h-[32px] min-w-[32px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
                                >
                                  {item.enabled ? (
                                    <Pause className="w-3.5 h-3.5" />
                                  ) : (
                                    <Play className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSchedulesChange(
                                      deleteBotSchedule(
                                        currentUserId,
                                        item.scheduleId,
                                      ),
                                    )
                                  }
                                  title={isHa ? 'Goge' : 'Delete'}
                                  className="min-h-[32px] min-w-[32px] rounded-lg border border-rose-200 dark:border-rose-900/70 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-4 sm:px-5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 shrink-0">
          <EducationalDisclaimer variant="footer" />
        </div>
      </div>
    </div>
  );
};
