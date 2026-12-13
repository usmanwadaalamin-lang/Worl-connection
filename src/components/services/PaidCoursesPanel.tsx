import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Film,
  GraduationCap,
  Loader2,
  Lock,
  Plus,
  Trash2,
  Unlock,
  Upload,
  Users,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import {
  CourseCategory,
  CourseItem,
  CourseLessonItem,
  DataWalletSummary,
  VerifiedBadgeItem,
} from '../../types/social';
import { Translations } from '../../lib/i18n';
import {
  formatNaira,
  openPaystackCheckout,
  verifyPaystackPaymentOnServer,
} from '../../lib/paystack';
import {
  addLessonToCourse,
  createPaidCourseWithInitialLesson,
  enrollInPaidCourse,
  fetchUnlockedCourseLessons,
  subscribeActiveCourses,
  subscribeUserCourseEnrollments,
} from '../../lib/firestoreServices';
import {
  formatMediaDuration,
  uploadCourseLessonVideo,
} from '../../lib/mediaPosts';
import {
  ADMIN_DRIVE_EMAIL,
  clearDriveAccessToken,
  connectGoogleDriveWithPopup,
  extractGoogleDriveVideoId,
  getDriveAccessToken,
  getDriveConnectedEmail,
  GoogleDriveVideoFile,
  isDriveSessionValid,
  listGoogleDriveVideos,
  uploadVideoToGoogleDriveResumable,
} from '../../lib/googleDrive';
import {
  extractYouTubeVideoIdFromUrl,
  extractYouTubeVideoIds,
} from '../../lib/youtube';
import { YouTubeEmbed } from '../YouTubeEmbed';
import { VerifiedBadge } from '../VerifiedBadge';
import { copyTextToClipboard } from '../../lib/inviteLinks';
import { Copy, FolderOpen, HardDrive, Mail, RefreshCw, Search } from 'lucide-react';

interface PaidCoursesPanelProps {
  userId: string;
  userName: string;
  userHandle: string;
  userEmail: string;
  isAdmin: boolean;
  wallet: DataWalletSummary | null;
  verifiedBadges: Record<string, VerifiedBadgeItem>;
  t: Translations;
  onOpenFundWallet: () => void;
  onToast: (msg: string) => void;
}

const COURSE_CATEGORIES: Array<{ id: CourseCategory; label: string }> = [
  { id: 'business', label: 'Forex, Trading & Business' },
  { id: 'skills', label: 'Vocational & Skills' },
  { id: 'tech', label: 'Tech & Coding' },
  { id: 'language', label: 'Languages' },
  { id: 'religion', label: 'Islamic & Moral Studies' },
  { id: 'other', label: 'Other' },
];

function isDirectPlayableVideoUrl(url: string): boolean {
  const lower = url.trim().toLowerCase();
  if (!/^https?:\/\//.test(lower)) return false;
  if (lower.includes('res.cloudinary.com/') && lower.includes('/video/upload/')) {
    return true;
  }
  const cleanPath = lower.split('?')[0].split('#')[0];
  return (
    cleanPath.endsWith('.mp4') ||
    cleanPath.endsWith('.webm') ||
    cleanPath.endsWith('.mov') ||
    cleanPath.endsWith('.m4v') ||
    cleanPath.endsWith('.ogg')
  );
}

function extractVimeoVideo(
  rawUrl: string,
): { videoId: string; hash: string | null } | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'vimeo.com' && host !== 'player.vimeo.com') return null;
  const segments = parsed.pathname.split('/').filter(Boolean);
  const queryHash = parsed.searchParams.get('h') || '';
  const safeQueryHash = /^[A-Za-z0-9]{6,24}$/.test(queryHash) ? queryHash : null;

  for (let i = 0; i < segments.length; i += 1) {
    if (/^\d{4,15}$/.test(segments[i])) {
      const nextSeg = segments[i + 1] || '';
      const pathHash =
        host === 'vimeo.com' && /^[A-Za-z0-9]{6,24}$/.test(nextSeg)
          ? nextSeg
          : null;
      return {
        videoId: segments[i],
        hash: safeQueryHash || pathHash,
      };
    }
  }
  return null;
}

function mapCourseVideoError(err: unknown, fallback: string): string {
  const code = err instanceof Error ? err.message : '';
  if (code === 'ABORTED') return '';
  if (code === 'VIDEO_TOO_LONG') {
    return 'Direct upload supports up to 4 hours. For longer sessions, upload to YouTube (Unlisted) or Google Drive and paste the link below.';
  }
  if (code === 'VIDEO_TOO_LARGE') {
    return 'Video exceeds the 100 MB direct-upload limit. For 1+ hour HD videos, upload to YouTube (Unlisted) or Google Drive and paste the link below — it plays right inside the lesson!';
  }
  if (code === 'INVALID_MEDIA') {
    return 'Unsupported video format. Please choose MP4, MOV, or WebM.';
  }
  if (code === 'VIDEO_UPLOAD_UNAVAILABLE') {
    return 'Video upload is temporarily unavailable. You can paste a YouTube or Google Drive link instead.';
  }
  if (code === 'VIDEO_URL_TOO_LONG') {
    return 'Generated video link exceeded 512 characters.';
  }
  return code.trim() || fallback;
}

