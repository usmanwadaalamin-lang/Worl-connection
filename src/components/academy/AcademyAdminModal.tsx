import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  Plus,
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
import { extractYouTubeVideoIdFromUrl } from '../../lib/youtube';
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

  // Access Control state
  const [memberSearch, setMemberSearch] = useState('');
  const [grantCourseId, setGrantCourseId] = useState(
    course?.courseId || allCourses[0]?.courseId || '',
  );
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const detectedYtId = videoUrl
    ? extractYouTubeVideoIdFromUrl(videoUrl)
    : null;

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
        passingScorePct: Number(passingScorePct) || 70,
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

              {/* YouTube Video URL */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  <Video className="w-3.5 h-3.5 text-emerald-600" />
                  YouTube Video URL (Optional, Unlisted/Public)
                </label>
                <input
                  type="url"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                {detectedYtId && (
                  <div className="mt-2">
                    <YouTubeEmbed videoId={detectedYtId} compact />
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
                      Auto-graded immediately; required for 100% completion certificate.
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
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
