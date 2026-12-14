import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  ExternalLink,
  FileText,
  FolderOpen,
  GraduationCap,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import {
  AcademyAccessLevel,
  AcademyCategory,
  AcademyCourseItem,
  AcademyLessonAttachment,
  AcademyLessonItem,
  AcademyQuizQuestion,
  UserProfile,
} from '../../types/social';
import {
  adminGrantCourseEnrollment,
  adminSetUserRoleAndVip,
  deleteAcademyCourse,
  saveAcademyCourse,
  saveAcademyLesson,
} from '../../lib/firestoreAcademy';
import { uploadAcademyAttachmentToCloudinary } from '../../lib/cloudinary';
import {
  clearDriveAccessToken,
  connectGoogleDriveWithPopup,
  extractGoogleDriveVideoId,
  getDriveAccessToken,
  getDriveConnectedEmail,
  GoogleDriveVideoFile,
  isDriveSessionValid,
  listGoogleDriveVideos,
  shareGoogleDriveFileWithAnyone,
  uploadVideoToGoogleDriveResumable,
} from '../../lib/googleDrive';
import {
  formatMediaDuration,
  uploadCourseLessonVideo,
} from '../../lib/mediaPosts';
import { extractYouTubeVideoIdFromUrl } from '../../lib/youtube';
import { GoogleDriveVideoPlayer } from '../GoogleDriveVideoPlayer';
import { YouTubeEmbed } from '../YouTubeEmbed';
import { Language } from '../../lib/i18n';

interface AcademyAdminModalProps {
  mode: 'course' | 'lesson' | 'access';
  course?: AcademyCourseItem | null;
  lesson?: AcademyLessonItem | null;
  allCourses: AcademyCourseItem[];
  roster: UserProfile[];
  currentUserId: string;
  currentUserName: string;
  lang: Language;
  onClose: () => void;
  onSaved: (message: string, createdCourseId?: string) => void;
}

const CATEGORIES: Array<{ value: AcademyCategory; label: string }> = [
  { value: 'forex', label: 'Forex Trading' },
  { value: 'price_action', label: 'Price Action & SMC' },
  { value: 'risk_management', label: 'Risk Management' },
  { value: 'psychology', label: 'Trading Psychology' },
  { value: 'fundamentals', label: 'Macro & Fundamentals' },
  { value: 'other', label: 'General Strategy' },
];