export function PaidCoursesPanel({
  userId,
  userName,
  userHandle,
  userEmail,
  isAdmin,
  wallet,
  verifiedBadges,
  t,
  onOpenFundWallet,
  onToast,
}: PaidCoursesPanelProps) {
  const [subTab, setSubTab] = useState<'browse' | 'create'>('browse');
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [enrolledIds, setEnrolledIds] = useState<Set<string>>(new Set());
  const [paystackEmailInput, setPaystackEmailInput] = useState('');
  const [busyCourseId, setBusyCourseId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Active open course reader + lessons
  const [openCourseId, setOpenCourseId] = useState<string | null>(null);
  const [lessonsByCourse, setLessonsByCourse] = useState<Record<string, CourseLessonItem[]>>({});
  const [loadingLessonsId, setLoadingLessonsId] = useState<string | null>(null);

  // Add lesson state for creators
  const [addingLessonCourseId, setAddingLessonCourseId] = useState<string | null>(null);
  const [newLessonTitle, setNewLessonTitle] = useState('');
  const [newLessonDuration, setNewLessonDuration] = useState('15 mins');
  const [newLessonVideoUrl, setNewLessonVideoUrl] = useState('');
  const [newLessonPoster, setNewLessonPoster] = useState('');
  const [newLessonContent, setNewLessonContent] = useState('');
  const [savingLesson, setSavingLesson] = useState(false);
  const [newLessonUploading, setNewLessonUploading] = useState(false);
  const [newLessonUploadPct, setNewLessonUploadPct] = useState(0);
  const newLessonAbortRef = useRef<AbortController | null>(null);
  const newLessonFileInputRef = useRef<HTMLInputElement | null>(null);

  // Create course form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CourseCategory>('business');
  const [priceText, setPriceText] = useState('2500');
  const [firstLessonTitle, setFirstLessonTitle] = useState('');
  const [firstLessonDuration, setFirstLessonDuration] = useState('20 mins');
  const [firstLessonVideoUrl, setFirstLessonVideoUrl] = useState('');
  const [firstLessonPoster, setFirstLessonPoster] = useState('');
  const [firstLessonContent, setFirstLessonContent] = useState('');
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [firstLessonUploading, setFirstLessonUploading] = useState(false);
  const [firstLessonUploadPct, setFirstLessonUploadPct] = useState(0);
  const firstLessonAbortRef = useRef<AbortController | null>(null);
  const firstLessonFileInputRef = useRef<HTMLInputElement | null>(null);

  // Google Drive integration state (token lives in memory only via googleDrive.ts)
  const [driveDrawerTarget, setDriveDrawerTarget] = useState<'first' | 'new' | null>(null);
  const [driveConnected, setDriveConnected] = useState<boolean>(() =>
    Boolean(getDriveAccessToken()),
  );
  const [driveEmail, setDriveEmail] = useState<string | null>(() =>
    getDriveConnectedEmail(),
  );
  const [driveConnecting, setDriveConnecting] = useState(false);
  const [driveVideos, setDriveVideos] = useState<GoogleDriveVideoFile[]>([]);
  const [driveLoadingList, setDriveLoadingList] = useState(false);
  const [driveSearch, setDriveSearch] = useState('');
  const [drivePrivateNoticeUrl, setDrivePrivateNoticeUrl] = useState<string | null>(null);
  const [pendingDriveUpload, setPendingDriveUpload] = useState<{
    file: File;
    target: 'first' | 'new';
    folderLabel?: string;
  } | null>(null);
  const [driveUploadingTarget, setDriveUploadingTarget] = useState<'first' | 'new' | null>(null);
  const [driveUploadPct, setDriveUploadPct] = useState(0);
  const driveUploadAbortRef = useRef<AbortController | null>(null);
  const driveFirstInputRef = useRef<HTMLInputElement | null>(null);
  const driveNewInputRef = useRef<HTMLInputElement | null>(null);

  const walletBalance = wallet?.balanceNgn ?? 0;

  useEffect(() => {
    const unsubCourses = subscribeActiveCourses(userId, setCourses);
    const unsubEnroll = subscribeUserCourseEnrollments(userId, setEnrolledIds);
    return () => {
      unsubCourses();
      unsubEnroll();
    };
  }, [userId]);

  useEffect(() => {
    return () => {
      firstLessonAbortRef.current?.abort();
      newLessonAbortRef.current?.abort();
      driveUploadAbortRef.current?.abort();
    };
  }, []);

  const loadDriveVideosList = async (searchText = driveSearch) => {
    setDriveLoadingList(true);
    setErrorMsg('');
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
      setDriveLoadingList(false);
    }
  };

  const handleConnectDrive = async () => {
    setErrorMsg('');
    setDriveConnecting(true);
    try {
      const res = await connectGoogleDriveWithPopup();
      setDriveConnected(true);
      setDriveEmail(res.email);
      await loadDriveVideosList('');
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'DRIVE_ACCOUNT_MISMATCH') {
        setErrorMsg(
          'Please select the same Google account you used to sign into USY FX.',
        );
      } else if (code === 'DRIVE_NO_ACCESS_TOKEN') {
        setErrorMsg('Google did not grant Drive access permission. Please try again.');
      } else if (!code.includes('popup-closed-by-user')) {
        setErrorMsg(code || 'Unable to connect Google Drive right now.');
      }
    } finally {
      setDriveConnecting(false);
    }
  };

  const handleDisconnectDrive = () => {
    clearDriveAccessToken();
    setDriveConnected(false);
    setDriveEmail(null);
    setDriveVideos([]);
  };

  const handleConfirmDriveUpload = async () => {
    if (!pendingDriveUpload || !isAdmin) return;
    const uploadItem = pendingDriveUpload;
    const { file, target, folderLabel } = uploadItem;
    setPendingDriveUpload(null);
    setErrorMsg('');
    setDrivePrivateNoticeUrl(null);

    if (!isDriveSessionValid()) {
      setDriveConnecting(true);
      try {
        const res = await connectGoogleDriveWithPopup();
        setDriveConnected(true);
        setDriveEmail(res.email);
      } catch (err) {
        const code = err instanceof Error ? err.message : '';
        if (!code.includes('popup-closed-by-user')) {
          setErrorMsg(code || 'Unable to reconnect Google Drive.');
        }
        setPendingDriveUpload(uploadItem);
        return;
      } finally {
        setDriveConnecting(false);
      }
    }

    const controller = new AbortController();
    driveUploadAbortRef.current?.abort();
    driveUploadAbortRef.current = controller;
    setDriveUploadingTarget(target);
    setDriveUploadPct(1);

    try {
      const folderName = folderLabel
        ? `USY FX - ${folderLabel}`.slice(0, 80)
        : 'USY FX Courses';
      const uploaded = await uploadVideoToGoogleDriveResumable({
        file,
        shareWithLink: true,
        folderName,
        signal: controller.signal,
        onProgress: setDriveUploadPct,
      });
      const durLabel = uploaded.durationSec
        ? formatMediaDuration(uploaded.durationSec)
        : undefined;

      if (target === 'first') {
        setFirstLessonVideoUrl(uploaded.videoUrl);
        setFirstLessonPoster('');
        if (durLabel && (!firstLessonDuration.trim() || firstLessonDuration === '20 mins')) {
          setFirstLessonDuration(durLabel);
        }
      } else {
        setNewLessonVideoUrl(uploaded.videoUrl);
        setNewLessonPoster('');
        if (durLabel && (!newLessonDuration.trim() || newLessonDuration === '15 mins')) {
          setNewLessonDuration(durLabel);
        }
      }

      if (!uploaded.sharedByLink) {
        setDrivePrivateNoticeUrl(uploaded.videoUrl);
      }
      onToast(t.coursesDriveDetected);
      await loadDriveVideosList(driveSearch);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'ABORTED') return;
      if (code === 'DRIVE_TOKEN_EXPIRED' || code === 'DRIVE_NOT_CONNECTED') {
        setDriveConnected(false);
        setDriveEmail(null);
        setPendingDriveUpload(uploadItem);
        setErrorMsg('Google Drive session expired. Click "Upload to Drive" to reconnect and resume.');
      } else {
        setErrorMsg(mapCourseVideoError(err, 'Unable to upload video to Google Drive.'));
      }
    } finally {
      setDriveUploadingTarget(null);
      setDriveUploadPct(0);
      driveUploadAbortRef.current = null;
      if (driveFirstInputRef.current) driveFirstInputRef.current.value = '';
      if (driveNewInputRef.current) driveNewInputRef.current.value = '';
    }
  };

  const handleUploadVideoFile = async (
    file: File,
    target: 'first' | 'new',
  ) => {
    setErrorMsg('');
    const controller = new AbortController();
    if (target === 'first') {
      firstLessonAbortRef.current?.abort();
      firstLessonAbortRef.current = controller;
      setFirstLessonUploading(true);
      setFirstLessonUploadPct(2);
    } else {
      newLessonAbortRef.current?.abort();
      newLessonAbortRef.current = controller;
      setNewLessonUploading(true);
      setNewLessonUploadPct(2);
    }

    try {
      const result = await uploadCourseLessonVideo({
        file,
        signal: controller.signal,
        onProgress: (pct) => {
          if (target === 'first') {
            setFirstLessonUploadPct(pct);
          } else {
            setNewLessonUploadPct(pct);
          }
        },
      });

      if (target === 'first') {
        setFirstLessonVideoUrl(result.videoUrl);
        setFirstLessonPoster(result.posterDataUrl);
        if (!firstLessonDuration.trim() || firstLessonDuration === '20 mins') {
          setFirstLessonDuration(result.durationLabel);
        }
      } else {
        setNewLessonVideoUrl(result.videoUrl);
        setNewLessonPoster(result.posterDataUrl);
        if (!newLessonDuration.trim() || newLessonDuration === '15 mins') {
          setNewLessonDuration(result.durationLabel);
        }
      }
      onToast(t.coursesVideoAttached);
    } catch (err) {
      const readable = mapCourseVideoError(err, 'Unable to upload lesson video.');
      if (readable) {
        setErrorMsg(readable);
      }
    } finally {
      if (target === 'first') {
        setFirstLessonUploading(false);
        setFirstLessonUploadPct(0);
        firstLessonAbortRef.current = null;
        if (firstLessonFileInputRef.current) {
          firstLessonFileInputRef.current.value = '';
        }
      } else {
        setNewLessonUploading(false);
        setNewLessonUploadPct(0);
        newLessonAbortRef.current = null;
        if (newLessonFileInputRef.current) {
          newLessonFileInputRef.current.value = '';
        }
      }
    }
  };

  const handleLoadLessons = async (course: CourseItem) => {
    if (openCourseId === course.courseId) {
      setOpenCourseId(null);
      return;
    }
    setOpenCourseId(course.courseId);
    setLoadingLessonsId(course.courseId);
    setErrorMsg('');
    try {
      const list = await fetchUnlockedCourseLessons(course);
      setLessonsByCourse((prev) => ({ ...prev, [course.courseId]: list }));
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Unable to load course lessons.',
      );
    } finally {
      setLoadingLessonsId(null);
    }
  };

  const handleEnroll = async (course: CourseItem, method: 'wallet' | 'paystack') => {
    setErrorMsg('');
    if (course.creatorId === userId) {
      await handleLoadLessons(course);
      return;
    }
    if (method === 'wallet' && walletBalance < course.priceNgn) {
      setErrorMsg(t.insufficientWalletHint);
      return;
    }
    const effectiveEmail = userEmail.trim() || paystackEmailInput.trim();
    if (method === 'paystack' && (!effectiveEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(effectiveEmail))) {
      setErrorMsg('Enter a valid email address for your Paystack receipt.');
      return;
    }

    setBusyCourseId(course.courseId);
    try {
      let paystackRef: string | undefined;
      if (method === 'paystack') {
        const ref = await openPaystackCheckout({
          email: effectiveEmail,
          amountNgn: course.priceNgn,
          channelId: `svc_course_${course.courseId}`,
          channelName: `Course: ${course.title}`,
          billingCycle: 'once',
          userId,
        });
        const verified = await verifyPaystackPaymentOnServer({
          reference: ref,
          channelId: `svc_course_${course.courseId}`,
          expectedAmountNgn: course.priceNgn,
          billingCycle: 'once',
          categoryHint: 'Course',
          customerName: userName,
          details: `Course: ${course.title}`,
        });
        paystackRef = verified.reference;
      }

      await enrollInPaidCourse({
        course,
        userId,
        userName,
        paymentMethod: method,
        paystackReference: paystackRef,
      });

      onToast(`${t.coursesEnrolledBadge}: ${course.title}`);
      const list = await fetchUnlockedCourseLessons(course);
      setLessonsByCourse((prev) => ({ ...prev, [course.courseId]: list }));
      setOpenCourseId(course.courseId);
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYSTACK_CANCELLED') {
        return;
      }
      setErrorMsg(
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Unable to enroll in course.',
      );
    } finally {
      setBusyCourseId(null);
    }
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (firstLessonUploading || driveUploadingTarget === 'first') {
      setErrorMsg(t.coursesUploadingVideo);
      return;
    }
    const priceNgn = Math.round(Number(priceText.replace(/[^\d]/g, '')));
    if (title.trim().length < 3 || description.trim().length < 5) {
      setErrorMsg('Enter a valid course title and description.');
      return;
    }
    if (!Number.isFinite(priceNgn) || priceNgn < 100 || priceNgn > 10000000) {
      setErrorMsg('Course price must be between ₦100 and ₦10,000,000.');
      return;
    }
    if (firstLessonTitle.trim().length < 2 || firstLessonContent.trim().length < 10) {
      setErrorMsg('Lesson 1 requires a title and at least 10 characters of lesson notes.');
      return;
    }

    setCreatingCourse(true);
    try {
      await createPaidCourseWithInitialLesson({
        creatorId: userId,
        creatorName: userName,
        creatorHandle: userHandle,
        title: title.trim(),
        description: description.trim(),
        category,
        priceNgn,
        firstLessonTitle: firstLessonTitle.trim(),
        firstLessonContent: firstLessonContent.trim(),
        firstLessonDuration: firstLessonDuration.trim() || '15 mins',
        firstLessonVideoUrl: firstLessonVideoUrl.trim() || undefined,
      });
      setTitle('');
      setDescription('');
      setFirstLessonTitle('');
      setFirstLessonDuration('20 mins');
      setFirstLessonContent('');
      setFirstLessonVideoUrl('');
      setFirstLessonPoster('');
      setSubTab('browse');
      onToast('Course published! Students can now enroll and watch lessons.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create course.');
    } finally {
      setCreatingCourse(false);
    }
  };

  const handleAddLesson = async (e: React.FormEvent, course: CourseItem) => {
    e.preventDefault();
    setErrorMsg('');
    if (newLessonUploading || driveUploadingTarget === 'new') {
      setErrorMsg(t.coursesUploadingVideo);
      return;
    }
    if (newLessonTitle.trim().length < 2 || newLessonContent.trim().length < 10) {
      setErrorMsg('Lesson title (2+ chars) and notes (10+ chars) are required.');
      return;
    }
    setSavingLesson(true);
    try {
      const newLessonId = await addLessonToCourse({
        course,
        creatorId: course.creatorId,
        title: newLessonTitle.trim(),
        content: newLessonContent.trim(),
        durationLabel: newLessonDuration.trim() || '15 mins',
        videoUrl: newLessonVideoUrl.trim() || undefined,
      });
      setNewLessonTitle('');
      setNewLessonDuration('15 mins');
      setNewLessonContent('');
      setNewLessonVideoUrl('');
      setNewLessonPoster('');
      setAddingLessonCourseId(null);
      onToast('New lesson added!');

      const updatedCourse: CourseItem = {
        ...course,
        lessonIds: course.lessonIds.includes(newLessonId)
          ? course.lessonIds
          : [...course.lessonIds, newLessonId],
      };
      setOpenCourseId(course.courseId);
      setLoadingLessonsId(course.courseId);
      try {
        const list = await fetchUnlockedCourseLessons(updatedCourse);
        setLessonsByCourse((prev) => ({ ...prev, [course.courseId]: list }));
      } finally {
        setLoadingLessonsId(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add lesson.');
    } finally {
      setSavingLesson(false);
    }
  };

  const renderVideoAttachmentControls = (params: {
    target: 'first' | 'new';
    videoUrl: string;
    onChangeVideoUrl: (val: string) => void;
    posterDataUrl: string;
    onClearVideo: () => void;
    uploading: boolean;
    uploadPct: number;
    fileInputRef: React.RefObject<HTMLInputElement | null>;
    onCancelUpload: () => void;
    courseTitleContext?: string;
    courseIdContext?: string;
  }) => {
    const trimmedUrl = params.videoUrl.trim();
    const ytId = trimmedUrl ? extractYouTubeVideoIdFromUrl(trimmedUrl) : null;
    const driveId = trimmedUrl ? extractGoogleDriveVideoId(trimmedUrl) : null;
    const vimeoMeta = trimmedUrl ? extractVimeoVideo(trimmedUrl) : null;
    const isUploadedVideo = Boolean(
      trimmedUrl && isDirectPlayableVideoUrl(trimmedUrl),
    );
    const detectedLabel = ytId
      ? t.coursesYoutubeDetected
      : driveId
        ? t.coursesDriveDetected
        : vimeoMeta
          ? t.coursesVimeoDetected
          : t.coursesVideoAttached;

    const resolvedCourseName = (
      params.courseTitleContext ||
      title ||
      'Paid Course'
    ).trim();
    const resolvedLessonTitle = (
      params.target === 'first' ? firstLessonTitle : newLessonTitle
    ).trim();
    const mailSubject = encodeURIComponent(
      `[USY FX Course Video] ${resolvedCourseName}`,
    );
    const mailBody = encodeURIComponent(
      [
        'Hello USY FX Admin,',
        '',
        'Please upload this video to Admin Google Drive and attach it to my Paid Course:',
        `Creator: ${userName} (${userEmail || userHandle})`,
        `Course: ${resolvedCourseName}${params.courseIdContext ? ` (ID: ${params.courseIdContext})` : ''}`,
        resolvedLessonTitle ? `Lesson: ${resolvedLessonTitle}` : null,
        '',
        '(Attach or share the video file with this email)',
      ]
        .filter(Boolean)
        .join('\n'),
    );
    const mailtoHref = `mailto:${ADMIN_DRIVE_EMAIL}?subject=${mailSubject}&body=${mailBody}`;

    return (
      <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/40 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <Film className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>{t.coursesVideoUploadHint}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={params.fileInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime,video/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleUploadVideoFile(file, params.target);
                }
              }}
            />

            <button
              type="button"
              disabled={params.uploading || driveUploadingTarget !== null}
              onClick={() => params.fileInputRef.current?.click()}
              className="min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              {params.uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>
                {params.uploading ? t.coursesUploadingVideo : t.coursesUploadVideoBtn}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next =
                  driveDrawerTarget === params.target ? null : params.target;
                setDriveDrawerTarget(next);
                if (isAdmin && next && driveConnected && driveVideos.length === 0) {
                  void loadDriveVideosList('');
                }
              }}
              className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition ${
                driveDrawerTarget === params.target
                  ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                  : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {isAdmin ? (
                <HardDrive className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              ) : (
                <Mail className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              )}
              <span>
                {isAdmin ? t.coursesDriveBtn : t.creatorSendEmailDriveBtn}
              </span>
            </button>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-200/90 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/50 rounded-lg px-2.5 py-1.5">
          {t.coursesLongVideoTip}
        </p>

        {driveDrawerTarget === params.target && !isAdmin && (
          <div className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-white dark:bg-slate-900 p-3 space-y-2.5">
            <div className="flex items-start gap-2">
              <Mail className="w-4 h-4 text-sky-600 dark:text-sky-400 mt-0.5 shrink-0" />
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {t.creatorSendEmailDriveTitle}
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {t.creatorSendEmailCourseDesc}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={mailtoHref}
                className="min-h-[38px] px-3.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{t.creatorEmailActionBtn}</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  void copyTextToClipboard(ADMIN_DRIVE_EMAIL).then(() => {
                    onToast(`${ADMIN_DRIVE_EMAIL}`);
                  });
                }}
                className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{t.creatorCopyAdminEmailBtn}</span>
              </button>
            </div>
          </div>
        )}

        {driveDrawerTarget === params.target && isAdmin && (
          <div className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-white dark:bg-slate-900 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 font-bold">
                <HardDrive className="w-3 h-3" />
                <span>{t.adminDriveBadge}</span>
              </span>
              <span className="text-slate-500 dark:text-slate-400 truncate">
                Folder: USY FX - {resolvedCourseName}
              </span>
            </div>
            {!driveConnected ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {t.adminDriveCourseHint}
                </p>
                <button
                  type="button"
                  disabled={driveConnecting}
                  onClick={() => void handleConnectDrive()}
                  className="min-h-[42px] px-4 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2.5 shadow-xs cursor-pointer shrink-0"
                >
                  {driveConnecting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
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
                    className="text-rose-600 dark:text-rose-400 hover:underline font-semibold cursor-pointer"
                  >
                    {t.coursesDriveDisconnectBtn}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={params.target === 'first' ? driveFirstInputRef : driveNewInputRef}
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,video/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setPendingDriveUpload({
                          file,
                          target: params.target,
                          folderLabel: params.courseTitleContext || title || undefined,
                        });
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={driveUploadingTarget !== null || params.uploading}
                    onClick={() =>
                      (params.target === 'first'
                        ? driveFirstInputRef
                        : driveNewInputRef
                      ).current?.click()
                    }
                    className="min-h-[38px] px-3 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{t.coursesDriveUploadNewBtn}</span>
                  </button>

                  <div className="flex-1 min-w-[160px] flex items-center gap-1.5">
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
                        className="w-full min-h-[36px] pl-8 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={driveLoadingList}
                      onClick={() => void loadDriveVideosList(driveSearch)}
                      aria-label={t.coursesDrivePickExistingBtn}
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${driveLoadingList ? 'animate-spin' : ''}`}
                      />
                    </button>
                  </div>
                </div>

                {driveUploadingTarget === params.target && (
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                      <span>{t.coursesDriveUploadingLabel}</span>
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums">{driveUploadPct}%</span>
                        <button
                          type="button"
                          onClick={() => driveUploadAbortRef.current?.abort()}
                          className="text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>{t.cancel}</span>
                        </button>
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        className="h-full bg-sky-600 transition-all duration-200"
                        style={{ width: `${Math.max(4, driveUploadPct)}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="max-h-52 overflow-y-auto space-y-1.5 pt-1">
                  {driveLoadingList ? (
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
                      return (
                        <button
                          key={file.id}
                          type="button"
                          onClick={() => {
                            params.onChangeVideoUrl(file.webViewLink);
                            if (durStr) {
                              if (
                                params.target === 'first' &&
                                (!firstLessonDuration.trim() ||
                                  firstLessonDuration === '20 mins')
                              ) {
                                setFirstLessonDuration(durStr);
                              } else if (
                                params.target === 'new' &&
                                (!newLessonDuration.trim() ||
                                  newLessonDuration === '15 mins')
                              ) {
                                setNewLessonDuration(durStr);
                              }
                            }
                            setDrivePrivateNoticeUrl(
                              file.shared ? null : file.webViewLink,
                            );
                            onToast(t.coursesDriveDetected);
                          }}
                          className="w-full text-left rounded-lg border border-slate-200 dark:border-slate-700/80 hover:border-sky-400 dark:hover:border-sky-600 bg-slate-50/70 dark:bg-slate-800/60 px-2.5 py-2 flex items-center justify-between gap-2 cursor-pointer transition"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {file.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                              {durStr && <span className="tabular-nums">{durStr}</span>}
                              {sizeMb && <span className="tabular-nums">{sizeMb}</span>}
                              <span
                                className={
                                  file.shared
                                    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                    : 'text-amber-600 dark:text-amber-400 font-semibold'
                                }
                              >
                                {file.shared ? 'Shared' : 'Private in Drive'}
                              </span>
                            </div>
                          </div>
                          <span className="text-[11px] font-bold text-sky-600 dark:text-sky-400 shrink-0">
                            Select
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>

                {drivePrivateNoticeUrl && (
                  <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-200 flex items-start justify-between gap-2">
                    <span>{t.coursesDrivePrivateWarn}</span>
                    <a
                      href={drivePrivateNoticeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold underline shrink-0 inline-flex items-center gap-0.5"
                    >
                      <span>Drive</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {params.uploading && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <span>{t.coursesUploadingVideo}</span>
              <div className="flex items-center gap-2">
                <span className="tabular-nums">{params.uploadPct}%</span>
                <button
                  type="button"
                  onClick={params.onCancelUpload}
                  className="text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  <span>{t.cancel}</span>
                </button>
              </div>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-200"
                style={{ width: `${Math.max(4, params.uploadPct)}%` }}
              />
            </div>
          </div>
        )}

        <input
          type="url"
          value={params.videoUrl}
          onChange={(e) => params.onChangeVideoUrl(e.target.value)}
          placeholder={t.coursesVideoUrlPlaceholder}
          className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
        />

        {(isUploadedVideo || ytId || driveId || vimeoMeta) && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-2.5 py-1.5 text-[11px] text-emerald-800 dark:text-emerald-300">
            <div className="flex items-center gap-2 min-w-0">
              {params.posterDataUrl ? (
                <img
                  src={params.posterDataUrl}
                  alt=""
                  className="w-9 h-6 rounded object-cover shrink-0 border border-emerald-300/60"
                />
              ) : (
                <Video className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate font-semibold">{detectedLabel}</span>
            </div>
            <button
              type="button"
              onClick={params.onClearVideo}
              className="text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer font-semibold"
            >
              <Trash2 className="w-3 h-3" />
              <span>{t.coursesRemoveVideoBtn}</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t.coursesTitle}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.coursesSub}</p>
        </div>

        <div className="flex gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('browse')}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              subTab === 'browse'
                ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {t.coursesBrowseTab}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('create')}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              subTab === 'create'
                ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {t.coursesCreateTab}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      {subTab === 'browse' && (
        <div className="space-y-3">
          {!userEmail.trim() && (
            <input
              type="email"
              value={paystackEmailInput}
              onChange={(e) => setPaystackEmailInput(e.target.value)}
              placeholder={`${t.paystackEmailLabel}: ${t.paystackEmailPlaceholder}`}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
            />
          )}

          {courses.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
              <GraduationCap className="w-9 h-9 mx-auto text-slate-400" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                {t.coursesNoCoursesYet}
              </p>
              <button
                type="button"
                onClick={() => setSubTab('create')}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>{t.coursesCreateTab}</span>
              </button>
            </div>
          ) : (
            courses.map((course) => {
              const isCreator = course.creatorId === userId;
              const canManageCourse = isCreator || isAdmin;
              const isEnrolled = enrolledIds.has(course.courseId);
              const unlocked = isCreator || isEnrolled || isAdmin;
              const isCreatorVerified = Boolean(verifiedBadges[course.creatorId]);
              const isOpen = openCourseId === course.courseId;
              const lessons = lessonsByCourse[course.courseId] || [];

              return (
                <div
                  key={course.courseId}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold uppercase">
                          {course.category}
                        </span>
                        {isCreator && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-bold">
                            {t.coursesCreatorBadge}
                          </span>
                        )}
                        {isEnrolled && (
                          <span className="px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[11px] font-bold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            {t.coursesEnrolledBadge}
                          </span>
                        )}
                      </div>
                      <h4 className="font-bold text-base text-slate-900 dark:text-slate-100 mt-1">
                        {course.title}
                      </h4>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                        <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                          {course.creatorName}
                          <VerifiedBadge
                            verified={isCreatorVerified}
                            label={t.verifiedMemberTag}
                          />
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <BookOpen className="w-3.5 h-3.5" />
                          {course.lessonsCount} {t.coursesLessonsCountLabel}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Users className="w-3.5 h-3.5" />
                          {course.enrolledCount} {t.coursesEnrolledCountLabel}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-bold text-base text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatNaira(course.priceNgn)}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {course.description}
                  </p>

                  {course.lessonPreviews.length > 0 && !isOpen && (
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {t.coursesCurriculumLabel}
                      </div>
                      {course.lessonPreviews.slice(0, 4).map((prev, idx) => (
                        <div
                          key={idx}
                          className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
                        >
                          {unlocked ? (
                            <Unlock className="w-3 h-3 text-emerald-600 shrink-0" />
                          ) : (
                            <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                          )}
                          <span className="truncate">{prev}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {unlocked ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleLoadLessons(course)}
                        className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <BookOpen className="w-4 h-4" />
                        <span>
                          {isOpen ? t.coursesHideLessonsBtn : t.coursesOpenLessonsBtn}
                        </span>
                      </button>

                      {canManageCourse && (
                        <button
                          type="button"
                          onClick={() =>
                            setAddingLessonCourseId((prev) =>
                              prev === course.courseId ? null : course.courseId,
                            )
                          }
                          className="min-h-[42px] px-3.5 rounded-xl border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>
                            {isCreator ? t.coursesAddLessonBtn : t.adminDriveAddLessonBtn}
                          </span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2 pt-1">
                      {walletBalance < course.priceNgn && (
                        <div className="flex items-center justify-between text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 rounded-lg px-3 py-1.5">
                          <span>Wallet: {formatNaira(walletBalance)}</span>
                          <button
                            type="button"
                            onClick={onOpenFundWallet}
                            className="font-bold underline cursor-pointer"
                          >
                            + {t.fundWalletBtn}
                          </button>
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={
                            busyCourseId === course.courseId ||
                            walletBalance < course.priceNgn
                          }
                          onClick={() => void handleEnroll(course, 'wallet')}
                          className="min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold px-3 py-2 flex items-center justify-center gap-1.5 cursor-pointer tabular-nums"
                        >
                          {busyCourseId === course.courseId ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Wallet className="w-4 h-4" />
                          )}
                          <span>
                            {t.payFromWalletBtn} · {formatNaira(course.priceNgn)}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={busyCourseId === course.courseId}
                          onClick={() => void handleEnroll(course, 'paystack')}
                          className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-800 dark:text-slate-100 text-xs font-semibold px-3 py-2 flex items-center justify-center gap-1.5 cursor-pointer tabular-nums"
                        >
                          <span>
                            {t.payViaPaystackBtn} · {formatNaira(course.priceNgn)}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  {canManageCourse && addingLessonCourseId === course.courseId && (
                    <form
                      onSubmit={(e) => void handleAddLesson(e, course)}
                      className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3 space-y-2.5"
                    >
                      <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                        {t.coursesAddNewLessonHeader}
                        {!isCreator && isAdmin ? ` — ${course.creatorName}` : ''}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          required
                          value={newLessonTitle}
                          onChange={(e) => setNewLessonTitle(e.target.value)}
                          placeholder="Lesson title..."
                          className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                        />
                        <input
                          type="text"
                          value={newLessonDuration}
                          onChange={(e) => setNewLessonDuration(e.target.value)}
                          placeholder="Duration (e.g. 20 mins)"
                          className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                        />
                      </div>

                      {renderVideoAttachmentControls({
                        target: 'new',
                        videoUrl: newLessonVideoUrl,
                        onChangeVideoUrl: (val) => {
                          setNewLessonVideoUrl(val);
                          if (!val.trim()) setNewLessonPoster('');
                        },
                        posterDataUrl: newLessonPoster,
                        onClearVideo: () => {
                          setNewLessonVideoUrl('');
                          setNewLessonPoster('');
                        },
                        uploading: newLessonUploading,
                        uploadPct: newLessonUploadPct,
                        fileInputRef: newLessonFileInputRef,
                        onCancelUpload: () => newLessonAbortRef.current?.abort(),
                        courseTitleContext: course.title,
                        courseIdContext: course.courseId,
                      })}

                      <textarea
                        rows={3}
                        required
                        value={newLessonContent}
                        onChange={(e) => setNewLessonContent(e.target.value)}
                        placeholder="Full lesson study notes and instructions..."
                        className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={savingLesson || newLessonUploading || driveUploadingTarget !== null}
                        className="min-h-[38px] px-4 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {savingLesson ? 'Saving...' : t.coursesSaveLessonBtn}
                      </button>
                    </form>
                  )}

                  {isOpen && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                      {loadingLessonsId === course.courseId ? (
                        <div className="py-4 flex items-center gap-2 text-xs text-slate-500">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Loading lessons...</span>
                        </div>
                      ) : lessons.length === 0 ? (
                        <p className="text-xs text-slate-500">No lessons found yet.</p>
                      ) : (
                        lessons.map((lesson) => {
                          const lessonUrl = lesson.videoUrl?.trim() || '';
                          const ytId = lessonUrl
                            ? extractYouTubeVideoIdFromUrl(lessonUrl)
                            : null;
                          const driveId = lessonUrl
                            ? extractGoogleDriveVideoId(lessonUrl)
                            : null;
                          const vimeoMeta = lessonUrl
                            ? extractVimeoVideo(lessonUrl)
                            : null;
                          const isDirectVideo = Boolean(
                            lessonUrl && isDirectPlayableVideoUrl(lessonUrl),
                          );
                          const extraNoteYouTubeIds = extractYouTubeVideoIds(
                            lesson.content,
                            4,
                          ).filter((id) => id !== ytId);
                          const hasInlineEmbed = Boolean(
                            ytId || driveId || vimeoMeta || isDirectVideo,
                          );

                          return (
                            <div
                              key={lesson.lessonId}
                              className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                                  {(lessonUrl || extraNoteYouTubeIds.length > 0) && (
                                    <Video className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  )}
                                  <span>
                                    {lesson.orderIndex}. {lesson.title}
                                  </span>
                                </span>
                                <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                                  {lesson.durationLabel}
                                </span>
                              </div>

                              {ytId && (
                                <YouTubeEmbed videoId={ytId} title={lesson.title} />
                              )}

                              {!ytId && driveId && (
                                <div className="overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-black">
                                  <div className="relative w-full aspect-video">
                                    <iframe
                                      src={`https://drive.google.com/file/d/${driveId}/preview`}
                                      title={lesson.title}
                                      loading="lazy"
                                      allow="autoplay; fullscreen"
                                      allowFullScreen
                                      className="absolute inset-0 w-full h-full border-0"
                                    />
                                  </div>
                                </div>
                              )}

                              {!ytId && !driveId && vimeoMeta && (
                                <div className="overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-black">
                                  <div className="relative w-full aspect-video">
                                    <iframe
                                      src={`https://player.vimeo.com/video/${vimeoMeta.videoId}${
                                        vimeoMeta.hash
                                          ? `?h=${encodeURIComponent(vimeoMeta.hash)}`
                                          : ''
                                      }`}
                                      title={lesson.title}
                                      loading="lazy"
                                      allow="autoplay; fullscreen; picture-in-picture"
                                      allowFullScreen
                                      className="absolute inset-0 w-full h-full border-0"
                                    />
                                  </div>
                                </div>
                              )}

                              {!ytId && !driveId && !vimeoMeta && isDirectVideo && (
                                <div className="overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-black">
                                  <video
                                    src={lessonUrl}
                                    controls
                                    playsInline
                                    preload="metadata"
                                    controlsList="nodownload"
                                    onContextMenu={(e) => e.preventDefault()}
                                    className="w-full aspect-video bg-black object-contain"
                                  />
                                </div>
                              )}

                              <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                                {lesson.content}
                              </p>

                              {extraNoteYouTubeIds.map((extraId) => (
                                <YouTubeEmbed
                                  key={extraId}
                                  videoId={extraId}
                                  title={lesson.title}
                                />
                              ))}

                              {!hasInlineEmbed && /^https?:\/\//i.test(lessonUrl) && (
                                <a
                                  href={lessonUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline pt-1"
                                >
                                  <span>{t.coursesOpenExternalVideo}</span>
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {subTab === 'create' && (
        <form
          onSubmit={(e) => void handleCreateCourse(e)}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-3.5"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.coursesFeeNote}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t.coursesTitleLabel}
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Usy FX Academy — Forex Mastery"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t.coursesPriceLabel}
              </label>
              <input
                type="number"
                required
                min={100}
                value={priceText}
                onChange={(e) => setPriceText(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t.coursesCategoryLabel}
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as CourseCategory)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
            >
              {COURSE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t.coursesOverviewLabel}
            </label>
            <textarea
              rows={2}
              required
              minLength={5}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What students will master in this course..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {t.coursesLesson1Header}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={firstLessonTitle}
                onChange={(e) => setFirstLessonTitle(e.target.value)}
                placeholder="Lesson 1 Title"
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={firstLessonDuration}
                onChange={(e) => setFirstLessonDuration(e.target.value)}
                placeholder="Duration (e.g. 20 mins)"
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </div>

            {renderVideoAttachmentControls({
              target: 'first',
              videoUrl: firstLessonVideoUrl,
              onChangeVideoUrl: (val) => {
                setFirstLessonVideoUrl(val);
                if (!val.trim()) setFirstLessonPoster('');
              },
              posterDataUrl: firstLessonPoster,
              onClearVideo: () => {
                setFirstLessonVideoUrl('');
                setFirstLessonPoster('');
              },
              uploading: firstLessonUploading,
              uploadPct: firstLessonUploadPct,
              fileInputRef: firstLessonFileInputRef,
              onCancelUpload: () => firstLessonAbortRef.current?.abort(),
              courseTitleContext: title.trim() || undefined,
            })}

            <textarea
              rows={3}
              required
              minLength={10}
              maxLength={6000}
              value={firstLessonContent}
              onChange={(e) => setFirstLessonContent(e.target.value)}
              placeholder="Detailed lesson notes and guide (visible only to paid students)..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="submit"
            disabled={creatingCourse || firstLessonUploading || driveUploadingTarget !== null}
            className="min-h-[44px] w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-sm px-4 py-2.5 flex items-center justify-center gap-2 cursor-pointer"
          >
            {creatingCourse ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <GraduationCap className="w-4 h-4" />
            )}
            <span>{t.coursesPublishBtn}</span>
          </button>
        </form>
      )}

      {pendingDriveUpload && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t.coursesDriveConfirmTitle}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <HardDrive className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                {t.coursesDriveConfirmTitle}
              </h4>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 space-y-0.5">
              <div className="font-semibold truncate">{pendingDriveUpload.file.name}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {pendingDriveUpload.file.size >= 1024 * 1024 * 1024
                  ? `${(pendingDriveUpload.file.size / (1024 * 1024 * 1024)).toFixed(2)} GB`
                  : `${Math.max(1, Math.round(pendingDriveUpload.file.size / (1024 * 1024)))} MB`}
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.coursesDriveConfirmDesc}
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setPendingDriveUpload(null);
                  if (driveFirstInputRef.current) driveFirstInputRef.current.value = '';
                  if (driveNewInputRef.current) driveNewInputRef.current.value = '';
                }}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDriveUpload()}
                className="min-h-[40px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
              >
                {t.coursesDriveConfirmBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
