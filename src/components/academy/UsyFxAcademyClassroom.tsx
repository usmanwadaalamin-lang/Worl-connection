import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardCheck,
  Crown,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  GraduationCap,
  HelpCircle,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  PlayCircle,
  Plus,
  Reply,
  Search,
  Send,
  Shield,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  adminCreateStarterForexCurriculum,
  adminGradeSubmission,
  deleteAcademyLesson,
  deleteLessonComment,
  enrollInAcademyCourse,
  fetchAcademyLessonsForCourse,
  isAcademyAdminUser,
  postLessonComment,
  submitLessonAssignment,
  submitLessonQuizResult,
  subscribeAcademyCourses,
  subscribeAdminStudentRoster,
  subscribeLessonComments,
  subscribeLessonSubmissions,
  subscribeUserAcademyEnrollments,
  subscribeUserAcademyProgress,
  toggleLessonCompletion,
} from '../../lib/firestoreAcademy';
import { uploadAcademyAttachmentToCloudinary } from '../../lib/cloudinary';
import {
  formatNaira,
  getPaystackPublicKey,
  openPaystackCheckout,
  verifyPaystackPaymentOnServer,
} from '../../lib/paystack';
import { extractYouTubeVideoIdFromUrl } from '../../lib/youtube';
import { Language } from '../../lib/i18n';
import {
  AcademyAssignmentSubmission,
  AcademyCategory,
  AcademyCourseItem,
  AcademyEnrollmentItem,
  AcademyLessonComment,
  AcademyLessonItem,
  AcademyLessonOutlineItem,
  AcademyProgressItem,
  UserProfile,
} from '../../types/social';
import { Avatar } from '../Avatar';
import { YouTubeEmbed } from '../YouTubeEmbed';
import { AcademyAdminModal } from './AcademyAdminModal';
import { CertificateModal } from './CertificateModal';

interface UsyFxAcademyClassroomProps {
  currentUser: UserProfile;
  userEmail: string;
  emailVerified: boolean;
  lang: Language;
  walletBalanceNgn: number;
  onOpenFundWallet: () => void;
  onNotify: (msg: string) => void;
}

const CATEGORY_FILTERS: Array<{
  value: 'all' | AcademyCategory;
  labelEn: string;
  labelHa: string;
}> = [
  { value: 'all', labelEn: 'All Courses', labelHa: 'Duk Darussa' },
  { value: 'forex', labelEn: 'Forex Trading', labelHa: 'Kasuwancin Forex' },
  { value: 'price_action', labelEn: 'Price Action & SMC', labelHa: 'Price Action' },
  { value: 'risk_management', labelEn: 'Risk Management', labelHa: 'Kula da Riba/Asara' },
  { value: 'psychology', labelEn: 'Psychology', labelHa: 'Tunani (Psychology)' },
  { value: 'fundamentals', labelEn: 'Fundamentals', labelHa: 'Labaran Kasuwa' },
];

function isDirectVideoFileUrl(url: string): boolean {
  return /\.(mp4|webm|mov)(\?|$)/i.test(url) || url.includes('/video/upload/');
}