export const AcademyAdminModal: React.FC<AcademyAdminModalProps> = ({
  mode,
  course,
  lesson,
  allCourses,
  roster,
  currentUserId,
  currentUserName,
  lang,
  onClose,
  onSaved,
}) => {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Course state
  const [title, setTitle] = useState(course?.title || '');
  const [description, setDescription] = useState(course?.description || '');
  const [category, setCategory] = useState<AcademyCategory>(
    course?.category || 'forex',
  );
  const [accessLevel, setAccessLevel] = useState<AcademyAccessLevel>(
    course?.accessLevel || 'vip',
  );
  const [priceNgn, setPriceNgn] = useState(
    String(course?.priceNgn && course.priceNgn >= 100 ? course.priceNgn : 5000),
  );
  const [coverImageUrl, setCoverImageUrl] = useState(
    course?.coverImageUrl || '',
  );
  const [courseStatus, setCourseStatus] = useState<'active' | 'draft'>(
    course?.status || 'active',
  );
  const [uploadingCover, setUploadingCover] = useState(false);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  // Lesson state
  const defaultNextModule =
    course && course.lessonOutline.length > 0
      ? Math.max(...course.lessonOutline.map((l) => l.moduleIndex))
      : 1;
  const defaultNextOrder =
    course && course.lessonOutline.length > 0
      ? course.lessonOutline.length + 1
      : 1;

  const [moduleIndex, setModuleIndex] = useState(
    String(lesson?.moduleIndex || defaultNextModule),
  );
  const [moduleTitle, setModuleTitle] = useState(
    lesson?.moduleTitle ||
      (course?.lessonOutline.find((l) => l.moduleIndex === defaultNextModule)
        ?.moduleTitle ||
        `Week ${defaultNextModule}: Core Concepts`),
  );
  const [orderIndex, setOrderIndex] = useState(
    String(lesson?.orderIndex || defaultNextOrder),
  );
  const [lessonTitle, setLessonTitle] = useState(lesson?.title || '');
  const [durationLabel, setDurationLabel] = useState(
    lesson?.durationLabel || '15 mins',
  );
  const [videoUrl, setVideoUrl] = useState(lesson?.videoUrl || '');
  const [notes, setNotes] = useState(lesson?.notes || '');
  const [isFreePreview, setIsFreePreview] = useState(
    Boolean(lesson?.isFreePreview),
  );
  const [attachments, setAttachments] = useState<AcademyLessonAttachment[]>(
    lesson?.attachments || [],
  );
  const [uploadingAttPct, setUploadingAttPct] = useState<number | null>(null);
  const attInputRef = useRef<HTMLInputElement | null>(null);

  const [passingScorePct, setPassingScorePct] = useState(
    String(lesson?.passingScorePct ?? 70),
  );
  const [quizQuestions, setQuizQuestions] = useState<AcademyQuizQuestion[]>(
    lesson?.quizQuestions || [],
  );
  const [assignmentPrompt, setAssignmentPrompt] = useState(
    lesson?.assignmentPrompt || '',
  );

  // Google Drive video integration (access token stays in memory only)
  const [driveDrawerOpen, setDriveDrawerOpen] = useState(false);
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
  const [drivePrivateNoticeUrl, setDrivePrivateNoticeUrl] = useState<string | null>(
    null,
  );
  const [sharingDriveFile, setSharingDriveFile] = useState(false);
  const [pendingDriveUpload, setPendingDriveUpload] = useState<File | null>(null);
  const [retryDriveFile, setRetryDriveFile] = useState<File | null>(null);
  const [driveUploading, setDriveUploading] = useState(false);
  const [driveUploadPct, setDriveUploadPct] = useState(0);
  const [driveUploadBytes, setDriveUploadBytes] = useState<{
    loaded: number;
    total: number;
    speedBps?: number;
  } | null>(null);
  const driveUploadAbortRef = useRef<AbortController | null>(null);
  const driveVideoInputRef = useRef<HTMLInputElement | null>(null);

  // Direct device video upload (Cloudinary up to 100 MB)
  const [deviceVideoUploading, setDeviceVideoUploading] = useState(false);
  const [deviceVideoPct, setDeviceVideoPct] = useState(0);
  const [deviceUploadBytes, setDeviceUploadBytes] = useState<{
    loaded: number;
    total: number;
    speedBps?: number;
  } | null>(null);
  const [videoError, setVideoError] = useState('');
  const deviceUploadAbortRef = useRef<AbortController | null>(null);
  const deviceVideoInputRef = useRef<HTMLInputElement | null>(null);

  // Access Control state
  const [memberSearch, setMemberSearch] = useState('');
  const [grantCourseId, setGrantCourseId] = useState(
    course?.courseId || allCourses[0]?.courseId || '',
  );
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const isHa = lang === 'ha';
  const detectedYtId = videoUrl
    ? extractYouTubeVideoIdFromUrl(videoUrl)
    : null;
  const detectedDriveId = videoUrl
    ? extractGoogleDriveVideoId(videoUrl)
    : null;
  const isDirectVideoPreview =
    Boolean(videoUrl) &&
    !detectedYtId &&
    !detectedDriveId &&
    (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(videoUrl) ||
      videoUrl.includes('/video/upload/'));

  useEffect(() => {
    return () => {
      driveUploadAbortRef.current?.abort();
      deviceUploadAbortRef.current?.abort();
    };
  }, []);

  const loadDriveVideosList = async (searchText = driveSearch) => {
    setDriveLoadingList(true);
    setVideoError('');
    try {
      const files = await listGoogleDriveVideos({ search: searchText });
      setDriveVideos(files);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'DRIVE_TOKEN_EXPIRED' || code === 'DRIVE_NOT_CONNECTED') {
        setDriveConnected(false);
        setDriveEmail(null);
      } else if (/has not been used in project|accessNotConfigured/i.test(code)) {
        setVideoError(
          isHa
            ? 'Ba a kunna Google Drive API ba tukuna. Za ka iya amfani da "Ɗora Bidiyo Daga Waya" a sama yanzu.'
            : 'Google Drive API is not enabled on this project yet. Use "Upload Video" above to upload directly from your device.',
        );
      } else {
        setVideoError(code || 'Unable to load videos from Google Drive.');
      }
    } finally {
      setDriveLoadingList(false);
    }
  };

  const handleConnectDrive = async (fileToResume?: File | null) => {
    setVideoError('');
    setDriveConnecting(true);
    try {
      const res = await connectGoogleDriveWithPopup();
      setDriveConnected(true);
      setDriveEmail(res.email);
      const pendingResume = fileToResume ?? retryDriveFile;
      if (pendingResume) {
        setRetryDriveFile(null);
        setDriveConnecting(false);
        await runDriveUpload(pendingResume);
        return;
      }
      await loadDriveVideosList('');
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'DRIVE_ACCOUNT_MISMATCH') {
        setVideoError(
          isHa
            ? 'Da fatan za a zaɓi asusun Google guda ɗaya da aka yi amfani da shi wajen shiga.'
            : 'Please select the same Google account you used to sign into this app.',
        );
      } else if (code === 'DRIVE_NO_ACCESS_TOKEN') {
        setVideoError(
          isHa
            ? 'Google bai bayar da izinin shiga Google Drive ba. Za ka iya amfani da "Ɗora Bidiyo Daga Waya" a sama.'
            : 'Google did not grant Drive access permission. You can also upload directly from your device above.',
        );
      } else if (code.includes('popup-blocked')) {
        setVideoError(
          isHa
            ? 'Browser ya toshe popup na Google. Bada izinin popup ko yi amfani da "Ɗora Bidiyo Daga Waya" a sama.'
            : 'Popup was blocked by your browser. Allow popups or use "Upload Video" above.',
        );
      } else if (!code.includes('popup-closed-by-user')) {
        setVideoError(code || 'Unable to connect Google Drive right now.');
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

  const handleUploadDeviceVideo = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setVideoError('');
    setDrivePrivateNoticeUrl(null);
    const controller = new AbortController();
    deviceUploadAbortRef.current?.abort();
    deviceUploadAbortRef.current = controller;
    setDeviceVideoUploading(true);
    setDeviceVideoPct(2);
    setDeviceUploadBytes({ loaded: 0, total: file.size, speedBps: 0 });

    try {
      const result = await uploadCourseLessonVideo({
        file,
        skipPoster: true,
        signal: controller.signal,
        onProgress: setDeviceVideoPct,
        onProgressDetail: ({ pct, loadedBytes, totalBytes, speedBps }) => {
          setDeviceVideoPct(pct);
          setDeviceUploadBytes({ loaded: loadedBytes, total: totalBytes, speedBps });
        },
      });
      setVideoUrl(result.videoUrl);
      if (
        result.durationSec > 0 &&
        (!durationLabel.trim() || durationLabel === '15 mins')
      ) {
        setDurationLabel(result.durationLabel);
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'ABORTED') return;
      if (code === 'VIDEO_TOO_LARGE') {
        setVideoError(
          isHa
            ? 'Bidiyon ya wuce girman 100 MB. Don bidiyo mai tsawo sosai, yi amfani da YouTube (Unlisted) ko Google Drive.'
            : 'Video exceeds the 100 MB direct-upload limit. For larger videos, use YouTube (Unlisted) or Google Drive.',
        );
      } else if (code === 'VIDEO_TOO_LONG') {
        setVideoError(
          isHa
            ? 'Bidiyon ya yi tsawo fiye da iyaka.'
            : 'Video duration exceeds the maximum lesson limit.',
        );
      } else if (code === 'INVALID_MEDIA') {
        setVideoError(
          isHa
            ? 'Zaɓi fayil ɗin bidiyo mai inganci (MP4, WebM, MOV).'
            : 'Please select a valid video file (MP4, WebM, or MOV).',
        );
      } else if (code === 'CLOUDINARY_NETWORK_ERROR' || code === 'CLOUDINARY_TIMEOUT') {
        setVideoError(
          isHa
            ? 'Matsalar hanyar sadarwa yayin ɗora bidiyo. Sake gwadawa.'
            : 'Network timeout while uploading video. Please try again.',
        );
      } else {
        setVideoError(code || 'Unable to upload lesson video right now.');
      }
    } finally {
      setDeviceVideoUploading(false);
      setDeviceVideoPct(0);
      setDeviceUploadBytes(null);
      deviceUploadAbortRef.current = null;
    }
  };

  const runDriveUpload = async (file: File) => {
    setVideoError('');
    setRetryDriveFile(null);
    setDrivePrivateNoticeUrl(null);

    const controller = new AbortController();
    driveUploadAbortRef.current?.abort();
    driveUploadAbortRef.current = controller;
    setDriveUploading(true);
    setDriveUploadPct(1);
    setDriveUploadBytes({ loaded: 0, total: file.size, speedBps: 0 });

    try {
      const folderName = course?.title
        ? `USY FX Academy - ${course.title}`.slice(0, 80)
        : 'USY FX Academy';
      const uploaded = await uploadVideoToGoogleDriveResumable({
        file,
        shareWithLink: true,
        folderName,
        signal: controller.signal,
        onProgress: setDriveUploadPct,
        onProgressDetail: ({ pct, loadedBytes, totalBytes, speedBps }) => {
          setDriveUploadPct(pct);
          setDriveUploadBytes({ loaded: loadedBytes, total: totalBytes, speedBps });
        },
      });

      setVideoUrl(uploaded.videoUrl);
      setRetryDriveFile(null);
      if (
        uploaded.durationSec &&
        (!durationLabel.trim() || durationLabel === '15 mins')
      ) {
        setDurationLabel(formatMediaDuration(uploaded.durationSec));
      }
      if (!uploaded.sharedByLink) {
        setDrivePrivateNoticeUrl(uploaded.videoUrl);
      }
      await loadDriveVideosList(driveSearch);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'ABORTED') return;
      if (code === 'DRIVE_TOKEN_EXPIRED' || code === 'DRIVE_NOT_CONNECTED') {
        setDriveConnected(false);
        setDriveEmail(null);
        setRetryDriveFile(file);
        setVideoError(
          isHa
            ? 'Zaman Google Drive ya ƙare. Danna "Sake Haɗa & Ɗora Bidiyo" a ƙasa domin ci gaba ba tare da sake zaɓar bidiyon ba.'
            : 'Google Drive session expired. Tap "Reconnect & Upload" below to resume your upload.',
        );
      } else if (code === 'INVALID_MEDIA') {
        setVideoError(
          isHa
            ? 'Da fatan za a zaɓi fayil ɗin bidiyo mai inganci (MP4, WebM, MOV).'
            : 'Please choose a valid video file (MP4, WebM, or MOV).',
        );
      } else if (/has not been used in project|accessNotConfigured/i.test(code)) {
        setVideoError(
          isHa
            ? 'Ba a kunna Google Drive API ba tukuna. Yi amfani da "Ɗora Bidiyo Daga Waya" a sama don ɗora bidiyo kai-tsaye.'
            : 'Google Drive API is not enabled on this project yet. Use "Upload Video" above to upload directly from your device.',
        );
      } else {
        setVideoError(code || 'Unable to upload video to Google Drive.');
      }
    } finally {
      setDriveUploading(false);
      setDriveUploadPct(0);
      setDriveUploadBytes(null);
      driveUploadAbortRef.current = null;
      if (driveVideoInputRef.current) driveVideoInputRef.current.value = '';
    }
  };

  const handleConfirmDriveUpload = async () => {
    if (!pendingDriveUpload) return;
    const file = pendingDriveUpload;
    setPendingDriveUpload(null);

    if (!isDriveSessionValid()) {
      await handleConnectDrive(file);
      return;
    }

    await runDriveUpload(file);
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file for the course cover.');
      return;
    }
    setError('');
    setUploadingCover(true);
    try {
      const uploaded = await uploadAcademyAttachmentToCloudinary({ file });
      setCoverImageUrl(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cover upload failed.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleLessonAttachmentUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (attachments.length >= 10) {
      setError('Maximum 10 attachments per lesson.');
      return;
    }
    setError('');
    setUploadingAttPct(5);
    try {
      const uploaded = await uploadAcademyAttachmentToCloudinary({
        file,
        onProgress: setUploadingAttPct,
      });
      setAttachments((prev) => [
        ...prev,
        {
          id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name: uploaded.name,
          url: uploaded.url,
          kind: uploaded.kind,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Attachment upload failed.');
    } finally {
      setUploadingAttPct(null);
    }
  };

  const addQuizQuestion = () => {
    if (quizQuestions.length >= 25) return;
    setQuizQuestions((prev) => [
      ...prev,
      {
        id: `q_${Date.now()}_${prev.length + 1}`,
        question: '',
        options: ['', '', '', ''],
        correctIndex: 0,
        explanation: '',
      },
    ]);
  };

  const updateQuizQuestion = (
    idx: number,
    patch: Partial<AcademyQuizQuestion>,
  ) => {
    setQuizQuestions((prev) =>
      prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)),
    );
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) {
      setError('Course title must be at least 3 characters.');
      return;
    }
    if (description.trim().length < 5) {
      setError('Course description must be at least 5 characters.');
      return;
    }
    const parsedPrice = Math.round(Number(priceNgn) || 0);
    if (accessLevel === 'paid' && parsedPrice < 100) {
      setError('Paid course minimum price is ₦100.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const id = await saveAcademyCourse({
        courseId: course?.courseId,
        instructorId: currentUserId,
        instructorName: currentUserName,
        title,
        description,
        category,
        accessLevel,
        priceNgn: accessLevel === 'paid' ? parsedPrice : 0,
        coverImageUrl,
        status: courseStatus,
      });
      onSaved(
        course
          ? lang === 'ha'
            ? 'An sabunta kwas!'
            : 'Course updated!'
          : lang === 'ha'
            ? 'An ƙirƙiri sabon kwas!'
            : 'Academy course created!',
        id,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save course.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCourse = async () => {
    if (!course) return;
    setSaving(true);
    setError('');
    try {
      await deleteAcademyCourse(course.courseId);
      onSaved(lang === 'ha' ? 'An goge kwas.' : 'Course deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete course.');
      setSaving(false);
    }
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!course) return;
    if (lessonTitle.trim().length < 2) {
      setError('Lesson title must be at least 2 characters.');
      return;
    }
    if (moduleTitle.trim().length < 2) {
      setError('Module / Week title is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await saveAcademyLesson({
        courseId: course.courseId,
        lessonId: lesson?.lessonId,
        instructorId: currentUserId,
        moduleIndex: Number(moduleIndex) || 1,
        moduleTitle,
        orderIndex: Number(orderIndex) || 1,
        title: lessonTitle,
        notes,
        videoUrl,
        durationLabel,
        isFreePreview,
        attachments,
        quizQuestions,
        passingScorePct: Number.isFinite(Number(passingScorePct))
          ? Math.min(100, Math.max(0, Math.round(Number(passingScorePct))))
          : 70,
        assignmentPrompt,
      });
      onSaved(
        lesson
          ? lang === 'ha'
            ? 'An sabunta darasi!'
            : 'Lesson updated!'
          : lang === 'ha'
            ? 'An ƙara sabon darasi!'
            : 'Lesson added to curriculum!',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save lesson.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleUserVipOrRole = async (
    target: UserProfile,
    nextRole: 'admin' | 'student',
    nextVip: boolean,
  ) => {
    setBusyUid(target.id);
    setError('');
    try {
      await adminSetUserRoleAndVip({
        targetUid: target.id,
        role: nextRole,
        isVip: nextVip,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not update member access.',
      );
    } finally {
      setBusyUid(null);
    }
  };

  const handleDirectGrantCourse = async (target: UserProfile) => {
    const chosenCourse = allCourses.find((c) => c.courseId === grantCourseId);
    if (!chosenCourse) return;
    setBusyUid(target.id);
    setError('');
    try {
      await adminGrantCourseEnrollment({
        course: chosenCourse,
        studentId: target.id,
        studentName: target.name,
        adminUid: currentUserId,
      });
      onSaved(`Unlocked "${chosenCourse.title}" for ${target.name}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not grant enrollment.',
      );
    } finally {
      setBusyUid(null);
    }
  };

  const filteredRoster = roster.filter((u) => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) || u.handle.toLowerCase().includes(q)
    );
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-5">
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              {mode === 'access' ? (
                <Crown className="w-5 h-5" />
              ) : (
                <GraduationCap className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="font-display font-bold text-slate-900 dark:text-white text-base">
                {mode === 'course'
                  ? course
                    ? lang === 'ha'
                      ? 'Gyara Kwas na Academy'
                      : 'Edit Academy Course'
                    : lang === 'ha'
                      ? 'Ƙirƙiri Sabon Kwas'
                      : 'Create Academy Course'
                  : mode === 'lesson'
                    ? lesson
                      ? lang === 'ha'
                        ? 'Gyara Darasi & Jarabawa'
                        : 'Edit Lesson, Quiz & Assignment'
                      : lang === 'ha'
                        ? 'Ƙara Sabon Darasi'
                        : 'Add Lesson to Module'
                    : lang === 'ha'
                      ? 'Gudanar da VIP & Izinin Dalibai'
                      : 'Student VIP, Enrollment & Instructor Roles'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mode === 'access'
                  ? 'Grant VIP Academy status, assign admin instructors, or enroll students directly.'
                  : course?.title || 'Usy FX Academy Classroom'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs sm:text-sm">
              {error}
            </div>
          )}

          {mode === 'course' && (
            <form id="academy-course-form" onSubmit={handleSaveCourse} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Course Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Usy FX Institutional Price Action Bootcamp"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Course Overview &amp; Learning Outcomes
                </label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Explain what students will master across the modules..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AcademyCategory)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Publish Status
                  </label>
                  <select
                    value={courseStatus}
                    onChange={(e) =>
                      setCourseStatus(
                        e.target.value === 'draft' ? 'draft' : 'active',
                      )
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
                  >
                    <option value="active">Active (Visible to Students)</option>
                    <option value="draft">Draft (Admin Only)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Access Control Tier
                  </label>
                  <select
                    value={accessLevel}
                    onChange={(e) =>
                      setAccessLevel(e.target.value as AcademyAccessLevel)
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
                  >
                    <option value="free">Free (Open to All Students)</option>
                    <option value="vip">VIP Only (VIP / Admin Enrolled)</option>
                    <option value="paid">Paid or VIP (NGN Unlock + VIP)</option>
                  </select>
                </div>

                {accessLevel === 'paid' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Enrollment Price (₦ NGN)
                    </label>
                    <input
                      type="number"
                      min={100}
                      value={priceNgn}
                      onChange={(e) => setPriceNgn(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm tabular-nums"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Cover Image (Optional Cloudinary Upload)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleCoverUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingCover}
                    onClick={() => coverInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    {uploadingCover ? 'Uploading...' : 'Upload Cover Image'}
                  </button>
                  {coverImageUrl && (
                    <button
                      type="button"
                      onClick={() => setCoverImageUrl('')}
                      className="text-xs text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
                {coverImageUrl && (
                  <img
                    src={coverImageUrl}
                    alt="Course cover"
                    className="mt-2.5 h-32 w-full object-cover rounded-xl border border-slate-200 dark:border-slate-800"
                  />
                )}
              </div>

              {course && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center">
                  <span className="text-xs text-slate-500">
                    Danger Zone: permanently remove this course &amp; lessons
                  </span>
                  <button
                    type="button"
                    onClick={handleDeleteCourse}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Course
                  </button>
                </div>
              )}
            </form>
          )}

          {mode === 'lesson' && course && (
            <form id="academy-lesson-form" onSubmit={handleSaveLesson} className="space-y-5">
              {/* Module / Week Organization */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Module / Week &amp; Ordering
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Week / Module #
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      required
                      value={moduleIndex}
                      onChange={(e) => setModuleIndex(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Module / Week Title
                    </label>
                    <input
                      type="text"
                      required
                      value={moduleTitle}
                      onChange={(e) => setModuleTitle(e.target.value)}
                      placeholder="e.g. Week 1: Market Structure & Sessions"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Lesson Title
                    </label>
                    <input
                      type="text"
                      required
                      value={lessonTitle}
                      onChange={(e) => setLessonTitle(e.target.value)}
                      placeholder="e.g. Liquidity Sweeps & Break of Structure"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Order
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        required
                        value={orderIndex}
                        onChange={(e) => setOrderIndex(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Duration
                      </label>
                      <input
                        type="text"
                        required
                        value={durationLabel}
                        onChange={(e) => setDurationLabel(e.target.value)}
                        placeholder="15 mins"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                    </div>
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={isFreePreview}
                    onChange={(e) => setIsFreePreview(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  Allow Free Preview (Non-VIP students can preview this lesson before enrolling)
                </label>
              </div>

              {/* Video Upload (Device / YouTube / Google Drive) */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <Video className="w-3.5 h-3.5 text-emerald-600" />
                    <span>
                      {isHa
                        ? 'Bidiyon Darasi (Waya, YouTube ko Google Drive)'
                        : 'Lesson Video (Upload, YouTube, or Google Drive)'}
                    </span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={deviceVideoInputRef}
                      type="file"
                      accept="video/*,.mp4,.mov,.webm,.m4v,.mkv,.3gp"
                      onChange={handleUploadDeviceVideo}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={deviceVideoUploading || driveUploading}
                      onClick={() => deviceVideoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {deviceVideoUploading
                          ? `${isHa ? 'Ana ɗorawa' : 'Uploading'} ${deviceVideoPct}%`
                          : isHa
                            ? 'Ɗora Bidiyo Daga Waya'
                            : 'Upload Video'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const next = !driveDrawerOpen;
                        setDriveDrawerOpen(next);
                        if (next) {
                          const fresh = isDriveSessionValid();
                          setDriveConnected(fresh);
                          if (fresh && driveVideos.length === 0) {
                            void loadDriveVideosList('');
                          }
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition ${
                        driveDrawerOpen
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      <HardDrive className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      <span>
                        {isHa
                          ? 'Google Drive'
                          : 'Google Drive'}
                      </span>
                    </button>
                    {videoUrl.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          setVideoUrl('');
                          setDrivePrivateNoticeUrl(null);
                          setVideoError('');
                        }}
                        className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                      >
                        {isHa ? 'Share' : 'Clear'}
                      </button>
                    )}
                  </div>
                </div>

                {deviceVideoUploading && (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/30 p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <span>
                        {isHa
                          ? 'Ana ɗora bidiyon darasi...'
                          : 'Uploading lesson video...'}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums">
                          {deviceUploadBytes && deviceUploadBytes.total > 0
                            ? `${Math.floor(deviceUploadBytes.loaded / (1024 * 1024))}/${Math.max(1, Math.round(deviceUploadBytes.total / (1024 * 1024)))} MB${
                                deviceUploadBytes.speedBps && deviceUploadBytes.speedBps > 0
                                  ? deviceUploadBytes.speedBps >= 1024 * 1024
                                    ? ` • ${(deviceUploadBytes.speedBps / (1024 * 1024)).toFixed(1)} MB/s`
                                    : ` • ${Math.round(deviceUploadBytes.speedBps / 1024)} KB/s`
                                  : ''
                              } • ${deviceVideoPct}%`
                            : `${deviceVideoPct}%`}
                        </span>
                        <button
                          type="button"
                          onClick={() => deviceUploadAbortRef.current?.abort()}
                          className="text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>{isHa ? 'Soke' : 'Cancel'}</span>
                        </button>
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-200"
                        style={{ width: `${Math.max(4, deviceVideoPct)}%` }}
                      />
                    </div>
                  </div>
                )}

                {videoError && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span>{videoError}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setVideoError('');
                          setRetryDriveFile(null);
                        }}
                        className="shrink-0 p-0.5 hover:text-rose-900 dark:hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {retryDriveFile && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={driveConnecting || driveUploading}
                          onClick={() => void handleConnectDrive(retryDriveFile)}
                          className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1.5"
                        >
                          {driveConnecting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {isHa
                              ? `Sake Haɗa & Ɗora (${retryDriveFile.name})`
                              : `Reconnect & Upload (${retryDriveFile.name})`}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <input
                  type="text"
                  value={videoUrl}
                  onChange={(e) => {
                    setVideoUrl(e.target.value);
                    setDrivePrivateNoticeUrl(null);
                    setVideoError('');
                  }}
                  placeholder="https://www.youtube.com/watch?v=... or https://drive.google.com/file/d/.../view"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />

                {driveDrawerOpen && (
                  <div className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/40 dark:bg-slate-950/60 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1 font-bold text-sky-800 dark:text-sky-300">
                        <HardDrive className="w-3.5 h-3.5" />
                        <span>
                          {isHa
                            ? 'Google Drive Bidiyon Classroom'
                            : 'Google Drive Classroom Video'}
                        </span>
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        Folder: USY FX Academy{course?.title ? ` - ${course.title}` : ''}
                      </span>
                    </div>

                    {!driveConnected ? (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {isHa
                            ? 'Haɗa asusun Google Drive ɗinka don ɗora sabon bidiyo ko zaɓar bidiyo daga Drive.'
                            : 'Connect your Google Drive account to upload a video file directly or pick an existing video.'}
                        </p>
                        <button
                          type="button"
                          disabled={driveConnecting}
                          onClick={() => void handleConnectDrive()}
                          className="min-h-[40px] px-4 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer shrink-0"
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
                          <span>
                            {isHa ? 'Haɗa Google Drive' : 'Connect Google Drive'}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-sky-800 dark:text-sky-300 truncate">
                            {isHa ? 'An haɗa:' : 'Connected:'}{' '}
                            {driveEmail || 'Google Drive'}
                          </span>
                          <button
                            type="button"
                            onClick={handleDisconnectDrive}
                            className="text-rose-600 dark:text-rose-400 hover:underline font-semibold cursor-pointer"
                          >
                            {isHa ? 'Cire haɗi' : 'Disconnect'}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            ref={driveVideoInputRef}
                            type="file"
                            accept="video/*,.mp4,.mov,.webm,.m4v,.mkv,.3gp"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (file) {
                                setPendingDriveUpload(file);
                              }
                            }}
                          />
                          <button
                            type="button"
                            disabled={driveUploading}
                            onClick={() => driveVideoInputRef.current?.click()}
                            className="min-h-[38px] px-3 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {isHa
                                ? 'Ɗora Sabon Bidiyo'
                                : 'Upload New Video'}
                            </span>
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
                                placeholder={
                                  isHa
                                    ? 'Nemo bidiyo a Drive...'
                                    : 'Search Drive videos...'
                                }
                                className="w-full min-h-[36px] pl-8 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={driveLoadingList}
                              onClick={() => void loadDriveVideosList(driveSearch)}
                              aria-label="Refresh Drive videos"
                              className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${
                                  driveLoadingList ? 'animate-spin' : ''
                                }`}
                              />
                            </button>
                          </div>
                        </div>

                        {driveUploading && (
                          <div className="space-y-1 pt-1">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                              <span>
                                {isHa
                                  ? 'Ana ɗora bidiyo zuwa Google Drive...'
                                  : 'Uploading video to Google Drive...'}
                              </span>
                              <div className="flex items-center gap-2">
                                <span className="tabular-nums">
                                  {driveUploadBytes && driveUploadBytes.total > 0
                                    ? `${Math.floor(driveUploadBytes.loaded / (1024 * 1024))}/${Math.max(1, Math.round(driveUploadBytes.total / (1024 * 1024)))} MB${
                                        driveUploadBytes.speedBps && driveUploadBytes.speedBps > 0
                                          ? driveUploadBytes.speedBps >= 1024 * 1024
                                            ? ` • ${(driveUploadBytes.speedBps / (1024 * 1024)).toFixed(1)} MB/s`
                                            : ` • ${Math.round(driveUploadBytes.speedBps / 1024)} KB/s`
                                          : ''
                                      } • ${driveUploadPct}%`
                                    : `${driveUploadPct}%`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => driveUploadAbortRef.current?.abort()}
                                  className="text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                  <span>{isHa ? 'Soke' : 'Cancel'}</span>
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

                        <div className="max-h-48 overflow-y-auto space-y-1.5 pt-1">
                          {driveLoadingList ? (
                            <div className="py-4 flex items-center justify-center gap-2 text-xs text-slate-500">
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Loading Drive videos...</span>
                            </div>
                          ) : driveVideos.length === 0 ? (
                            <div className="py-4 text-center text-xs text-slate-500 flex flex-col items-center gap-1">
                              <FolderOpen className="w-5 h-5 text-slate-400" />
                              <span>
                                {isHa
                                  ? 'Babu bidiyo a wannan binciken. Danna Ɗora Sabon Bidiyo.'
                                  : 'No videos found. Click Upload New Video above.'}
                              </span>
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
                                    setVideoUrl(file.webViewLink);
                                    if (
                                      durStr &&
                                      (!durationLabel.trim() || durationLabel === '15 mins')
                                    ) {
                                      setDurationLabel(durStr);
                                    }
                                    setDrivePrivateNoticeUrl(
                                      file.shared ? null : file.webViewLink,
                                    );
                                  }}
                                  className="w-full text-left rounded-lg border border-slate-200 dark:border-slate-700/80 hover:border-sky-400 dark:hover:border-sky-600 bg-white dark:bg-slate-900 px-2.5 py-2 flex items-center justify-between gap-2 cursor-pointer transition"
                                >
                                  <div className="min-w-0">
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
                                        {file.shared ? 'Shared' : 'Private in Drive'}
                                      </span>
                                    </div>
                                  </div>
                                  <span className="text-[11px] font-bold text-sky-600 dark:text-sky-400 shrink-0">
                                    {isHa ? 'Zaɓa' : 'Select'}
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>

                        {drivePrivateNoticeUrl && (
                          <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                            <span className="flex-1 min-w-[180px]">
                              {isHa
                                ? 'Wannan bidiyon yana a sirri a Google Drive. Kunna "Anyone with the link" domin ɗalibai su kalla.'
                                : 'This Drive video appears private. Share it with "Anyone with the link" so students can stream it.'}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={sharingDriveFile}
                                onClick={async () => {
                                  const targetId = extractGoogleDriveVideoId(drivePrivateNoticeUrl);
                                  if (!targetId) return;
                                  setSharingDriveFile(true);
                                  setVideoError('');
                                  try {
                                    const ok = await shareGoogleDriveFileWithAnyone(targetId);
                                    if (ok) {
                                      setDriveVideos((prev) =>
                                        prev.map((item) =>
                                          item.id === targetId ? { ...item, shared: true } : item,
                                        ),
                                      );
                                      setDrivePrivateNoticeUrl(null);
                                    } else {
                                      setVideoError(
                                        isHa
                                          ? 'An kasa buɗe izinin Google Drive. Bude shi a Drive.'
                                          : 'Could not update Drive permission. Please open in Drive.',
                                      );
                                    }
                                  } catch {
                                    setDriveConnected(false);
                                    setVideoError(
                                      isHa
                                        ? 'Sake haɗa Google Drive domin canza izini.'
                                        : 'Reconnect Google Drive to update sharing permissions.',
                                    );
                                  } finally {
                                    setSharingDriveFile(false);
                                  }
                                }}
                                className="px-2 py-1 rounded bg-amber-600 text-white font-bold cursor-pointer disabled:opacity-60"
                              >
                                {sharingDriveFile
                                  ? isHa
                                    ? 'Ana kunnawa...'
                                    : 'Sharing...'
                                  : isHa
                                    ? 'Buɗe wa Ɗalibai'
                                    : 'Share Now'}
                              </button>
                              <a
                                href={drivePrivateNoticeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-bold underline inline-flex items-center gap-0.5"
                              >
                                <span>Drive</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {detectedYtId && (
                  <div className="mt-2">
                    <YouTubeEmbed videoId={detectedYtId} compact />
                  </div>
                )}

                {!detectedYtId && detectedDriveId && (
                  <div className="mt-2">
                    <GoogleDriveVideoPlayer
                      driveId={detectedDriveId}
                      title={lessonTitle || 'Google Drive Video Preview'}
                      rawUrl={videoUrl}
                      lang={lang}
                    />
                  </div>
                )}

                {isDirectVideoPreview && (
                  <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-black">
                    <video
                      controls
                      playsInline
                      src={videoUrl.trim()}
                      className="w-full aspect-video bg-black"
                    />
                  </div>
                )}
              </div>

              {/* Lesson Text Notes */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Lesson Study Notes
                </label>
                <textarea
                  rows={5}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Write detailed Forex strategy rules, trade checklists, and key takeaways..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              {/* Cloudinary Attachments (Charts / PDFs) */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Forex Charts &amp; PDF Guides (Cloudinary)
                  </span>
                  <input
                    ref={attInputRef}
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={handleLessonAttachmentUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingAttPct !== null}
                    onClick={() => attInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingAttPct !== null
                      ? `Uploading ${uploadingAttPct}%`
                      : 'Attach Image / PDF'}
                  </button>
                </div>

                {attachments.length > 0 && (
                  <div className="space-y-1.5">
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {att.kind === 'pdf' ? (
                            <FileText className="w-4 h-4 text-amber-500 shrink-0" />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-emerald-500 shrink-0" />
                          )}
                          <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                            {att.name}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setAttachments((prev) =>
                              prev.filter((a) => a.id !== att.id),
                            )
                          }
                          className="text-rose-500 hover:text-rose-600 p-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Interactive Quiz Builder */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Interactive Multiple-Choice Quiz ({quizQuestions.length})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {isHa
                        ? 'Dole ne ɗalibai su amsa kuma su ci wannan jarabawa; app yana duba maki kai-tsaye ya tura wa malami.'
                        : 'Mandatory before lesson completion; auto-graded with score & question breakdown sent to instructor.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-[11px] text-slate-500">Pass %</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={passingScorePct}
                      onChange={(e) => setPassingScorePct(e.target.value)}
                      className="w-16 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={addQuizQuestion}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Question
                    </button>
                  </div>
                </div>

                {quizQuestions.map((q, qIdx) => (
                  <div
                    key={q.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        Question {qIdx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setQuizQuestions((prev) =>
                            prev.filter((_, i) => i !== qIdx),
                          )
                        }
                        className="text-xs text-rose-500 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                    <input
                      type="text"
                      value={q.question}
                      onChange={(e) =>
                        updateQuizQuestion(qIdx, { question: e.target.value })
                      }
                      placeholder="Enter quiz question..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, oIdx) => (
                        <div key={oIdx} className="flex items-center gap-1.5">
                          <input
                            type="radio"
                            name={`correct_${q.id}`}
                            checked={q.correctIndex === oIdx}
                            onChange={() =>
                              updateQuizQuestion(qIdx, { correctIndex: oIdx })
                            }
                            title="Mark as correct answer"
                            className="text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          />
                          <input
                            type="text"
                            value={opt}
                            onChange={(e) => {
                              const nextOpts = [...q.options];
                              nextOpts[oIdx] = e.target.value;
                              updateQuizQuestion(qIdx, { options: nextOpts });
                            }}
                            placeholder={`Option ${oIdx + 1}`}
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={q.explanation || ''}
                      onChange={(e) =>
                        updateQuizQuestion(qIdx, { explanation: e.target.value })
                      }
                      placeholder="Optional explanation shown after grading..."
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    />
                  </div>
                ))}
              </div>

              {/* Written Assignment Prompt */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Written Assignment Prompt (Optional)
                </label>
                <textarea
                  rows={2}
                  value={assignmentPrompt}
                  onChange={(e) => setAssignmentPrompt(e.target.value)}
                  placeholder="e.g. Mark up EUR/USD H4 supply & demand zones and upload your chart screenshot."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </form>
          )}

          {mode === 'access' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="search"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search students by name or @handle..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                {allCourses.length > 0 && (
                  <select
                    value={grantCourseId}
                    onChange={(e) => setGrantCourseId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    {allCourses.map((c) => (
                      <option key={c.courseId} value={c.courseId}>
                        Grant: {c.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {filteredRoster.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-500">
                    No matching members found.
                  </p>
                ) : (
                  filteredRoster.map((u) => {
                    const isUserAdmin = u.role === 'admin';
                    const isVip = Boolean(u.isVip);
                    const isBusy = busyUid === u.id;
                    return (
                      <div
                        key={u.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                              {u.name}
                            </p>
                            {isUserAdmin && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                <Shield className="w-3 h-3" />
                                Admin
                              </span>
                            )}
                            {isVip && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                                <Crown className="w-3 h-3" />
                                VIP
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 truncate">
                            {u.handle}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleToggleUserVipOrRole(
                                u,
                                isUserAdmin ? 'admin' : 'student',
                                !isVip,
                              )
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                              isVip
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {isVip ? 'Revoke VIP' : 'Grant VIP'}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy || u.id === currentUserId}
                            onClick={() =>
                              handleToggleUserVipOrRole(
                                u,
                                isUserAdmin ? 'student' : 'admin',
                                isVip,
                              )
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                              isUserAdmin
                                ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {isUserAdmin ? 'Remove Admin' : 'Make Admin'}
                          </button>

                          {grantCourseId && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDirectGrantCourse(u)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Enroll
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5 bg-slate-50/70 dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {mode === 'access' ? 'Done' : 'Cancel'}
          </button>
          {mode !== 'access' && (
            <button
              type="submit"
              form={
                mode === 'course'
                  ? 'academy-course-form'
                  : 'academy-lesson-form'
              }
              disabled={saving || driveUploading || deviceVideoUploading}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          )}
        </div>
      </div>

      {pendingDriveUpload && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Google Drive Upload"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <HardDrive className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                {isHa
                  ? 'Tabbatar da Ɗora Bidiyo zuwa Google Drive'
                  : 'Confirm Google Drive Video Upload'}
              </h4>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 space-y-0.5">
              <div className="font-semibold truncate">{pendingDriveUpload.name}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {pendingDriveUpload.size >= 1024 * 1024 * 1024
                  ? `${(pendingDriveUpload.size / (1024 * 1024 * 1024)).toFixed(2)} GB`
                  : `${Math.max(1, Math.round(pendingDriveUpload.size / (1024 * 1024)))} MB`}
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isHa
                ? 'Za a ɗora wannan bidiyon zuwa Google Drive ɗinka kuma a buɗe shi ta hanyar hanyar haɗi (link) domin ɗaliban Classroom su iya kallon darasin.'
                : 'This video will be uploaded to your Google Drive and set to link-viewable so enrolled Classroom students can watch the lesson.'}
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setPendingDriveUpload(null);
                  if (driveVideoInputRef.current) driveVideoInputRef.current.value = '';
                }}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {isHa ? 'Soke' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDriveUpload()}
                className="min-h-[40px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
              >
                {isHa ? 'Ɗora Bidiyo' : 'Upload to Drive'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
