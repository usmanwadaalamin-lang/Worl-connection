import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Loader2,
  Megaphone,
  RefreshCw,
  Search,
  Send,
  Upload,
  Users,
  Video,
  X,
} from 'lucide-react';
import { ChannelRoom, UserProfile } from '../types/social';
import { Translations } from '../lib/i18n';
import {
  clearDriveAccessToken,
  connectGoogleDriveWithPopup,
  getDriveAccessToken,
  getDriveConnectedEmail,
  GoogleDriveVideoFile,
  listGoogleDriveVideos,
  uploadVideoToGoogleDriveResumable,
} from '../lib/googleDrive';
import { publishFirestoreChannelPost } from '../lib/firestoreSocial';
import { formatMediaDuration } from '../lib/mediaPosts';
import { useBackHandler } from '../lib/backNavigation';

interface AdminChannelDriveModalProps {
  isOpen: boolean;
  channels: ChannelRoom[];
  users: UserProfile[];
  currentUserId: string;
  currentUserName: string;
  initialChannelId?: string | null;
  t: Translations;
  onClose: () => void;
  onOpenChannel: (channelId: string) => void;
  onToast: (msg: string) => void;
}

function cleanVideoTitle(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
}

export function AdminChannelDriveModal({
  isOpen,
  channels,
  users,
  currentUserId,
  currentUserName,
  initialChannelId,
  t,
  onClose,
  onOpenChannel,
  onToast,
}: AdminChannelDriveModalProps) {
  useBackHandler(isOpen, onClose);

  const [driveConnected, setDriveConnected] = useState<boolean>(() =>
    Boolean(getDriveAccessToken()),
  );
  const [driveEmail, setDriveEmail] = useState<string | null>(() =>
    getDriveConnectedEmail(),
  );
  const [connectingDrive, setConnectingDrive] = useState(false);

  const [channelFilter, setChannelFilter] = useState<'vip' | 'all'>('vip');
  const [channelSearch, setChannelSearch] = useState('');
  const [selectedChannelId, setSelectedChannelId] = useState<string>('');

  const [videoCaption, setVideoCaption] = useState('');
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [publishing, setPublishing] = useState(false);
  const [publishingDriveFileId, setPublishingDriveFileId] = useState<
    string | null
  >(null);

  const [driveSearch, setDriveSearch] = useState('');
  const [driveVideos, setDriveVideos] = useState<GoogleDriveVideoFile[]>([]);
  const [loadingDriveList, setLoadingDriveList] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [publishedSuccess, setPublishedSuccess] = useState<{
    channelId: string;
    channelName: string;
    isVip: boolean;
    videoUrl: string;
    videoTitle: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);

  const userById = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const u of users) {
      map.set(u.id, u);
    }
    return map;
  }, [users]);

  const sortedChannels = useMemo(() => {
    return [...channels].sort((a, b) => {
      const aVip = a.isVip ? 1 : 0;
      const bVip = b.isVip ? 1 : 0;
      if (aVip !== bVip) return bVip - aVip;
      return a.name.localeCompare(b.name);
    });
  }, [channels]);

  const vipChannelsCount = useMemo(
    () => channels.filter((c) => c.isVip).length,
    [channels],
  );

  const filteredChannels = useMemo(() => {
    const q = channelSearch.trim().toLowerCase();
    return sortedChannels.filter((c) => {
      if (channelFilter === 'vip' && !c.isVip) return false;
      if (!q) return true;
      const creatorName = (
        userById.get(c.creatorId)?.name ||
        c.creatorName ||
        ''
      ).toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        creatorName.includes(q)
      );
    });
  }, [sortedChannels, channelFilter, channelSearch, userById]);

  const selectedChannel = useMemo(
    () => channels.find((c) => c.id === selectedChannelId) ?? null,
    [channels, selectedChannelId],
  );

  useEffect(() => {
    if (!isOpen) {
      uploadAbortRef.current?.abort();
      return;
    }
    setDriveConnected(Boolean(getDriveAccessToken()));
    setDriveEmail(getDriveConnectedEmail());
    setErrorMsg(null);

    const hasVip = channels.some((c) => c.isVip);
    setChannelFilter(hasVip ? 'vip' : 'all');

    if (initialChannelId && channels.some((c) => c.id === initialChannelId)) {
      const initCh = channels.find((c) => c.id === initialChannelId);
      if (initCh && !initCh.isVip) {
        setChannelFilter('all');
      }
      setSelectedChannelId(initialChannelId);
    } else if (!selectedChannelId || !channels.some((c) => c.id === selectedChannelId)) {
      const firstVip = sortedChannels.find((c) => c.isVip);
      setSelectedChannelId(firstVip?.id ?? sortedChannels[0]?.id ?? '');
    }
  }, [isOpen, initialChannelId, channels, sortedChannels, selectedChannelId]);

  useEffect(() => {
    if (isOpen && driveConnected && driveVideos.length === 0) {
      void loadDriveVideosList('');
    }
  }, [isOpen, driveConnected]);

  useEffect(() => {
    return () => {
      uploadAbortRef.current?.abort();
    };
  }, []);

  const loadDriveVideosList = async (searchText = driveSearch) => {
    setLoadingDriveList(true);
    setErrorMsg(null);
    try {
      const files = await listGoogleDriveVideos({ search: searchText });
      setDriveVideos(files);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'DRIVE_TOKEN_EXPIRED' || code === 'DRIVE_NOT_CONNECTED') {
        setDriveConnected(false);
        setDriveEmail(null);
      } else {
        setErrorMsg(code || 'Unable to load videos from Google Drive.');
      }
    } finally {
      setLoadingDriveList(false);
    }
  };

  const handleConnectDrive = async () => {
    setErrorMsg(null);
    setConnectingDrive(true);
    try {
      const res = await connectGoogleDriveWithPopup();
      setDriveConnected(true);
      setDriveEmail(res.email);
      await loadDriveVideosList('');
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'DRIVE_ACCOUNT_MISMATCH') {
        setErrorMsg(
          'Please sign in with the same Admin Google account used for World Connection.',
        );
      } else if (code === 'DRIVE_NO_ACCESS_TOKEN') {
        setErrorMsg(
          'Google did not grant Drive access permission. Please try again.',
        );
      } else if (!code.includes('popup-closed-by-user')) {
        setErrorMsg(code || 'Unable to connect Google Drive right now.');
      }
    } finally {
      setConnectingDrive(false);
    }
  };

  const handleDisconnectDrive = () => {
    clearDriveAccessToken();
    setDriveConnected(false);
    setDriveEmail(null);
    setDriveVideos([]);
  };

  const publishToSelectedChannel = async (
    channel: ChannelRoom,
    videoTitle: string,
    videoUrl: string,
  ) => {
    const cleanTitle = videoTitle.trim();
    const text = (cleanTitle ? `${cleanTitle}\n${videoUrl}` : videoUrl).slice(
      0,
      2000,
    );
    await publishFirestoreChannelPost({
      channelId: channel.id,
      authorId: currentUserId,
      authorName: currentUserName,
      text,
      knownChannelMeta: {
        isVip: Boolean(channel.isVip),
        creatorId: channel.creatorId,
        vipMemberIds: channel.vipMemberIds,
        messageSeq: channel.messageSeq,
      },
    });
    setPublishedSuccess({
      channelId: channel.id,
      channelName: channel.name,
      isVip: Boolean(channel.isVip),
      videoUrl,
      videoTitle: cleanTitle || videoUrl,
    });
    onToast(t.adminStudioSuccessTitle);
  };

  const handleUploadAndPublish = async () => {
    if (!selectedChannel) {
      setErrorMsg(t.adminStudioPickChannelFirstErr);
      return;
    }
    if (!pickedFile) return;

    setErrorMsg(null);
    setPublishedSuccess(null);
    const controller = new AbortController();
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = controller;
    setUploading(true);
    setUploadPct(1);

    try {
      const folderName = `${selectedChannel.isVip ? 'VIP Channel' : 'Channel'} - ${selectedChannel.name}`
        .trim()
        .slice(0, 80);

      const uploaded = await uploadVideoToGoogleDriveResumable({
        file: pickedFile,
        shareWithLink: true,
        folderName,
        signal: controller.signal,
        onProgress: setUploadPct,
      });

      setUploading(false);
      setPublishing(true);

      const captionToUse =
        videoCaption.trim() || cleanVideoTitle(pickedFile.name) || pickedFile.name;
      await publishToSelectedChannel(
        selectedChannel,
        captionToUse,
        uploaded.videoUrl,
      );

      setPickedFile(null);
      setVideoCaption('');
      void loadDriveVideosList(driveSearch);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'ABORTED') return;
      if (code === 'DRIVE_TOKEN_EXPIRED' || code === 'DRIVE_NOT_CONNECTED') {
        setDriveConnected(false);
        setDriveEmail(null);
        setErrorMsg(
          'Google Drive session expired. Please reconnect Google Drive and try again.',
        );
      } else {
        setErrorMsg(code || 'Unable to upload and publish video.');
      }
    } finally {
      setUploading(false);
      setPublishing(false);
      setUploadPct(0);
      uploadAbortRef.current = null;
    }
  };

  const handlePublishExistingDriveVideo = async (file: GoogleDriveVideoFile) => {
    if (!selectedChannel) {
      setErrorMsg(t.adminStudioPickChannelFirstErr);
      return;
    }
    setErrorMsg(null);
    setPublishedSuccess(null);
    setPublishingDriveFileId(file.id);
    try {
      const captionToUse =
        videoCaption.trim() || cleanVideoTitle(file.name) || file.name;
      await publishToSelectedChannel(
        selectedChannel,
        captionToUse,
        file.webViewLink,
      );
      setVideoCaption('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to publish video to channel.',
      );
    } finally {
      setPublishingDriveFileId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-channel-drive-modal-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[92dvh] bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300 text-[11px] font-bold">
              <HardDrive className="w-3.5 h-3.5" />
              <span>{t.adminDriveBadge}</span>
            </div>
            <h2
              id="admin-channel-drive-modal-title"
              className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100"
            >
              {t.adminDriveStudioTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.adminDriveStudioSub}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancel}
            className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {errorMsg && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          {publishedSuccess && (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    {t.adminStudioSuccessTitle}
                  </p>
                  <p className="text-xs text-emerald-800 dark:text-emerald-300 truncate">
                    {publishedSuccess.isVip ? 'VIP: ' : ''}
                    {publishedSuccess.channelName} · {publishedSuccess.videoTitle}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onOpenChannel(publishedSuccess.channelId);
                    onClose();
                  }}
                  className="min-h-[36px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t.adminStudioOpenChannelBtn}</span>
                </button>
                <a
                  href={publishedSuccess.videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-3 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <span>Drive</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          )}

          {/* Step 1: Select Channel (VIP First) */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {t.adminStudioSelectChannelLabel}
              </label>
              <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5">
                <button
                  type="button"
                  onClick={() => setChannelFilter('vip')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 ${
                    channelFilter === 'vip'
                      ? 'bg-amber-500 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Crown className="w-3 h-3" />
                  <span>
                    {t.adminStudioVipOnlyFilter} ({vipChannelsCount})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setChannelFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                    channelFilter === 'all'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t.adminStudioAllChannelsFilter} ({channels.length})
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={channelSearch}
                onChange={(e) => setChannelSearch(e.target.value)}
                placeholder={t.adminStudioSearchChannels}
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-0.5">
              {filteredChannels.length === 0 ? (
                <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                  {t.adminStudioNoChannels}
                </div>
              ) : (
                filteredChannels.map((ch) => {
                  const isSelected = ch.id === selectedChannelId;
                  const ownerName =
                    userById.get(ch.creatorId)?.name ||
                    ch.creatorName ||
                    'Creator';
                  const vipCount = ch.vipMemberIds?.length ?? 0;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        setSelectedChannelId(ch.id);
                        setPublishedSuccess(null);
                      }}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border transition flex items-center justify-between gap-2.5 ${
                        isSelected
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 ring-1 ring-sky-500/40'
                          : 'border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {ch.isVip ? (
                            <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          ) : (
                            <Megaphone className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                          )}
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {ch.name}
                          </span>
                          {ch.isVip && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[10px] font-bold shrink-0">
                              VIP
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 truncate">
                          <span className="truncate">{ownerName}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-0.5 tabular-nums shrink-0">
                            <Users className="w-3 h-3" />
                            {ch.isVip ? `${vipCount} VIP` : ch.followersCount}
                          </span>
                        </div>
                      </div>
                      {isSelected && (
                        <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {selectedChannel && (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                  Folder: {selectedChannel.isVip ? 'VIP Channel' : 'Channel'} -{' '}
                  {selectedChannel.name}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onOpenChannel(selectedChannel.id);
                    onClose();
                  }}
                  className="text-sky-600 dark:text-sky-400 font-semibold hover:underline shrink-0"
                >
                  {t.adminStudioOpenChannelBtn}
                </button>
              </div>
            )}
          </section>

          {/* Step 2: Connect Admin Google Drive & Upload Video */}
          <section className="rounded-2xl border border-sky-200 dark:border-sky-800/70 bg-white dark:bg-slate-900 p-3.5 space-y-3">
            {!driveConnected ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {t.adminDriveCourseHint}
                </p>
                <button
                  type="button"
                  disabled={connectingDrive}
                  onClick={() => void handleConnectDrive()}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-xs shrink-0"
                >
                  {connectingDrive ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <HardDrive className="w-4 h-4 text-sky-600" />
                  )}
                  <span>{t.coursesDriveConnectBtn}</span>
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-sky-800 dark:text-sky-300 truncate">
                    {t.coursesDriveConnectedAs} {driveEmail || 'Google Drive'}
                  </span>
                  <button
                    type="button"
                    onClick={handleDisconnectDrive}
                    className="text-rose-600 dark:text-rose-400 hover:underline font-semibold"
                  >
                    {t.coursesDriveDisconnectBtn}
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                    {t.adminStudioCaptionLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={videoCaption}
                    onChange={(e) => setVideoCaption(e.target.value)}
                    placeholder={t.adminStudioCaptionPlaceholder}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,video/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) {
                      setPickedFile(file);
                      setErrorMsg(null);
                      if (!videoCaption.trim()) {
                        setVideoCaption(cleanVideoTitle(file.name));
                      }
                    }
                  }}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploading || publishing}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[42px] px-4 rounded-xl border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-950/60 disabled:opacity-50 text-sky-800 dark:text-sky-300 text-xs font-semibold inline-flex items-center gap-2"
                  >
                    <Video className="w-4 h-4 shrink-0" />
                    <span>{t.adminStudioPickFileBtn}</span>
                  </button>

                  {pickedFile && (
                    <button
                      type="button"
                      disabled={uploading || publishing || !selectedChannel}
                      onClick={() => void handleUploadAndPublish()}
                      className="flex-1 min-w-[200px] min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs"
                    >
                      {uploading || publishing ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <Upload className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {publishing
                          ? t.adminStudioPublishingLabel
                          : uploading
                            ? `${uploadPct}%`
                            : t.adminStudioUploadPublishBtn}
                      </span>
                    </button>
                  )}
                </div>

                {pickedFile && (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {pickedFile.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {pickedFile.size >= 1024 * 1024 * 1024
                          ? `${(pickedFile.size / (1024 * 1024 * 1024)).toFixed(2)} GB`
                          : `${Math.max(1, Math.round(pickedFile.size / (1024 * 1024)))} MB`}
                      </p>
                    </div>
                    {!uploading && !publishing && (
                      <button
                        type="button"
                        onClick={() => setPickedFile(null)}
                        aria-label={t.cancel}
                        className="p-1 rounded-lg text-slate-500 hover:text-rose-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}

                {(uploading || publishing) && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                      <span>
                        {publishing
                          ? t.adminStudioPublishingLabel
                          : t.coursesDriveUploadingLabel}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums">
                          {publishing ? '100%' : `${uploadPct}%`}
                        </span>
                        {uploading && (
                          <button
                            type="button"
                            onClick={() => uploadAbortRef.current?.abort()}
                            className="text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-0.5"
                          >
                            <X className="w-3 h-3" />
                            <span>{t.cancel}</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-200"
                        style={{
                          width: `${publishing ? 100 : Math.max(4, uploadPct)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Existing Google Drive Videos */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    {t.adminStudioExistingTitle}
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={driveSearch}
                        onChange={(e) => setDriveSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void loadDriveVideosList(driveSearch);
                          }
                        }}
                        placeholder={t.coursesDriveSearchPlaceholder}
                        className="w-full min-h-[36px] pl-8 pr-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={loadingDriveList}
                      onClick={() => void loadDriveVideosList(driveSearch)}
                      aria-label={t.coursesDrivePickExistingBtn}
                      className="min-h-[36px] min-w-[36px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${loadingDriveList ? 'animate-spin' : ''}`}
                      />
                    </button>
                  </div>

                  <div className="max-h-48 overflow-y-auto space-y-1.5">
                    {loadingDriveList ? (
                      <div className="py-4 flex items-center justify-center gap-2 text-xs text-slate-500">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Loading Drive videos...</span>
                      </div>
                    ) : driveVideos.length === 0 ? (
                      <div className="py-4 text-center text-xs text-slate-500 flex flex-col items-center gap-1">
                        <FolderOpen className="w-5 h-5 text-slate-400" />
                        <span>{t.coursesDriveEmpty}</span>
                      </div>
                    ) : (
                      driveVideos.map((file) => {
                        const sizeMb =
                          file.sizeBytes > 0
                            ? file.sizeBytes >= 1024 * 1024 * 1024
                              ? `${(file.sizeBytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
                              : `${Math.max(1, Math.round(file.sizeBytes / (1024 * 1024)))} MB`
                            : '';
                        const durStr = file.durationSec
                          ? formatMediaDuration(file.durationSec)
                          : '';
                        const busyRow = publishingDriveFileId === file.id;
                        return (
                          <div
                            key={file.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {file.name}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                                {durStr && (
                                  <span className="tabular-nums">{durStr}</span>
                                )}
                                {sizeMb && (
                                  <span className="tabular-nums">{sizeMb}</span>
                                )}
                                <span
                                  className={
                                    file.shared
                                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                      : 'text-amber-600 dark:text-amber-400 font-semibold'
                                  }
                                >
                                  {file.shared ? 'Shared' : 'Private'}
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={
                                !selectedChannel ||
                                busyRow ||
                                uploading ||
                                publishing
                              }
                              onClick={() =>
                                void handlePublishExistingDriveVideo(file)
                              }
                              className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                            >
                              {busyRow ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Send className="w-3.5 h-3.5" />
                              )}
                              <span>{t.adminChannelDrivePostBtn}</span>
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
