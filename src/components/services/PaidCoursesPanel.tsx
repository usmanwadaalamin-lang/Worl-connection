import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  Loader2,
  Lock,
  Plus,
  Unlock,
  Users,
  Wallet,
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
import { VerifiedBadge } from '../VerifiedBadge';

interface PaidCoursesPanelProps {
  userId: string;
  userName: string;
  userHandle: string;
  userEmail: string;
  wallet: DataWalletSummary | null;
  verifiedBadges: Record<string, VerifiedBadgeItem>;
  t: Translations;
  onOpenFundWallet: () => void;
  onToast: (msg: string) => void;
}

const COURSE_CATEGORIES: Array<{ id: CourseCategory; label: string }> = [
  { id: 'skills', label: 'Vocational & Skills' },
  { id: 'tech', label: 'Tech & Coding' },
  { id: 'business', label: 'Business & Trade' },
  { id: 'language', label: 'Languages' },
  { id: 'religion', label: 'Islamic & Moral Studies' },
  { id: 'other', label: 'Other' },
];

export function PaidCoursesPanel({
  userId,
  userName,
  userHandle,
  userEmail,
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
  const [newLessonContent, setNewLessonContent] = useState('');
  const [savingLesson, setSavingLesson] = useState(false);

  // Create course form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CourseCategory>('skills');
  const [priceText, setPriceText] = useState('2500');
  const [firstLessonTitle, setFirstLessonTitle] = useState('');
  const [firstLessonDuration, setFirstLessonDuration] = useState('20 mins');
  const [firstLessonVideoUrl, setFirstLessonVideoUrl] = useState('');
  const [firstLessonContent, setFirstLessonContent] = useState('');
  const [creatingCourse, setCreatingCourse] = useState(false);

  const walletBalance = wallet?.balanceNgn ?? 0;

  useEffect(() => {
    const unsubCourses = subscribeActiveCourses(userId, setCourses);
    const unsubEnroll = subscribeUserCourseEnrollments(userId, setEnrolledIds);
    return () => {
      unsubCourses();
      unsubEnroll();
    };
  }, [userId]);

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
    const priceNgn = Math.round(Number(priceText.replace(/[^\d]/g, '')));
    if (title.trim().length < 3 || description.trim().length < 5) {
      setErrorMsg('Enter a valid course title and description.');
      return;
    }
    if (!Number.isFinite(priceNgn) || priceNgn < 100) {
      setErrorMsg('Minimum course price is ₦100.');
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
      setFirstLessonContent('');
      setFirstLessonVideoUrl('');
      setSubTab('browse');
      onToast('Course published! Students can now enroll and unlock lessons.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create course.');
    } finally {
      setCreatingCourse(false);
    }
  };

  const handleAddLesson = async (e: React.FormEvent, course: CourseItem) => {
    e.preventDefault();
    setErrorMsg('');
    if (newLessonTitle.trim().length < 2 || newLessonContent.trim().length < 10) {
      setErrorMsg('Lesson title (2+ chars) and notes (10+ chars) are required.');
      return;
    }
    setSavingLesson(true);
    try {
      await addLessonToCourse({
        course,
        creatorId: userId,
        title: newLessonTitle.trim(),
        content: newLessonContent.trim(),
        durationLabel: newLessonDuration.trim() || '15 mins',
        videoUrl: newLessonVideoUrl.trim() || undefined,
      });
      setNewLessonTitle('');
      setNewLessonContent('');
      setNewLessonVideoUrl('');
      setAddingLessonCourseId(null);
      onToast('New lesson added!');
      const updatedCourse = {
        ...course,
        lessonIds: [...course.lessonIds],
      };
      // Re-fetch once snapshot updates or keep UI clean
      if (openCourseId === course.courseId) {
        const list = await fetchUnlockedCourseLessons(updatedCourse);
        setLessonsByCourse((prev) => ({ ...prev, [course.courseId]: list }));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add lesson.');
    } finally {
      setSavingLesson(false);
    }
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
                No courses published yet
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
              const isEnrolled = enrolledIds.has(course.courseId);
              const unlocked = isCreator || isEnrolled;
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
                          {course.lessonsCount} lessons
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Users className="w-3.5 h-3.5" />
                          {course.enrolledCount} enrolled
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
                        Curriculum Outline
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
                        <span>{isOpen ? 'Hide Lessons' : 'Open Course Lessons'}</span>
                      </button>

                      {isCreator && (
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
                          <span>{t.coursesAddLessonBtn}</span>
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

                  {isCreator && addingLessonCourseId === course.courseId && (
                    <form
                      onSubmit={(e) => void handleAddLesson(e, course)}
                      className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3 space-y-2.5"
                    >
                      <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                        Add New Lesson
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
                      <input
                        type="url"
                        value={newLessonVideoUrl}
                        onChange={(e) => setNewLessonVideoUrl(e.target.value)}
                        placeholder="Optional video link (https://...)"
                        className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                      />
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
                        disabled={savingLesson}
                        className="min-h-[38px] px-4 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {savingLesson ? 'Saving...' : 'Save Lesson'}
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
                        lessons.map((lesson) => (
                          <div
                            key={lesson.lessonId}
                            className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-xs text-slate-900 dark:text-white">
                                {lesson.orderIndex}. {lesson.title}
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {lesson.durationLabel}
                              </span>
                            </div>
                            <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                              {lesson.content}
                            </p>
                            {lesson.videoUrl && /^https?:\/\//i.test(lesson.videoUrl) && (
                              <a
                                href={lesson.videoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline pt-1"
                              >
                                <span>Watch Lesson Video</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        ))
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
                Course Title
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Digital Marketing Mastery in Hausa"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Enrollment Price (NGN, min ₦100)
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
              Category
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
              Course Overview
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
              Lesson 1 (Locked behind Paywall)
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
            <input
              type="url"
              value={firstLessonVideoUrl}
              onChange={(e) => setFirstLessonVideoUrl(e.target.value)}
              placeholder="Optional Video Link (https://...)"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
            />
            <textarea
              rows={3}
              required
              minLength={10}
              maxLength={6000}
              value={firstLessonContent}
              onChange={(e) => setFirstLessonContent(e.target.value)}
              placeholder="Detailed lesson content (visible only to paid students)..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="submit"
            disabled={creatingCourse}
            className="min-h-[44px] w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-sm px-4 py-2.5 flex items-center justify-center gap-2 cursor-pointer"
          >
            {creatingCourse ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <GraduationCap className="w-4 h-4" />
            )}
            <span>Publish Paid Course</span>
          </button>
        </form>
      )}
    </div>
  );
}