export const UsyFxAcademyClassroom: React.FC<UsyFxAcademyClassroomProps> = ({
  currentUser,
  userEmail,
  emailVerified,
  lang,
  walletBalanceNgn,
  onOpenFundWallet,
  onNotify,
}) => {
  const isHa = lang === 'ha';

  // Live role + VIP status from /users/{uid}
  const [profileRole, setProfileRole] = useState<'admin' | 'student' | undefined>(
    currentUser.role,
  );
  const [isVip, setIsVip] = useState<boolean>(Boolean(currentUser.isVip));

  useEffect(() => {
    if (!currentUser.id) return;
    const unsub = onSnapshot(
      doc(db, 'users', currentUser.id),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        setProfileRole(d.role === 'admin' ? 'admin' : 'student');
        setIsVip(Boolean(d.isVip));
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${currentUser.id}`),
    );
    return () => unsub();
  }, [currentUser.id]);

  const isAdmin = useMemo(
    () =>
      isAcademyAdminUser({
        email: userEmail,
        emailVerified,
        profileRole,
      }),
    [userEmail, emailVerified, profileRole],
  );

  // Catalog, enrollments, progress, roster
  const [courses, setCourses] = useState<AcademyCourseItem[]>([]);
  const [coursesLoaded, setCoursesLoaded] = useState(false);
  const [enrollments, setEnrollments] = useState<Record<string, AcademyEnrollmentItem>>({});
  const [progressMap, setProgressMap] = useState<Record<string, AcademyProgressItem>>({});
  const [roster, setRoster] = useState<UserProfile[]>([]);

  useEffect(() => {
    const unsub = subscribeAcademyCourses(isAdmin, (list) => {
      setCourses(list);
      setCoursesLoaded(true);
    });
    return () => unsub();
  }, [isAdmin]);

  useEffect(() => {
    const unsub = subscribeUserAcademyEnrollments(currentUser.id, setEnrollments);
    return () => unsub();
  }, [currentUser.id]);

  useEffect(() => {
    const unsub = subscribeUserAcademyProgress(currentUser.id, setProgressMap);
    return () => unsub();
  }, [currentUser.id]);

  useEffect(() => {
    const unsub = subscribeAdminStudentRoster(isAdmin, setRoster);
    return () => unsub();
  }, [isAdmin]);

  // Catalog filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | AcademyCategory>('all');
  const [creatingStarter, setCreatingStarter] = useState(false);

  // Selected course + active lesson
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [lessonsMap, setLessonsMap] = useState<Record<string, AcademyLessonItem>>({});
  const [loadingLessons, setLoadingLessons] = useState(false);
  const [lessonsRefreshTick, setLessonsRefreshTick] = useState(0);
  const [mobileSyllabusOpen, setMobileSyllabusOpen] = useState(false);

  // Modals & lightboxes
  const [adminModal, setAdminModal] = useState<{
    mode: 'course' | 'lesson' | 'access';
    course?: AcademyCourseItem | null;
    lesson?: AcademyLessonItem | null;
  } | null>(null);
  const [certificateCourseId, setCertificateCourseId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);

  // Enrollment state
  const [enrolling, setEnrolling] = useState(false);
  const [enrollError, setEnrollError] = useState('');

  // Lesson completion + Quiz state
  const [togglingComplete, setTogglingComplete] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [quizFeedbackVisible, setQuizFeedbackVisible] = useState(false);

  // Written Assignment state
  const [submissions, setSubmissions] = useState<AcademyAssignmentSubmission[]>([]);
  const [assignmentText, setAssignmentText] = useState('');
  const [assignmentAttUrl, setAssignmentAttUrl] = useState('');
  const [assignmentAttName, setAssignmentAttName] = useState('');
  const [uploadingAssignPct, setUploadingAssignPct] = useState<number | null>(null);
  const [submittingAssign, setSubmittingAssign] = useState(false);
  const assignFileRef = useRef<HTMLInputElement | null>(null);

  // Admin Grading drafts keyed by submissionId
  const [gradeDrafts, setGradeDrafts] = useState<
    Record<string, { score: string; feedback: string }>
  >({});
  const [gradingId, setGradingId] = useState<string | null>(null);

  // Lesson Q&A Comments state
  const [comments, setComments] = useState<AcademyLessonComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<AcademyLessonComment | null>(null);
  const [postingComment, setPostingComment] = useState(false);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.courseId === selectedCourseId) || null,
    [courses, selectedCourseId],
  );

  const checkCourseAccess = (course: AcademyCourseItem | null): boolean => {
    if (!course) return false;
    if (isAdmin) return true;
    if (course.status !== 'active') return false;
    if (course.accessLevel === 'free') return true;
    if (isVip) return true;
    return enrollments[course.courseId]?.status === 'active';
  };

  const hasSelectedCourseAccess = checkCourseAccess(selectedCourse);

  const selectedProgress = selectedCourse
    ? progressMap[selectedCourse.courseId]
    : undefined;

  const outlineSignature = useMemo(() => {
    if (!selectedCourse) return '';
    return selectedCourse.lessonOutline
      .map(
        (l) =>
          `${l.lessonId}:${l.moduleIndex}:${l.orderIndex}:${l.isFreePreview ? 1 : 0}:${l.hasQuiz ? 1 : 0}:${l.hasAssignment ? 1 : 0}`,
      )
      .join('|');
  }, [selectedCourse]);

  // Fetch accessible lessons whenever selected course or access changes
  useEffect(() => {
    if (!selectedCourse) {
      setLessonsMap({});
      return;
    }
    let cancelled = false;
    setLoadingLessons(true);
    fetchAcademyLessonsForCourse({
      course: selectedCourse,
      hasCourseAccess: hasSelectedCourseAccess,
    })
      .then((list) => {
        if (cancelled) return;
        const map: Record<string, AcademyLessonItem> = {};
        list.forEach((l) => {
          map[l.lessonId] = l;
        });
        setLessonsMap(map);
      })
      .finally(() => {
        if (!cancelled) setLoadingLessons(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    selectedCourse?.courseId,
    hasSelectedCourseAccess,
    outlineSignature,
    lessonsRefreshTick,
  ]);

  // Auto-select first outline lesson when entering a course
  useEffect(() => {
    if (!selectedCourse) {
      setSelectedLessonId(null);
      return;
    }
    const outline = selectedCourse.lessonOutline;
    if (outline.length === 0) {
      setSelectedLessonId(null);
      return;
    }
    if (!selectedLessonId || !outline.some((l) => l.lessonId === selectedLessonId)) {
      const firstOpen =
        outline.find((l) => hasSelectedCourseAccess || l.isFreePreview) ||
        outline[0];
      setSelectedLessonId(firstOpen.lessonId);
    }
  }, [selectedCourse?.courseId, outlineSignature, hasSelectedCourseAccess]);

  const activeOutlineItem = useMemo(
    () =>
      selectedCourse?.lessonOutline.find((l) => l.lessonId === selectedLessonId) ||
      null,
    [selectedCourse, selectedLessonId],
  );

  const activeLesson = selectedLessonId ? lessonsMap[selectedLessonId] || null : null;
  const canAccessActiveLesson = Boolean(
    activeOutlineItem && (hasSelectedCourseAccess || activeOutlineItem.isFreePreview),
  );

  // Reset per-lesson transient UI state when switching lessons
  useEffect(() => {
    setQuizAnswers({});
    setQuizFeedbackVisible(false);
    setReplyTo(null);
    setCommentText('');
    setEnrollError('');
  }, [selectedLessonId, selectedCourseId]);

  // Subscribe to Q&A Comments & Assignment Submissions for the active lesson
  useEffect(() => {
    if (!selectedCourse || !selectedLessonId || !hasSelectedCourseAccess) {
      setComments([]);
      return;
    }
    return subscribeLessonComments(
      selectedCourse.courseId,
      selectedLessonId,
      true,
      setComments,
    );
  }, [selectedCourse?.courseId, selectedLessonId, hasSelectedCourseAccess]);

  useEffect(() => {
    if (!selectedCourse || !selectedLessonId || !hasSelectedCourseAccess) {
      setSubmissions([]);
      return;
    }
    return subscribeLessonSubmissions({
      courseId: selectedCourse.courseId,
      lessonId: selectedLessonId,
      userId: currentUser.id,
      isAdmin,
      hasCourseAccess: hasSelectedCourseAccess,
      onUpdate: setSubmissions,
    });
  }, [
    selectedCourse?.courseId,
    selectedLessonId,
    currentUser.id,
    isAdmin,
    hasSelectedCourseAccess,
  ]);

  const mySubmission = useMemo(
    () => submissions.find((s) => s.userId === currentUser.id) || null,
    [submissions, currentUser.id],
  );

  // Sync student assignment input with their existing submission when loaded
  useEffect(() => {
    if (mySubmission) {
      setAssignmentText(mySubmission.answerText);
      setAssignmentAttUrl(mySubmission.attachmentUrl || '');
      setAssignmentAttName(mySubmission.attachmentName || '');
    } else {
      setAssignmentText('');
      setAssignmentAttUrl('');
      setAssignmentAttName('');
    }
  }, [mySubmission?.submissionId, selectedLessonId]);

  // Group outline into Modules / Weeks
  const groupedModules = useMemo(() => {
    if (!selectedCourse) return [];
    const groups = new Map<
      number,
      { moduleIndex: number; moduleTitle: string; lessons: AcademyLessonOutlineItem[] }
    >();
    selectedCourse.lessonOutline.forEach((item) => {
      const existing = groups.get(item.moduleIndex);
      if (existing) {
        existing.lessons.push(item);
      } else {
        groups.set(item.moduleIndex, {
          moduleIndex: item.moduleIndex,
          moduleTitle: item.moduleTitle,
          lessons: [item],
        });
      }
    });
    return Array.from(groups.values()).sort((a, b) => a.moduleIndex - b.moduleIndex);
  }, [selectedCourse]);

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return courses.filter((c) => {
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.instructorName.toLowerCase().includes(q)
      );
    });
  }, [courses, categoryFilter, searchQuery]);

  const certificatesCount = useMemo(
    () =>
      Object.values(progressMap).filter(
        (p) => p.completionPercent === 100 || Boolean(p.certificateId),
      ).length,
    [progressMap],
  );

  const handleLoadStarterCurriculum = async () => {
    if (!isAdmin || creatingStarter) return;
    setCreatingStarter(true);
    try {
      const id = await adminCreateStarterForexCurriculum({
        instructorId: currentUser.id,
        instructorName: currentUser.name,
      });
      onNotify(
        isHa
          ? 'An ƙara darussan Forex na farko!'
          : 'Starter Usy FX Forex curriculum created!',
      );
      setSelectedCourseId(id);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to create starter course.',
      );
    } finally {
      setCreatingStarter(false);
    }
  };

  const handleEnroll = async (
    course: AcademyCourseItem,
    paymentMethod?: 'wallet' | 'paystack',
  ) => {
    if (enrolling) return;
    setEnrollError('');

    if (paymentMethod === 'wallet' && walletBalanceNgn < course.priceNgn) {
      setEnrollError(
        isHa
          ? `Kuɗin wallet ɗinka (${formatNaira(walletBalanceNgn)}) bai isa ${formatNaira(course.priceNgn)} ba.`
          : `Wallet balance (${formatNaira(walletBalanceNgn)}) is below ${formatNaira(course.priceNgn)}. Fund your wallet or pay via Paystack.`,
      );
      return;
    }

    setEnrolling(true);
    try {
      let paystackReference: string | undefined;
      if (paymentMethod === 'paystack') {
        if (!getPaystackPublicKey()) {
          throw new Error(
            'Paystack public key is not configured yet. Please use Wallet balance or ask Admin for VIP access.',
          );
        }
        const rawRef = await openPaystackCheckout({
          email: userEmail || `${currentUser.id}@usyfx.app`,
          amountNgn: course.priceNgn,
          channelId: course.courseId,
          channelName: course.title,
          billingCycle: 'once',
          userId: currentUser.id,
        });
        const verified = await verifyPaystackPaymentOnServer({
          reference: rawRef,
          channelId: course.courseId,
          expectedAmountNgn: course.priceNgn,
          billingCycle: 'once',
          categoryHint: 'Course',
          customerName: currentUser.name,
          details: `Academy Course: ${course.title}`,
          profitNgn: course.priceNgn,
        });
        paystackReference = verified.reference;
      }

      await enrollInAcademyCourse({
        course,
        userId: currentUser.id,
        userName: currentUser.name,
        isUserVip: isVip,
        paymentMethod,
        paystackReference,
      });
      setLessonsRefreshTick((n) => n + 1);
      onNotify(
        isHa
          ? `An buɗe kwas ɗin "${course.title}"!`
          : `Enrolled in "${course.title}"!`,
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYSTACK_CANCELLED') {
        return;
      }
      const msg =
        err instanceof Error ? err.message : 'Could not unlock this course.';
      setEnrollError(msg);
      onNotify(msg);
    } finally {
      setEnrolling(false);
    }
  };

  const handleToggleCompleted = async () => {
    if (!selectedCourse || !activeLesson || togglingComplete || !hasSelectedCourseAccess) {
      return;
    }
    setTogglingComplete(true);
    try {
      await toggleLessonCompletion({
        course: selectedCourse,
        lessonId: activeLesson.lessonId,
        userId: currentUser.id,
        studentName: currentUser.name,
        existingProgress: selectedProgress,
      });
      const willBeCompleted = !selectedProgress?.completedLessonIds.includes(
        activeLesson.lessonId,
      );
      onNotify(
        willBeCompleted
          ? isHa
            ? 'An yi alamar kammala darasi!'
            : 'Lesson marked as completed!'
          : isHa
            ? 'An cire alamar kammala darasi.'
            : 'Lesson unmarked.',
      );
    } finally {
      setTogglingComplete(false);
    }
  };

  const handleSubmitQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || !activeLesson || submittingQuiz || !hasSelectedCourseAccess) {
      return;
    }
    if (Object.keys(quizAnswers).length < activeLesson.quizQuestions.length) {
      onNotify(
        isHa
          ? 'Da fatan za ka amsa dukkan tambayoyin jarabawar.'
          : 'Please answer all quiz questions before submitting.',
      );
      return;
    }
    setSubmittingQuiz(true);
    try {
      const score = await submitLessonQuizResult({
        course: selectedCourse,
        lesson: activeLesson,
        userId: currentUser.id,
        studentName: currentUser.name,
        selectedAnswers: quizAnswers,
        existingProgress: selectedProgress,
      });
      setQuizFeedbackVisible(true);
      onNotify(
        score.passed
          ? isHa
            ? `Ka ci jarabawa da ${score.scorePct}%!`
            : `Quiz passed with ${score.scorePct}%!`
          : isHa
            ? `Maki: ${score.scorePct}%. Ka sake gwadawa don wucewa (${activeLesson.passingScorePct}%).`
            : `Scored ${score.scorePct}%. Review explanations and retake to pass (${activeLesson.passingScorePct}%).`,
      );
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const handleUploadAssignmentFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAssignPct(5);
    try {
      const uploaded = await uploadAcademyAttachmentToCloudinary({
        file,
        onProgress: setUploadingAssignPct,
      });
      setAssignmentAttUrl(uploaded.url);
      setAssignmentAttName(uploaded.name);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to upload assignment file.',
      );
    } finally {
      setUploadingAssignPct(null);
    }
  };

  const handleSubmitAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || !activeLesson || submittingAssign || !hasSelectedCourseAccess) {
      return;
    }
    if (!assignmentText.trim()) {
      onNotify(
        isHa
          ? 'Rubuta amsar aikin gida kafin turawa.'
          : 'Write your assignment response before submitting.',
      );
      return;
    }
    setSubmittingAssign(true);
    try {
      await submitLessonAssignment({
        courseId: selectedCourse.courseId,
        lessonId: activeLesson.lessonId,
        userId: currentUser.id,
        userName: currentUser.name,
        userHandle: currentUser.handle,
        answerText: assignmentText,
        attachmentUrl: assignmentAttUrl,
        attachmentName: assignmentAttName,
        existingSubmission: mySubmission || undefined,
      });
      onNotify(
        isHa
          ? 'An tura aikin gida zuwa ga malami!'
          : 'Assignment submitted for instructor review!',
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to submit assignment.',
      );
    } finally {
      setSubmittingAssign(false);
    }
  };

  const handleAdminGrade = async (sub: AcademyAssignmentSubmission) => {
    if (!selectedCourse || !isAdmin || gradingId) return;
    const draft = gradeDrafts[sub.submissionId] || {
      score: String(sub.gradeScore ?? 90),
      feedback: sub.feedback ?? '',
    };
    const numericScore = Math.min(100, Math.max(0, Math.round(Number(draft.score) || 0)));
    setGradingId(sub.submissionId);
    try {
      await adminGradeSubmission({
        courseId: selectedCourse.courseId,
        submissionId: sub.submissionId,
        graderUid: currentUser.id,
        gradeScore: numericScore,
        feedback: draft.feedback,
      });
      onNotify(`Graded ${sub.userName}: ${numericScore}/100`);
    } finally {
      setGradingId(null);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !selectedCourse ||
      !selectedLessonId ||
      !commentText.trim() ||
      postingComment ||
      !hasSelectedCourseAccess
    ) {
      return;
    }
    setPostingComment(true);
    try {
      await postLessonComment({
        courseId: selectedCourse.courseId,
        lessonId: selectedLessonId,
        parentCommentId: replyTo?.commentId,
        authorId: currentUser.id,
        authorName: currentUser.name,
        authorHandle: currentUser.handle,
        authorAvatarUrl: currentUser.avatarUrl,
        isInstructor: isAdmin,
        text: commentText,
      });
      setCommentText('');
      setReplyTo(null);
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteLesson = async (item: AcademyLessonOutlineItem) => {
    if (!selectedCourse || !isAdmin) return;
    await deleteAcademyLesson(selectedCourse.courseId, item.lessonId);
    setLessonsRefreshTick((n) => n + 1);
    onNotify(`Deleted lesson "${item.title}".`);
  };

  // Comments grouping (top-level + replies)
  const topLevelComments = useMemo(
    () => comments.filter((c) => !c.parentCommentId),
    [comments],
  );
  const repliesByParent = useMemo(() => {
    const map = new Map<string, AcademyLessonComment[]>();
    comments.forEach((c) => {
      if (!c.parentCommentId) return;
      const list = map.get(c.parentCommentId) || [];
      list.push(c);
      map.set(c.parentCommentId, list);
    });
    return map;
  }, [comments]);

  const certificateCourse = certificateCourseId
    ? courses.find((c) => c.courseId === certificateCourseId) || null
    : null;
  const certificateProgress = certificateCourseId
    ? progressMap[certificateCourseId] || null
    : null;

  // Compute remaining items for certificate tooltip
  const activeIdx = selectedCourse
    ? selectedCourse.lessonOutline.findIndex((l) => l.lessonId === selectedLessonId)
    : -1;
  const prevOutline =
    selectedCourse && activeIdx > 0
      ? selectedCourse.lessonOutline[activeIdx - 1]
      : null;
  const nextOutline =
    selectedCourse &&
    activeIdx >= 0 &&
    activeIdx < selectedCourse.lessonOutline.length - 1
      ? selectedCourse.lessonOutline[activeIdx + 1]
      : null;

  const isCurrentLessonCompleted = Boolean(
    activeOutlineItem &&
      selectedProgress?.completedLessonIds.includes(activeOutlineItem.lessonId),
  );
  const currentQuizScore = activeLesson
    ? selectedProgress?.quizScores[activeLesson.lessonId]
    : undefined;

  return (
    <div className="space-y-4">
      {/* ================================================================ */}
      {/* COURSE CATALOG VIEW */}
      {/* ================================================================ */}
      {!selectedCourse && (
        <>
          {/* Academy Hero Banner */}
          <section className="relative overflow-hidden rounded-3xl bg-slate-950 text-white p-5 sm:p-7 border border-slate-800 shadow-sm">
            <div className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-emerald-600/15 blur-2xl pointer-events-none" />
            <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="space-y-2 max-w-xl">
                <div className="inline-flex items-center gap-2 text-emerald-400 text-xs font-bold uppercase tracking-widest">
                  <GraduationCap className="w-4 h-4" />
                  <span>Usy FX Academy Classroom</span>
                  {isVip && (
                    <span className="inline-flex items-center gap-1 text-amber-400 ml-1">
                      · <Crown className="w-3.5 h-3.5" /> VIP Active
                    </span>
                  )}
                  {isAdmin && (
                    <span className="inline-flex items-center gap-1 text-sky-400 ml-1">
                      · <Shield className="w-3.5 h-3.5" /> Instructor Admin
                    </span>
                  )}
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                  {isHa
                    ? 'Koyon Kasuwancin Forex & Price Action'
                    : 'Master Forex Trading Step-by-Step'}
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {isHa
                    ? 'Duba darussan bidiyo, taswirar kasuwa (charts), jarabawa mai ba da maki kai tsaye, tambayoyi da malami, da takardar shaidar kammalawa.'
                    : 'Structured weekly modules with YouTube lessons, downloadable charts & PDFs, auto-graded quizzes, instructor feedback, and completion certificates.'}
                </p>
                <div className="pt-1 flex flex-wrap items-center gap-4 text-xs text-slate-300 tabular-nums">
                  <span>{courses.length} {isHa ? 'Darussa' : 'Courses'}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {Object.keys(enrollments).length}{' '}
                    {isHa ? 'Waɗanda ka shiga' : 'Enrolled'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-400 font-semibold">
                    {certificatesCount}{' '}
                    {isHa ? 'Takardun Shaida' : 'Certificates Earned'}
                  </span>
                </div>
              </div>

              {isAdmin && (
                <div className="flex flex-wrap sm:flex-col gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAdminModal({ mode: 'course', course: null })}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{isHa ? 'Sabon Kwas' : 'Create Course'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdminModal({ mode: 'access' })}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <Users className="w-4 h-4 text-amber-400" />
                    <span>{isHa ? 'VIP & Dalibai' : 'VIP & Student Roles'}</span>
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Search & Category Filter */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isHa
                    ? 'Nemi kwas ko malami a Usy FX Academy...'
                    : 'Search courses, modules, or instructor...'
                }
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {CATEGORY_FILTERS.map((cat) => {
                const active = categoryFilter === cat.value;
                return (
                  <button
                    key={cat.value}
                    type="button"
                    onClick={() => setCategoryFilter(cat.value)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {isHa ? cat.labelHa : cat.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Course Grid */}
          {!coursesLoaded ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 text-center text-sm text-slate-500">
              {isHa ? 'Ana loda darussan Academy...' : 'Loading Usy FX Academy catalog...'}
            </div>
          ) : filteredCourses.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-8 sm:p-12 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <BookOpen className="w-7 h-7" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white">
                  {isHa ? 'Babu kwas a yanzu' : 'No Academy Courses Yet'}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {isAdmin
                    ? 'Create your first Forex course or load a ready-made 2-week starter curriculum with quizzes and assignments.'
                    : 'Check back shortly — Usy FX instructors are preparing new Forex modules.'}
                </p>
              </div>
              {isAdmin && courses.length === 0 && (
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleLoadStarterCurriculum()}
                    disabled={creatingStarter}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <Sparkles className="w-4 h-4" />
                    {creatingStarter
                      ? 'Creating Curriculum...'
                      : 'Load Sample Forex Course'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdminModal({ mode: 'course', course: null })}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Build Custom Course
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredCourses.map((course) => {
                const accessOk = checkCourseAccess(course);
                const prog = progressMap[course.courseId];
                const pct = prog?.completionPercent ?? 0;
                const isDone = pct === 100;

                return (
                  <article
                    key={course.courseId}
                    className="group bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden flex flex-col justify-between shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-emerald-500/40 transition-colors"
                  >
                    <div>
                      {/* Course Cover */}
                      <div className="relative h-40 bg-slate-950 overflow-hidden">
                        {course.coverImageUrl ? (
                          <img
                            src={course.coverImageUrl}
                            alt={course.title}
                            className="w-full h-full object-cover opacity-90 group-hover:scale-[1.02] transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 flex flex-col justify-end p-4">
                            <span className="font-mono text-[11px] uppercase tracking-widest text-emerald-400">
                              Usy FX Academy · {course.category.replace('_', ' ')}
                            </span>
                            <p className="font-display font-bold text-white text-base line-clamp-1 mt-0.5">
                              {course.title}
                            </p>
                          </div>
                        )}
                        <div className="absolute top-3 left-3 flex items-center gap-1.5">
                          <span
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold tracking-wide shadow-xs ${
                              course.accessLevel === 'free'
                                ? 'bg-emerald-600 text-white'
                                : course.accessLevel === 'vip'
                                  ? 'bg-amber-500 text-slate-950'
                                  : 'bg-slate-900/90 text-emerald-300 border border-emerald-500/40'
                            }`}
                          >
                            {course.accessLevel === 'free'
                              ? 'FREE'
                              : course.accessLevel === 'vip'
                                ? 'VIP'
                                : formatNaira(course.priceNgn)}
                          </span>
                          {course.status === 'draft' && (
                            <span className="px-2 py-1 rounded-lg bg-slate-800 text-amber-300 text-[11px] font-semibold">
                              Draft
                            </span>
                          )}
                        </div>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setAdminModal({ mode: 'course', course })}
                            title="Edit course"
                            className="absolute top-3 right-3 p-2 rounded-xl bg-slate-950/75 hover:bg-slate-900 text-white cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="p-4 space-y-2.5">
                        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {course.instructorName} · {course.modulesCount}{' '}
                          {isHa ? 'Mako' : 'Modules'} · {course.lessonsCount}{' '}
                          {isHa ? 'Darussa' : 'Lessons'}
                        </div>
                        <h3 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-white leading-snug">
                          {course.title}
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-2">
                          {course.description}
                        </p>

                        {/* Progress Bar */}
                        {(pct > 0 || accessOk) && course.lessonsCount > 0 && (
                          <div className="pt-1 space-y-1">
                            <div className="flex items-center justify-between text-xs font-semibold">
                              <span
                                className={
                                  isDone
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-600 dark:text-slate-300'
                                }
                              >
                                {pct}% {isHa ? 'An Kammala' : 'completed'}
                              </span>
                              {isDone && (
                                <button
                                  type="button"
                                  onClick={() => setCertificateCourseId(course.courseId)}
                                  className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                                >
                                  <Award className="w-3.5 h-3.5" />
                                  {isHa ? 'Takardar Shaida' : 'Certificate'}
                                </button>
                              )}
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="px-4 pb-4 pt-1 flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {course.enrolledCount} {isHa ? 'dalibai' : 'students'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCourseId(course.courseId);
                          setMobileSyllabusOpen(false);
                        }}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                          accessOk
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white'
                        }`}
                      >
                        {accessOk ? (
                          <>
                            <PlayCircle className="w-4 h-4" />
                            <span>{isHa ? 'Shiga Aji' : 'Open Classroom'}</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-4 h-4 text-amber-400" />
                            <span>{isHa ? 'Duba & Buɗe' : 'Preview & Unlock'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ================================================================ */}
      {/* COURSE CLASSROOM WORKSPACE */}
      {/* ================================================================ */}
      {selectedCourse && (
        <div className="space-y-4">
          {/* Course Classroom Top Bar */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedCourseId(null)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer mb-1"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{isHa ? 'Koma Dukkan Darussa' : 'Back to Academy Courses'}</span>
                </button>
                <h2 className="font-display font-bold text-lg sm:text-2xl text-slate-900 dark:text-white leading-tight">
                  {selectedCourse.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedCourse.instructorName} · {selectedCourse.modulesCount}{' '}
                  {isHa ? 'Mako' : 'Modules'} · {selectedCourse.lessonsCount}{' '}
                  {isHa ? 'Darussa' : 'Lessons'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {/* Certificate Button */}
                {selectedProgress && selectedProgress.completionPercent === 100 ? (
                  <button
                    type="button"
                    onClick={() => setCertificateCourseId(selectedCourse.courseId)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs sm:text-sm font-bold shadow-xs cursor-pointer"
                  >
                    <Award className="w-4 h-4" />
                    <span>{isHa ? 'Buɗe Takardar Shaida' : 'View Certificate'}</span>
                  </button>
                ) : (
                  <div
                    title="Complete all lessons and pass all quizzes to unlock your certificate"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-xs font-semibold"
                  >
                    <Award className="w-4 h-4" />
                    <span>
                      {isHa
                        ? 'Kammala 100% don Certificate'
                        : 'Certificate at 100%'}
                    </span>
                  </div>
                )}

                {isAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setAdminModal({
                          mode: 'lesson',
                          course: selectedCourse,
                          lesson: null,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{isHa ? 'Ƙara Darasi' : 'Add Lesson'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setAdminModal({ mode: 'course', course: selectedCourse })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setAdminModal({ mode: 'access', course: selectedCourse })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Crown className="w-3.5 h-3.5 text-amber-500" />
                      <span>VIP</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Course Progress Bar */}
            {selectedCourse.lessonsCount > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-slate-700 dark:text-slate-200">
                    {isHa ? 'Ci gaban Kwas' : 'Course Progress'} ·{' '}
                    <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {selectedProgress?.completionPercent ?? 0}% completed
                    </span>
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    {selectedProgress?.completedLessonIds.length ?? 0}/
                    {selectedCourse.lessonsCount} {isHa ? 'darussa' : 'lessons'}
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                    style={{ width: `${selectedProgress?.completionPercent ?? 0}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Access Gate Banner if student has not unlocked course */}
          {!hasSelectedCourseAccess && (
            <div className="rounded-2xl bg-slate-950 text-white border border-amber-500/40 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider">
                  <Lock className="w-4 h-4" />
                  <span>
                    {selectedCourse.accessLevel === 'vip'
                      ? 'VIP Academy Exclusive'
                      : `Premium Course · ${formatNaira(selectedCourse.priceNgn)}`}
                  </span>
                </div>
                <p className="text-sm text-slate-200">
                  {selectedCourse.accessLevel === 'vip'
                    ? isVip
                      ? 'Your VIP status unlocks this entire curriculum immediately.'
                      : 'Only VIP or Admin-enrolled students can access full lessons, quizzes, assignments, and certificates. Free preview lessons remain open.'
                    : isVip
                      ? 'As a VIP member, you can unlock this paid course at zero extra cost.'
                      : 'Enroll to unlock all modules, downloadable Forex charts, graded quizzes, and your Certificate of Completion.'}
                </p>
                {enrollError && (
                  <p className="text-xs text-rose-400 font-medium pt-1">{enrollError}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {selectedCourse.accessLevel === 'free' && (
                  <button
                    type="button"
                    disabled={enrolling}
                    onClick={() => void handleEnroll(selectedCourse)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-60"
                  >
                    <Unlock className="w-4 h-4" />
                    <span>{enrolling ? 'Unlocking...' : 'Enroll Free'}</span>
                  </button>
                )}

                {selectedCourse.accessLevel !== 'free' && isVip && (
                  <button
                    type="button"
                    disabled={enrolling}
                    onClick={() => void handleEnroll(selectedCourse)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-60"
                  >
                    <Crown className="w-4 h-4" />
                    <span>{enrolling ? 'Unlocking...' : 'Unlock with VIP'}</span>
                  </button>
                )}

                {selectedCourse.accessLevel === 'paid' && !isVip && (
                  <>
                    {walletBalanceNgn >= selectedCourse.priceNgn ? (
                      <button
                        type="button"
                        disabled={enrolling}
                        onClick={() => void handleEnroll(selectedCourse, 'wallet')}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        <Wallet className="w-4 h-4" />
                        <span>
                          Pay {formatNaira(selectedCourse.priceNgn)} (Wallet)
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onOpenFundWallet}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Wallet className="w-4 h-4 text-emerald-400" />
                        <span>
                          Fund Wallet ({formatNaira(walletBalanceNgn)})
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={enrolling}
                      onClick={() => void handleEnroll(selectedCourse, 'paystack')}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      <Unlock className="w-4 h-4" />
                      <span>
                        Pay {formatNaira(selectedCourse.priceNgn)} (Paystack)
                      </span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Mobile Syllabus Toggle */}
          <div className="lg:hidden">
            <button
              type="button"
              onClick={() => setMobileSyllabusOpen((v) => !v)}
              className="w-full px-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-sm font-bold text-slate-900 dark:text-white cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-emerald-600" />
                <span>
                  {isHa ? 'Jerin Darussa' : 'Course Curriculum'} (
                  {selectedCourse.lessonsCount})
                </span>
              </span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${
                  mobileSyllabusOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>

          {/* Two-Zone Classroom Layout: Left Syllabus + Right Learning Stage */}
          <div className="grid grid-cols-1 lg:grid-cols-[310px_minmax(0,1fr)] gap-4 items-start">
            {/* Left Syllabus */}
            <aside
              className={`${
                mobileSyllabusOpen ? 'block' : 'hidden'
              } lg:block bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden`}
            >
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                  {isHa ? 'Shirye-shiryen Kwas' : 'Modules & Lessons'}
                </h3>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() =>
                      setAdminModal({
                        mode: 'lesson',
                        course: selectedCourse,
                        lesson: null,
                      })
                    }
                    className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Lesson
                  </button>
                )}
              </div>

              {groupedModules.length === 0 ? (
                <div className="p-6 text-center space-y-3">
                  <p className="text-xs text-slate-500">
                    {isAdmin
                      ? 'No lessons added yet. Click "+ Lesson" to add Week 1.'
                      : 'Lessons are being published soon.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[70vh] overflow-y-auto">
                  {groupedModules.map((mod) => (
                    <div key={mod.moduleIndex} className="p-3 space-y-1.5">
                      <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {mod.moduleTitle}
                      </p>
                      <div className="space-y-1">
                        {mod.lessons.map((item) => {
                          const active = item.lessonId === selectedLessonId;
                          const completed =
                            selectedProgress?.completedLessonIds.includes(
                              item.lessonId,
                            );
                          const unlocked =
                            hasSelectedCourseAccess || item.isFreePreview;

                          return (
                            <div
                              key={item.lessonId}
                              className={`rounded-xl transition-colors flex items-center gap-1 ${
                                active
                                  ? 'bg-emerald-50 dark:bg-emerald-950/50 ring-1 ring-emerald-500/30'
                                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedLessonId(item.lessonId);
                                  setMobileSyllabusOpen(false);
                                }}
                                className="flex-1 min-w-0 text-left px-2.5 py-2 flex items-start gap-2.5 cursor-pointer"
                              >
                                <span className="mt-0.5 shrink-0">
                                  {!unlocked ? (
                                    <Lock className="w-4 h-4 text-slate-400" />
                                  ) : completed ? (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <Circle className="w-4 h-4 text-slate-300 dark:text-slate-600" />
                                  )}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span
                                    className={`block text-xs font-semibold leading-snug ${
                                      active
                                        ? 'text-emerald-800 dark:text-emerald-300'
                                        : 'text-slate-800 dark:text-slate-200'
                                    }`}
                                  >
                                    {item.orderIndex}. {item.title}
                                  </span>
                                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    {item.durationLabel}
                                    {item.hasQuiz ? ' · Quiz' : ''}
                                    {item.hasAssignment ? ' · Task' : ''}
                                    {!hasSelectedCourseAccess && item.isFreePreview
                                      ? ' · Free Preview'
                                      : ''}
                                  </span>
                                </span>
                              </button>

                              {isAdmin && (
                                <div className="flex items-center pr-1.5 shrink-0">
                                  <button
                                    type="button"
                                    title="Edit lesson"
                                    onClick={() => {
                                      const loaded = lessonsMap[item.lessonId] || null;
                                      setSelectedLessonId(item.lessonId);
                                      setAdminModal({
                                        mode: 'lesson',
                                        course: selectedCourse,
                                        lesson: loaded,
                                      });
                                    }}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Delete lesson"
                                    onClick={() => void handleDeleteLesson(item)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </aside>

            {/* Right Active Lesson Stage */}
            <section className="space-y-4 min-w-0">
              {!activeOutlineItem ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 text-center space-y-3">
                  <GraduationCap className="w-10 h-10 text-emerald-600 mx-auto" />
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {isAdmin
                      ? 'Add your first module lesson to start teaching inside Usy FX Academy.'
                      : 'Select a lesson from the curriculum to begin learning.'}
                  </p>
                </div>
              ) : !canAccessActiveLesson ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-8 sm:p-12 text-center space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto">
                    <Lock className="w-7 h-7" />
                  </div>
                  <h3 className="font-display font-bold text-lg text-slate-900 dark:text-white">
                    {activeOutlineItem.title}
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    {isHa
                      ? 'Wannan darasi yana kulle ga membobin VIP ko waɗanda suka shiga kwas ɗin ne kaɗai. Yi amfani da maɓallan da ke sama don buɗewa.'
                      : 'This lesson is locked for VIP or enrolled students. Use the unlock option above to access the video, study notes, quiz, and certificate.'}
                  </p>
                </div>
              ) : loadingLessons && !activeLesson ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 text-center text-sm text-slate-500">
                  {isHa ? 'Ana buɗe darasi...' : 'Loading lesson content...'}
                </div>
              ) : activeLesson ? (
                <>
                  {/* 1. Lesson Header & Completion Toggle */}
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                          {activeLesson.moduleTitle} · Lesson {activeLesson.orderIndex} ·{' '}
                          {activeLesson.durationLabel}
                        </p>
                        <h3 className="font-display font-bold text-xl sm:text-2xl text-slate-900 dark:text-white">
                          {activeLesson.title}
                        </h3>
                      </div>

                      {hasSelectedCourseAccess && (
                        <button
                          type="button"
                          disabled={togglingComplete}
                          onClick={() => void handleToggleCompleted()}
                          className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer shrink-0 disabled:opacity-60 ${
                            isCurrentLessonCompleted
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'border border-emerald-600 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>
                            {isCurrentLessonCompleted
                              ? isHa
                                ? 'An Kammala'
                                : 'Completed'
                              : isHa
                                ? 'Alama An Kammala'
                                : 'Mark as Completed'}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* 2. YouTube Embed / Video Player */}
                    {activeLesson.videoUrl && (() => {
                      const ytId = extractYouTubeVideoIdFromUrl(activeLesson.videoUrl);
                      if (ytId) {
                        return <YouTubeEmbed videoId={ytId} title={activeLesson.title} />;
                      }
                      if (isDirectVideoFileUrl(activeLesson.videoUrl)) {
                        return (
                          <video
                            controls
                            playsInline
                            src={activeLesson.videoUrl}
                            className="w-full rounded-2xl bg-black aspect-video border border-slate-200 dark:border-slate-800"
                          />
                        );
                      }
                      return (
                        <a
                          href={activeLesson.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800"
                        >
                          <ExternalLink className="w-4 h-4" />
                          <span>Open Lesson Video</span>
                        </a>
                      );
                    })()}

                    {/* 3. Lesson Study Notes */}
                    {activeLesson.notes && (
                      <div className="pt-2 space-y-2">
                        <h4 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                          {isHa ? 'Bayanin Darasi' : 'Lesson Notes & Strategy Breakdown'}
                        </h4>
                        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                          {activeLesson.notes}
                        </div>
                      </div>
                    )}

                    {/* 4. Cloudinary Attachments (Forex Charts & PDFs) */}
                    {activeLesson.attachments.length > 0 && (
                      <div className="pt-2 space-y-2.5">
                        <h4 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                          {isHa
                            ? 'Taswirorin Forex & Takardun PDF'
                            : 'Forex Charts & Study Resources'}
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {activeLesson.attachments.map((att) =>
                            att.kind === 'image' ? (
                              <div
                                key={att.id}
                                className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxImage({ url: att.url, name: att.name })
                                  }
                                  className="block w-full h-40 overflow-hidden cursor-pointer"
                                >
                                  <img
                                    src={att.url}
                                    alt={att.name}
                                    className="w-full h-full object-cover hover:scale-[1.03] transition-transform"
                                  />
                                </button>
                                <div className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                                  <span className="inline-flex items-center gap-1.5 truncate font-medium text-slate-700 dark:text-slate-200">
                                    <ImageIcon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                    <span className="truncate">{att.name}</span>
                                  </span>
                                  <a
                                    href={att.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    download={att.name}
                                    className="text-emerald-600 dark:text-emerald-400 font-semibold inline-flex items-center gap-1 shrink-0 hover:underline"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    Save
                                  </a>
                                </div>
                              </div>
                            ) : (
                              <a
                                key={att.id}
                                href={att.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                download={att.name}
                                className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-emerald-500/50 transition-colors"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-9 h-9 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                                    <FileText className="w-5 h-5" />
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                                      {att.name}
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                      PDF Study Resource
                                    </p>
                                  </div>
                                </div>
                                <Download className="w-4 h-4 text-emerald-600 shrink-0" />
                              </a>
                            ),
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 5. Interactive Multiple-Choice Quiz */}
                  {activeLesson.quizQuestions.length > 0 && (
                    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <HelpCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                          <div>
                            <h4 className="font-display font-bold text-base text-slate-900 dark:text-white">
                              {isHa ? 'Jarabawar Darasi' : 'Lesson Knowledge Quiz'}
                            </h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Pass score: {activeLesson.passingScorePct}% ·{' '}
                              {activeLesson.quizQuestions.length} questions
                            </p>
                          </div>
                        </div>

                        {currentQuizScore && (
                          <div
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold tabular-nums ${
                              currentQuizScore.passed
                                ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            Best Score: {currentQuizScore.scorePct}% (
                            {currentQuizScore.correctCount}/
                            {currentQuizScore.totalQuestions}) ·{' '}
                            {currentQuizScore.passed ? 'Passed' : 'Try Again'}
                          </div>
                        )}
                      </div>

                      <form onSubmit={handleSubmitQuiz} className="space-y-4">
                        {activeLesson.quizQuestions.map((q, qIdx) => {
                          const picked = quizAnswers[q.id];
                          return (
                            <div
                              key={q.id}
                              className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 space-y-2.5"
                            >
                              <p className="font-semibold text-sm text-slate-900 dark:text-white">
                                {qIdx + 1}. {q.question}
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {q.options.map((opt, oIdx) => {
                                  const selected = picked === oIdx;
                                  const showCorrect =
                                    quizFeedbackVisible && q.correctIndex === oIdx;
                                  const showWrong =
                                    quizFeedbackVisible &&
                                    selected &&
                                    q.correctIndex !== oIdx;
                                  return (
                                    <label
                                      key={oIdx}
                                      className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs sm:text-sm cursor-pointer transition-colors ${
                                        showCorrect
                                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 font-semibold'
                                          : showWrong
                                            ? 'border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                                            : selected
                                              ? 'border-emerald-600 bg-emerald-600/10 text-slate-900 dark:text-white font-semibold'
                                              : 'border-slate-200 dark:border-slate-800 hover:bg-white dark:hover:bg-slate-900 text-slate-700 dark:text-slate-300'
                                      }`}
                                    >
                                      <input
                                        type="radio"
                                        name={`quiz_${q.id}`}
                                        checked={selected}
                                        disabled={!hasSelectedCourseAccess}
                                        onChange={() =>
                                          setQuizAnswers((prev) => ({
                                            ...prev,
                                            [q.id]: oIdx,
                                          }))
                                        }
                                        className="text-emerald-600 focus:ring-emerald-500"
                                      />
                                      <span>{opt}</span>
                                    </label>
                                  );
                                })}
                              </div>
                              {quizFeedbackVisible && q.explanation && (
                                <p className="text-xs text-slate-600 dark:text-slate-400 pt-1">
                                  {q.explanation}
                                </p>
                              )}
                            </div>
                          );
                        })}

                        {hasSelectedCourseAccess && (
                          <div className="flex flex-wrap items-center gap-2.5">
                            <button
                              type="submit"
                              disabled={submittingQuiz}
                              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-60"
                            >
                              {submittingQuiz
                                ? 'Grading...'
                                : isHa
                                  ? 'Tura Jarabawa'
                                  : 'Submit Quiz'}
                            </button>
                            {quizFeedbackVisible && (
                              <button
                                type="button"
                                onClick={() => {
                                  setQuizAnswers({});
                                  setQuizFeedbackVisible(false);
                                }}
                                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                Retake Quiz
                              </button>
                            )}
                          </div>
                        )}
                      </form>
                    </div>
                  )}

                  {/* 6. Written Assignment & Instructor Grading Queue */}
                  {activeLesson.assignmentPrompt && (
                    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-6 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <ClipboardCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <div>
                            <h4 className="font-display font-bold text-base text-slate-900 dark:text-white">
                              {isHa ? 'Aikin Gida (Assignment)' : 'Practical Assignment'}
                            </h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Submit your chart analysis or written answer for instructor grading
                            </p>
                          </div>
                        </div>

                        {mySubmission && (
                          <span
                            className={`px-3 py-1 rounded-xl text-xs font-bold tabular-nums ${
                              mySubmission.status === 'graded'
                                ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {mySubmission.status === 'graded'
                              ? `Graded: ${mySubmission.gradeScore ?? 0}/100`
                              : 'Submitted · Pending Grade'}
                          </span>
                        )}
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 text-sm text-slate-800 dark:text-slate-200">
                        {activeLesson.assignmentPrompt}
                      </div>

                      {mySubmission?.status === 'graded' && mySubmission.feedback && (
                        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-500/30 text-xs sm:text-sm text-emerald-900 dark:text-emerald-200 space-y-1">
                          <p className="font-bold">Instructor Feedback:</p>
                          <p>{mySubmission.feedback}</p>
                        </div>
                      )}

                      {hasSelectedCourseAccess && (
                        <form onSubmit={handleSubmitAssignment} className="space-y-3">
                          <textarea
                            rows={3}
                            value={assignmentText}
                            disabled={mySubmission?.status === 'graded'}
                            onChange={(e) => setAssignmentText(e.target.value)}
                            placeholder={
                              isHa
                                ? 'Rubuta nazarinka ko bayanin ciniki...'
                                : 'Write your trading plan, analysis, or calculation steps...'
                            }
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm disabled:opacity-70"
                          />

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <input
                                ref={assignFileRef}
                                type="file"
                                accept="image/*,application/pdf"
                                onChange={handleUploadAssignmentFile}
                                className="hidden"
                              />
                              <button
                                type="button"
                                disabled={
                                  uploadingAssignPct !== null ||
                                  mySubmission?.status === 'graded'
                                }
                                onClick={() => assignFileRef.current?.click()}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-60"
                              >
                                <Upload className="w-3.5 h-3.5" />
                                {uploadingAssignPct !== null
                                  ? `Uploading ${uploadingAssignPct}%`
                                  : assignmentAttName || 'Attach Chart / PDF'}
                              </button>
                              {assignmentAttUrl && mySubmission?.status !== 'graded' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAssignmentAttUrl('');
                                    setAssignmentAttName('');
                                  }}
                                  className="text-xs text-rose-500 hover:underline cursor-pointer"
                                >
                                  Remove
                                </button>
                              )}
                            </div>

                            {mySubmission?.status !== 'graded' && (
                              <button
                                type="submit"
                                disabled={submittingAssign}
                                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-60"
                              >
                                {submittingAssign
                                  ? 'Submitting...'
                                  : mySubmission
                                    ? 'Update Submission'
                                    : 'Submit Assignment'}
                              </button>
                            )}
                          </div>
                        </form>
                      )}

                      {/* Admin Grading Queue */}
                      {isAdmin && submissions.length > 0 && (
                        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                            Instructor Grading Queue ({submissions.length})
                          </p>
                          <div className="space-y-3">
                            {submissions.map((sub) => {
                              const draft = gradeDrafts[sub.submissionId] || {
                                score: String(sub.gradeScore ?? 90),
                                feedback: sub.feedback ?? '',
                              };
                              return (
                                <div
                                  key={sub.submissionId}
                                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5"
                                >
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <span className="font-bold text-slate-900 dark:text-white">
                                      {sub.userName}{' '}
                                      <span className="font-normal text-slate-500">
                                        {sub.userHandle}
                                      </span>
                                    </span>
                                    <span className="text-slate-500">
                                      {sub.status === 'graded'
                                        ? `Graded: ${sub.gradeScore}/100`
                                        : 'Needs Grading'}
                                    </span>
                                  </div>
                                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line">
                                    {sub.answerText}
                                  </p>
                                  {sub.attachmentUrl && (
                                    <a
                                      href={sub.attachmentUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 hover:underline"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                      View Attachment: {sub.attachmentName || 'Chart'}
                                    </a>
                                  )}
                                  <div className="grid grid-cols-1 sm:grid-cols-[100px_1fr_auto] gap-2 pt-1">
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      value={draft.score}
                                      onChange={(e) =>
                                        setGradeDrafts((prev) => ({
                                          ...prev,
                                          [sub.submissionId]: {
                                            ...draft,
                                            score: e.target.value,
                                          },
                                        }))
                                      }
                                      placeholder="0-100"
                                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                                    />
                                    <input
                                      type="text"
                                      value={draft.feedback}
                                      onChange={(e) =>
                                        setGradeDrafts((prev) => ({
                                          ...prev,
                                          [sub.submissionId]: {
                                            ...draft,
                                            feedback: e.target.value,
                                          },
                                        }))
                                      }
                                      placeholder="Instructor feedback..."
                                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                                    />
                                    <button
                                      type="button"
                                      disabled={gradingId === sub.submissionId}
                                      onClick={() => void handleAdminGrade(sub)}
                                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                                    >
                                      {gradingId === sub.submissionId
                                        ? 'Saving...'
                                        : 'Save Grade'}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 7. Lesson Q&A Comments */}
                  {hasSelectedCourseAccess && (
                    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-6 space-y-4">
                      <div className="flex items-center gap-2">
                        <MessageSquare className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                        <h4 className="font-display font-bold text-base text-slate-900 dark:text-white">
                          {isHa
                            ? 'Tambayoyi da Amsoshi (Q&A)'
                            : 'Lesson Q&A Discussion'}{' '}
                          <span className="text-xs font-normal text-slate-500">
                            ({comments.length})
                          </span>
                        </h4>
                      </div>

                      <form onSubmit={handlePostComment} className="space-y-2">
                        {replyTo && (
                          <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-300">
                            <span>
                              Replying to <strong>{replyTo.authorName}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => setReplyTo(null)}
                              className="p-0.5 hover:text-rose-500 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={commentText}
                            onChange={(e) => setCommentText(e.target.value)}
                            placeholder={
                              replyTo
                                ? `Reply to ${replyTo.authorName}...`
                                : isHa
                                  ? 'Yi tambaya ko amsa a nan...'
                                  : 'Ask a question or share an insight on this lesson...'
                            }
                            className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                          <button
                            type="submit"
                            disabled={postingComment || !commentText.trim()}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            <Send className="w-4 h-4" />
                            <span className="hidden sm:inline">
                              {isHa ? 'Tura' : 'Post'}
                            </span>
                          </button>
                        </div>
                      </form>

                      {topLevelComments.length === 0 ? (
                        <p className="text-xs text-slate-500 py-2">
                          {isHa
                            ? 'Babu tambaya tukuna. Fara tattaunawa a sama.'
                            : 'No questions yet. Ask the first question below this lesson!'}
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {topLevelComments.map((c) => {
                            const replies = repliesByParent.get(c.commentId) || [];
                            const canDelete =
                              c.authorId === currentUser.id || isAdmin;
                            return (
                              <div
                                key={c.commentId}
                                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 space-y-2.5"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <Avatar
                                      name={c.authorName}
                                      src={c.authorAvatarUrl}
                                      size="sm"
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-semibold text-xs sm:text-sm text-slate-900 dark:text-white">
                                          {c.authorName}
                                        </span>
                                        {c.isInstructor && (
                                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                            · <Shield className="w-3 h-3" /> Instructor
                                          </span>
                                        )}
                                        <span className="text-[11px] text-slate-400">
                                          · {c.createdAt}
                                        </span>
                                      </div>
                                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 mt-0.5 whitespace-pre-line">
                                        {c.text}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => setReplyTo(c)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 hover:text-emerald-600 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                                    >
                                      <Reply className="w-3 h-3" />
                                      Reply
                                    </button>
                                    {canDelete && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void deleteLessonComment(
                                            selectedCourse.courseId,
                                            c.commentId,
                                          )
                                        }
                                        className="p-1 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                                        title="Delete comment"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {replies.length > 0 && (
                                  <div className="pl-6 sm:pl-9 space-y-2 border-t border-slate-200/60 dark:border-slate-800 pt-2">
                                    {replies.map((r) => (
                                      <div
                                        key={r.commentId}
                                        className="flex items-start justify-between gap-2"
                                      >
                                        <div className="flex items-start gap-2 min-w-0">
                                          <Avatar
                                            name={r.authorName}
                                            src={r.authorAvatarUrl}
                                            size="sm"
                                          />
                                          <div className="min-w-0">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <span className="font-semibold text-xs text-slate-900 dark:text-white">
                                                {r.authorName}
                                              </span>
                                              {r.isInstructor && (
                                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                                  · Instructor
                                                </span>
                                              )}
                                              <span className="text-[10px] text-slate-400">
                                                · {r.createdAt}
                                              </span>
                                            </div>
                                            <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 whitespace-pre-line">
                                              {r.text}
                                            </p>
                                          </div>
                                        </div>
                                        {(r.authorId === currentUser.id || isAdmin) && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void deleteLessonComment(
                                                selectedCourse.courseId,
                                                r.commentId,
                                              )
                                            }
                                            className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                          </button>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Previous / Next Lesson Controls */}
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={!prevOutline}
                      onClick={() => prevOutline && setSelectedLessonId(prevOutline.lessonId)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>{isHa ? 'Darasin Baya' : 'Previous Lesson'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!nextOutline}
                      onClick={() => nextOutline && setSelectedLessonId(nextOutline.lessonId)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      <span>{isHa ? 'Darasi Na Gaba' : 'Next Lesson'}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </>
              ) : null}
            </section>
          </div>
        </div>
      )}

      {/* Admin Course / Lesson / Access Modal */}
      {adminModal && (
        <AcademyAdminModal
          mode={adminModal.mode}
          course={adminModal.course}
          lesson={adminModal.lesson}
          allCourses={courses}
          roster={roster}
          currentUserId={currentUser.id}
          currentUserName={currentUser.name}
          lang={lang}
          onClose={() => setAdminModal(null)}
          onSaved={(msg, createdId) => {
            setAdminModal(null);
            setLessonsRefreshTick((n) => n + 1);
            if (createdId && adminModal.mode === 'course' && !adminModal.course) {
              setSelectedCourseId(createdId);
            }
            onNotify(msg);
          }}
        />
      )}

      {/* Certificate of Completion Modal */}
      {certificateCourse && certificateProgress && (
        <CertificateModal
          course={certificateCourse}
          progress={certificateProgress}
          studentName={currentUser.name}
          lang={lang}
          onClose={() => setCertificateCourseId(null)}
        />
      )}

      {/* Forex Chart Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between text-white">
              <span className="text-sm font-semibold truncate">{lightboxImage.name}</span>
              <div className="flex items-center gap-2">
                <a
                  href={lightboxImage.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={lightboxImage.name}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-xs font-semibold text-white"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.name}
              className="w-full max-h-[80vh] object-contain bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
};
