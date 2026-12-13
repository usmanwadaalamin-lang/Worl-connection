import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isTransientOfflineError,
  OperationType,
  retryOnOffline,
} from './firebase';
import { applyAtomicServicePayment } from './firestoreServices';
import {
  AcademyAccessLevel,
  AcademyAssignmentSubmission,
  AcademyCategory,
  AcademyCourseItem,
  AcademyEnrollmentItem,
  AcademyLessonAttachment,
  AcademyLessonComment,
  AcademyLessonItem,
  AcademyLessonOutlineItem,
  AcademyLessonQuizScore,
  AcademyProgressItem,
  AcademyQuizQuestion,
  AcademyQuizQuestionResult,
  UserProfile,
} from '../types/social';

export const BOOTSTRAP_ADMIN_EMAIL = 'usmanwadaalamin@gmail.com';

export function isAcademyAdminUser(params: {
  email?: string | null;
  emailVerified?: boolean;
  profileRole?: string;
}): boolean {
  if (params.profileRole === 'admin') return true;
  if (
    params.email &&
    params.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL &&
    params.emailVerified === true
  ) {
    return true;
  }
  return false;
}

function cleanId(raw: string, prefix: string): string {
  const trimmed = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  if (trimmed.length >= 4) return trimmed;
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function formatTs(val: unknown): { label: string; ms: number } {
  if (val && typeof (val as { toMillis?: unknown }).toMillis === 'function') {
    const ms = (val as { toMillis: () => number }).toMillis();
    return {
      label: new Date(ms).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
      ms,
    };
  }
  return { label: 'Just now', ms: Date.now() };
}

function buildHandle(rawHandle: string | undefined, uid: string): string {
  const clean = (rawHandle || '').trim();
  if (/^@[a-zA-Z0-9_]+$/.test(clean) && clean.length >= 2 && clean.length <= 40) {
    return clean;
  }
  return `@member_${uid.slice(0, 6).replace(/[^a-zA-Z0-9_]/g, '0')}`;
}

function mapOutlineItem(raw: unknown): AcademyLessonOutlineItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.lessonId !== 'string' || typeof r.title !== 'string') return null;
  return {
    lessonId: r.lessonId,
    moduleIndex: Math.max(1, Math.round(Number(r.moduleIndex ?? 1))),
    moduleTitle: String(r.moduleTitle ?? 'Module 1'),
    orderIndex: Math.max(1, Math.round(Number(r.orderIndex ?? 1))),
    title: r.title,
    durationLabel: String(r.durationLabel ?? '15 mins'),
    hasQuiz: Boolean(r.hasQuiz),
    hasAssignment: Boolean(r.hasAssignment),
    isFreePreview: Boolean(r.isFreePreview),
  };
}

function mapAcademyCourse(
  id: string,
  data: Record<string, unknown>,
): AcademyCourseItem {
  const { label, ms } = formatTs(data.createdAt);
  const rawOutline = Array.isArray(data.lessonOutline) ? data.lessonOutline : [];
  const lessonOutline = rawOutline
    .map(mapOutlineItem)
    .filter((x): x is AcademyLessonOutlineItem => x !== null)
    .sort((a, b) =>
      a.moduleIndex !== b.moduleIndex
        ? a.moduleIndex - b.moduleIndex
        : a.orderIndex - b.orderIndex,
    );

  return {
    id,
    courseId: String(data.courseId ?? id),
    instructorId: String(data.instructorId ?? ''),
    instructorName: String(data.instructorName ?? 'Usy FX Instructor'),
    title: String(data.title ?? ''),
    description: String(data.description ?? ''),
    category: (data.category as AcademyCategory) || 'forex',
    accessLevel: (data.accessLevel as AcademyAccessLevel) || 'free',
    priceNgn: Math.max(0, Math.round(Number(data.priceNgn ?? 0))),
    coverImageUrl:
      typeof data.coverImageUrl === 'string' && data.coverImageUrl
        ? data.coverImageUrl
        : undefined,
    modulesCount: Math.max(0, Math.round(Number(data.modulesCount ?? 0))),
    lessonsCount: Math.max(0, Math.round(Number(data.lessonsCount ?? 0))),
    enrolledCount: Math.max(0, Math.round(Number(data.enrolledCount ?? 0))),
    lessonOutline,
    status: data.status === 'draft' ? 'draft' : 'active',
    createdAt: label,
    createdAtMs: ms,
  };
}

function mapAcademyLesson(
  id: string,
  data: Record<string, unknown>,
): AcademyLessonItem {
  const { label, ms } = formatTs(data.createdAt);
  const attachments: AcademyLessonAttachment[] = Array.isArray(data.attachments)
    ? data.attachments
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
        .map((a, idx) => ({
          id: String(a.id ?? `att_${idx}`),
          name: String(a.name ?? 'Attachment'),
          url: String(a.url ?? ''),
          kind: (a.kind === 'pdf' ? 'pdf' : 'image') as 'image' | 'pdf',
        }))
        .filter((a) => Boolean(a.url))
    : [];

  const quizQuestions: AcademyQuizQuestion[] = Array.isArray(data.quizQuestions)
    ? data.quizQuestions
        .filter((q): q is Record<string, unknown> => Boolean(q && typeof q === 'object'))
        .map((q, idx) => ({
          id: String(q.id ?? `q_${idx}`),
          question: String(q.question ?? ''),
          options: Array.isArray(q.options)
            ? q.options.filter((o): o is string => typeof o === 'string')
            : [],
          correctIndex: Math.max(0, Math.round(Number(q.correctIndex ?? 0))),
          explanation:
            typeof q.explanation === 'string' && q.explanation
              ? q.explanation
              : undefined,
        }))
        .filter((q) => Boolean(q.question) && q.options.length >= 2)
    : [];

  return {
    id,
    lessonId: String(data.lessonId ?? id),
    courseId: String(data.courseId ?? ''),
    instructorId: String(data.instructorId ?? ''),
    moduleIndex: Math.max(1, Math.round(Number(data.moduleIndex ?? 1))),
    moduleTitle: String(data.moduleTitle ?? 'Week 1'),
    orderIndex: Math.max(1, Math.round(Number(data.orderIndex ?? 1))),
    title: String(data.title ?? ''),
    notes: String(data.notes ?? ''),
    videoUrl:
      typeof data.videoUrl === 'string' && data.videoUrl ? data.videoUrl : undefined,
    durationLabel: String(data.durationLabel ?? '15 mins'),
    isFreePreview: Boolean(data.isFreePreview),
    attachments,
    quizQuestions,
    passingScorePct: Math.min(
      100,
      Math.max(0, Math.round(Number(data.passingScorePct ?? 70))),
    ),
    assignmentPrompt:
      typeof data.assignmentPrompt === 'string' && data.assignmentPrompt
        ? data.assignmentPrompt
        : undefined,
    createdAt: label,
    createdAtMs: ms,
  };
}

// ============================================================================
// SUBSCRIPTIONS
// ============================================================================

export function subscribeAcademyCourses(
  isAdmin: boolean,
  onUpdate: (courses: AcademyCourseItem[]) => void,
): () => void {
  const q = isAdmin
    ? query(collection(db, 'academyCourses'), limit(40))
    : query(
        collection(db, 'academyCourses'),
        where('status', '==', 'active'),
        limit(40),
      );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapAcademyCourse(d.id, d.data()))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(items);
    },
    (err) => {
      if (isTransientOfflineError(err)) return;
      handleFirestoreError(err, OperationType.LIST, 'academyCourses');
    },
  );
}

export function subscribeUserAcademyEnrollments(
  userId: string,
  onUpdate: (enrollments: Record<string, AcademyEnrollmentItem>) => void,
): () => void {
  if (!userId) {
    onUpdate({});
    return () => {};
  }
  const q = query(
    collection(db, 'academyEnrollments'),
    where('userId', '==', userId),
    limit(60),
  );
  return onSnapshot(
    q,
    (snap) => {
      const next: Record<string, AcademyEnrollmentItem> = {};
      snap.docs.forEach((d) => {
        const data = d.data();
        const { label, ms } = formatTs(data.createdAt);
        const courseId = String(data.courseId ?? '');
        if (!courseId || data.status !== 'active') return;
        next[courseId] = {
          id: d.id,
          enrollmentId: String(data.enrollmentId ?? d.id),
          courseId,
          courseTitle: String(data.courseTitle ?? ''),
          userId: String(data.userId ?? userId),
          userName: String(data.userName ?? 'Student'),
          accessType:
            (data.accessType as AcademyEnrollmentItem['accessType']) || 'free',
          status: data.status === 'revoked' ? 'revoked' : 'active',
          paymentMethod:
            (data.paymentMethod as AcademyEnrollmentItem['paymentMethod']) ||
            'free',
          paymentRef:
            typeof data.paymentRef === 'string' ? data.paymentRef : undefined,
          grossAmountNgn: Math.round(Number(data.grossAmountNgn ?? 0)),
          grantedBy: String(data.grantedBy ?? ''),
          createdAt: label,
          createdAtMs: ms,
        };
      });
      onUpdate(next);
    },
    (err) => {
      if (isTransientOfflineError(err)) return;
      handleFirestoreError(err, OperationType.LIST, 'academyEnrollments');
    },
  );
}

function mapAcademyProgressDoc(
  id: string,
  data: Record<string, unknown>,
  fallbackUserId = '',
): AcademyProgressItem | null {
  const courseId = String(data.courseId ?? '');
  if (!courseId) return null;
  const { label: certDate, ms: certMs } = data.certificateIssuedAt
    ? formatTs(data.certificateIssuedAt)
    : { label: undefined, ms: undefined };
  const { ms: updatedMs } = formatTs(data.updatedAt);

  const rawScores =
    data.quizScores && typeof data.quizScores === 'object'
      ? (data.quizScores as Record<string, unknown>)
      : {};
  const quizScores: Record<string, AcademyLessonQuizScore> = {};
  for (const [k, v] of Object.entries(rawScores)) {
    if (v && typeof v === 'object') {
      const sv = v as Record<string, unknown>;
      const rawSelected =
        sv.selectedAnswers && typeof sv.selectedAnswers === 'object'
          ? (sv.selectedAnswers as Record<string, unknown>)
          : undefined;
      const selectedAnswers: Record<string, number> | undefined = rawSelected
        ? Object.fromEntries(
            Object.entries(rawSelected)
              .filter(([, val]) => typeof val === 'number' && Number.isFinite(val))
              .map(([qk, qv]) => [qk, Math.round(Number(qv))]),
          )
        : undefined;

      const questionResults: AcademyQuizQuestionResult[] | undefined = Array.isArray(
        sv.questionResults,
      )
        ? sv.questionResults
            .filter((item): item is Record<string, unknown> =>
              Boolean(item && typeof item === 'object'),
            )
            .map((item) => ({
              questionId: String(item.questionId ?? ''),
              questionText: String(item.questionText ?? ''),
              selectedIndex: Math.round(Number(item.selectedIndex ?? -1)),
              selectedOption: String(item.selectedOption ?? ''),
              correctIndex: Math.round(Number(item.correctIndex ?? 0)),
              correctOption: String(item.correctOption ?? ''),
              isCorrect: Boolean(item.isCorrect),
            }))
            .filter((item) => Boolean(item.questionId))
        : undefined;

      quizScores[k] = {
        scorePct: Math.round(Number(sv.scorePct ?? 0)),
        correctCount: Math.round(Number(sv.correctCount ?? 0)),
        totalQuestions: Math.round(Number(sv.totalQuestions ?? 0)),
        passed: Boolean(sv.passed),
        updatedAtMs: Math.round(Number(sv.updatedAtMs ?? Date.now())),
        ...(typeof sv.attemptsCount === 'number'
          ? { attemptsCount: Math.max(1, Math.round(sv.attemptsCount)) }
          : {}),
        ...(typeof sv.sentToInstructorAtMs === 'number'
          ? { sentToInstructorAtMs: Math.round(sv.sentToInstructorAtMs) }
          : {}),
        ...(selectedAnswers ? { selectedAnswers } : {}),
        ...(questionResults ? { questionResults } : {}),
      };
    }
  }

  return {
    id,
    progressId: String(data.progressId ?? id),
    courseId,
    userId: String(data.userId ?? fallbackUserId),
    studentName: String(data.studentName ?? 'Student'),
    completedLessonIds: Array.isArray(data.completedLessonIds)
      ? data.completedLessonIds.filter((x): x is string => typeof x === 'string')
      : [],
    quizScores,
    passedQuizLessonIds: Array.isArray(data.passedQuizLessonIds)
      ? data.passedQuizLessonIds.filter((x): x is string => typeof x === 'string')
      : [],
    completionPercent: Math.min(
      100,
      Math.max(0, Math.round(Number(data.completionPercent ?? 0))),
    ),
    certificateId:
      typeof data.certificateId === 'string' && data.certificateId
        ? data.certificateId
        : undefined,
    certificateIssuedAt: certDate,
    certificateIssuedAtMs: certMs,
    updatedAtMs: updatedMs,
  };
}

export function subscribeUserAcademyProgress(
  userId: string,
  onUpdate: (progressMap: Record<string, AcademyProgressItem>) => void,
): () => void {
  if (!userId) {
    onUpdate({});
    return () => {};
  }
  const q = query(
    collection(db, 'academyProgress'),
    where('userId', '==', userId),
    limit(60),
  );
  return onSnapshot(
    q,
    (snap) => {
      const next: Record<string, AcademyProgressItem> = {};
      snap.docs.forEach((d) => {
        const mapped = mapAcademyProgressDoc(d.id, d.data(), userId);
        if (mapped) {
          next[mapped.courseId] = mapped;
        }
      });
      onUpdate(next);
    },
    (err) => {
      if (isTransientOfflineError(err)) return;
      handleFirestoreError(err, OperationType.LIST, 'academyProgress');
    },
  );
}

export function subscribeAdminCourseQuizProgress(
  courseId: string,
  isAdmin: boolean,
  onUpdate: (items: AcademyProgressItem[]) => void,
): () => void {
  if (!courseId || !isAdmin) {
    onUpdate([]);
    return () => {};
  }
  const q = query(
    collection(db, 'academyProgress'),
    where('courseId', '==', courseId),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapAcademyProgressDoc(d.id, d.data()))
        .filter((item): item is AcademyProgressItem => item !== null)
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onUpdate(list);
    },
    (err) => {
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied' || isTransientOfflineError(err)) {
        if (code === 'permission-denied') onUpdate([]);
        return;
      }
      handleFirestoreError(err, OperationType.LIST, 'academyProgress');
    },
  );
}

export async function fetchAcademyLessonsForCourse(params: {
  course: AcademyCourseItem;
  hasCourseAccess: boolean;
}): Promise<AcademyLessonItem[]> {
  const { course, hasCourseAccess } = params;
  const targets = course.lessonOutline.filter(
    (item) => hasCourseAccess || item.isFreePreview,
  );
  if (targets.length === 0) return [];

  await auth.authStateReady().catch(() => undefined);
  if (!auth.currentUser) return [];

  const lessonsColPath = `academyCourses/${course.courseId}/lessons`;
  try {
    const q = hasCourseAccess
      ? query(
          collection(db, 'academyCourses', course.courseId, 'lessons'),
          where('courseId', '==', course.courseId),
          limit(100),
        )
      : query(
          collection(db, 'academyCourses', course.courseId, 'lessons'),
          where('courseId', '==', course.courseId),
          where('isFreePreview', '==', true),
          limit(100),
        );
    const snap = await retryOnOffline(() => getDocs(q), 3);
    const list = snap.docs
      .map((d) => mapAcademyLesson(d.id, d.data()))
      .filter((l) => hasCourseAccess || l.isFreePreview)
      .sort((a, b) =>
        a.moduleIndex !== b.moduleIndex
          ? a.moduleIndex - b.moduleIndex
          : a.orderIndex - b.orderIndex,
      );
    if (list.length > 0 || targets.length === 0) {
      return list;
    }
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (isTransientOfflineError(err)) {
      throw new Error('OFFLINE_TRANSIENT: Could not load lessons while offline.');
    }
    if (code !== 'permission-denied') {
      handleFirestoreError(err, OperationType.LIST, lessonsColPath);
    }
    // Fall through to per-lesson getDoc fallback if list query was denied.
  }

  const results = await Promise.all(
    targets.map(async (item) => {
      const path = `academyCourses/${course.courseId}/lessons/${item.lessonId}`;
      try {
        const snap = await retryOnOffline(
          () => getDoc(doc(db, 'academyCourses', course.courseId, 'lessons', item.lessonId)),
          3,
        );
        if (!snap.exists()) return null;
        return mapAcademyLesson(snap.id, snap.data());
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code === 'permission-denied') return null;
        if (isTransientOfflineError(err)) {
          throw new Error('OFFLINE_TRANSIENT: Could not load lessons while offline.');
        }
        handleFirestoreError(err, OperationType.GET, path);
      }
    }),
  );

  return results
    .filter((x): x is AcademyLessonItem => x !== null)
    .sort((a, b) =>
      a.moduleIndex !== b.moduleIndex
        ? a.moduleIndex - b.moduleIndex
        : a.orderIndex - b.orderIndex,
    );
}

export function subscribeAcademyLessonsForCourse(params: {
  course: AcademyCourseItem;
  hasCourseAccess: boolean;
  onUpdate: (lessons: AcademyLessonItem[]) => void;
  onError?: (err: unknown) => void;
}): () => void {
  const { course, hasCourseAccess, onUpdate, onError } = params;
  const targets = course.lessonOutline.filter(
    (item) => hasCourseAccess || item.isFreePreview,
  );
  if (targets.length === 0 || !auth.currentUser) {
    onUpdate([]);
    return () => {};
  }

  let unmounted = false;
  const q = hasCourseAccess
    ? query(
        collection(db, 'academyCourses', course.courseId, 'lessons'),
        where('courseId', '==', course.courseId),
        limit(100),
      )
    : query(
        collection(db, 'academyCourses', course.courseId, 'lessons'),
        where('courseId', '==', course.courseId),
        where('isFreePreview', '==', true),
        limit(100),
      );

  const unsub = onSnapshot(
    q,
    (snap) => {
      if (unmounted) return;
      const list = snap.docs
        .map((d) => mapAcademyLesson(d.id, d.data()))
        .filter((l) => hasCourseAccess || l.isFreePreview)
        .sort((a, b) =>
          a.moduleIndex !== b.moduleIndex
            ? a.moduleIndex - b.moduleIndex
            : a.orderIndex - b.orderIndex,
        );
      onUpdate(list);
    },
    (err) => {
      if (unmounted) return;
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied') {
        void fetchAcademyLessonsForCourse({ course, hasCourseAccess })
          .then((fallback) => {
            if (!unmounted) onUpdate(fallback);
          })
          .catch((fallbackErr) => {
            if (!unmounted) onError?.(fallbackErr);
          });
        return;
      }
      if (isTransientOfflineError(err)) {
        onError?.(err);
        return;
      }
      onError?.(err);
      handleFirestoreError(
        err,
        OperationType.LIST,
        `academyCourses/${course.courseId}/lessons`,
      );
    },
  );

  return () => {
    unmounted = true;
    unsub();
  };
}

export function subscribeLessonComments(
  courseId: string,
  lessonId: string,
  enabled: boolean,
  onUpdate: (comments: AcademyLessonComment[]) => void,
): () => void {
  if (!courseId || !lessonId || !enabled) {
    onUpdate([]);
    return () => {};
  }
  const q = query(
    collection(db, 'academyCourses', courseId, 'comments'),
    where('courseId', '==', courseId),
    limit(150),
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: AcademyLessonComment[] = snap.docs
        .map((d) => {
          const data = d.data();
          const { label, ms } = formatTs(data.createdAt);
          return {
            id: d.id,
            commentId: String(data.commentId ?? d.id),
            courseId: String(data.courseId ?? courseId),
            lessonId: String(data.lessonId ?? ''),
            parentCommentId:
              typeof data.parentCommentId === 'string' && data.parentCommentId
                ? data.parentCommentId
                : undefined,
            authorId: String(data.authorId ?? ''),
            authorName: String(data.authorName ?? 'Member'),
            authorHandle: String(data.authorHandle ?? '@member'),
            authorAvatarUrl:
              typeof data.authorAvatarUrl === 'string' && data.authorAvatarUrl
                ? data.authorAvatarUrl
                : undefined,
            isInstructor: Boolean(data.isInstructor),
            text: String(data.text ?? ''),
            createdAt: label,
            createdAtMs: ms,
          };
        })
        .filter((item) => item.lessonId === lessonId);
      items.sort((a, b) => a.createdAtMs - b.createdAtMs);
      onUpdate(items);
    },
    (err) => {
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied' || isTransientOfflineError(err)) {
        if (code === 'permission-denied') onUpdate([]);
        return;
      }
      handleFirestoreError(
        err,
        OperationType.LIST,
        `academyCourses/${courseId}/comments`,
      );
    },
  );
}

export function subscribeLessonSubmissions(params: {
  courseId: string;
  lessonId: string;
  userId: string;
  isAdmin: boolean;
  hasCourseAccess: boolean;
  onUpdate: (submissions: AcademyAssignmentSubmission[]) => void;
  onError?: (err: unknown) => void;
}): () => void {
  const { courseId, lessonId, userId, isAdmin, hasCourseAccess, onUpdate, onError } =
    params;
  if (!courseId || !lessonId || !userId || !hasCourseAccess) {
    onUpdate([]);
    return () => {};
  }
  const q = isAdmin
    ? query(
        collection(db, 'academyCourses', courseId, 'submissions'),
        where('lessonId', '==', lessonId),
        limit(100),
      )
    : query(
        collection(db, 'academyCourses', courseId, 'submissions'),
        where('userId', '==', userId),
        limit(40),
      );

  return onSnapshot(
    q,
    (snap) => {
      const items: AcademyAssignmentSubmission[] = snap.docs
        .map((d) => {
          const data = d.data();
          const { label: createdLabel, ms: createdMs } = formatTs(
            data.createdAt,
          );
          const { label: updatedLabel, ms: updatedMs } = formatTs(
            data.updatedAt,
          );
          return {
            id: d.id,
            submissionId: String(data.submissionId ?? d.id),
            courseId: String(data.courseId ?? courseId),
            lessonId: String(data.lessonId ?? ''),
            userId: String(data.userId ?? ''),
            userName: String(data.userName ?? 'Student'),
            userHandle: String(data.userHandle ?? '@student'),
            answerText: String(data.answerText ?? ''),
            attachmentUrl:
              typeof data.attachmentUrl === 'string' && data.attachmentUrl
                ? data.attachmentUrl
                : undefined,
            attachmentName:
              typeof data.attachmentName === 'string' && data.attachmentName
                ? data.attachmentName
                : undefined,
            status: (data.status === 'graded' ? 'graded' : 'submitted') as
              | 'submitted'
              | 'graded',
            gradeScore:
              typeof data.gradeScore === 'number'
                ? Math.round(data.gradeScore)
                : undefined,
            feedback:
              typeof data.feedback === 'string' && data.feedback
                ? data.feedback
                : undefined,
            gradedBy:
              typeof data.gradedBy === 'string' && data.gradedBy
                ? data.gradedBy
                : undefined,
            createdAt: createdLabel,
            createdAtMs: createdMs,
            updatedAt: updatedLabel,
            updatedAtMs: updatedMs,
          };
        })
        .filter((s) => s.lessonId === lessonId);
      items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onUpdate(items);
    },
    (err) => {
      const code = (err as { code?: string })?.code;
      if (isTransientOfflineError(err)) {
        onError?.(err);
        return;
      }
      if (code === 'permission-denied') {
        onUpdate([]);
        onError?.(err);
        return;
      }
      onError?.(err);
      handleFirestoreError(
        err,
        OperationType.LIST,
        `academyCourses/${courseId}/submissions`,
      );
    },
  );
}

export function subscribeAdminStudentRoster(
  isAdmin: boolean,
  onUpdate: (users: UserProfile[]) => void,
): () => void {
  if (!isAdmin) {
    onUpdate([]);
    return () => {};
  }
  const q = query(
    collection(db, 'users'),
    where('isPublic', '==', true),
    limit(60),
  );
  return onSnapshot(
    q,
    (snap) => {
      const users: UserProfile[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name ?? 'Member'),
          handle: String(data.handle ?? '@member'),
          bio: String(data.bio ?? ''),
          avatarUrl: String(data.avatarUrl ?? ''),
          following: false,
          followersCount: 0,
          followingCount: 0,
          role: data.role === 'admin' ? 'admin' : 'student',
          isVip: Boolean(data.isVip),
        };
      });
      users.sort((a, b) => a.name.localeCompare(b.name));
      onUpdate(users);
    },
    (err) => {
      if (isTransientOfflineError(err)) return;
      handleFirestoreError(err, OperationType.LIST, 'users');
    },
  );
}

// ============================================================================
// ADMIN COURSE, MODULE & LESSON MANAGEMENT
// ============================================================================

export async function saveAcademyCourse(params: {
  courseId?: string;
  instructorId: string;
  instructorName: string;
  title: string;
  description: string;
  category: AcademyCategory;
  accessLevel: AcademyAccessLevel;
  priceNgn: number;
  coverImageUrl?: string;
  status: 'active' | 'draft';
}): Promise<string> {
  const isNew = !params.courseId;
  const courseId =
    params.courseId ||
    cleanId(`ACRS_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, 'ACRS');
  const courseRef = doc(db, 'academyCourses', courseId);
  const priceNgn =
    params.accessLevel === 'paid'
      ? Math.min(10000000, Math.max(100, Math.round(params.priceNgn || 1000)))
      : 0;
  const cleanCover = (params.coverImageUrl || '').trim().slice(0, 1024);

  try {
    if (isNew) {
      const payload: Record<string, unknown> = {
        courseId,
        instructorId: params.instructorId,
        instructorName:
          params.instructorName.trim().slice(0, 80) || 'Usy FX Instructor',
        title: params.title.trim().slice(0, 120),
        description: params.description.trim().slice(0, 2000),
        category: params.category,
        accessLevel: params.accessLevel,
        priceNgn,
        modulesCount: 0,
        lessonsCount: 0,
        enrolledCount: 0,
        lessonOutline: [],
        status: params.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanCover && /^https?:\/\//i.test(cleanCover)) {
        payload.coverImageUrl = cleanCover;
      }
      await setDoc(courseRef, payload);
    } else {
      const patch: Record<string, unknown> = {
        title: params.title.trim().slice(0, 120),
        description: params.description.trim().slice(0, 2000),
        category: params.category,
        accessLevel: params.accessLevel,
        priceNgn,
        coverImageUrl:
          cleanCover && /^https?:\/\//i.test(cleanCover) ? cleanCover : '',
        status: params.status,
        updatedAt: serverTimestamp(),
      };
      await updateDoc(courseRef, patch);
    }
    return courseId;
  } catch (err) {
    handleFirestoreError(
      err,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      `academyCourses/${courseId}`,
    );
  }
}

export async function deleteAcademyCourse(courseId: string): Promise<void> {
  try {
    const lessonsSnap = await retryOnOffline(() =>
      getDocs(
        query(collection(db, 'academyCourses', courseId, 'lessons'), limit(100)),
      ),
    );
    const batch = writeBatch(db);
    lessonsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'academyCourses', courseId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `academyCourses/${courseId}`);
  }
}

function buildOutlineStats(outline: AcademyLessonOutlineItem[]) {
  const sorted = [...outline].sort((a, b) =>
    a.moduleIndex !== b.moduleIndex
      ? a.moduleIndex - b.moduleIndex
      : a.orderIndex - b.orderIndex,
  );
  const distinctModules = new Set(sorted.map((item) => item.moduleIndex));
  return {
    lessonOutline: sorted.slice(0, 100),
    modulesCount: distinctModules.size,
    lessonsCount: sorted.length,
  };
}

export async function saveAcademyLesson(params: {
  courseId: string;
  lessonId?: string;
  instructorId: string;
  moduleIndex: number;
  moduleTitle: string;
  orderIndex: number;
  title: string;
  notes: string;
  videoUrl?: string;
  durationLabel: string;
  isFreePreview: boolean;
  attachments: AcademyLessonAttachment[];
  quizQuestions: AcademyQuizQuestion[];
  passingScorePct: number;
  assignmentPrompt?: string;
}): Promise<string> {
  const isNew = !params.lessonId;
  const lessonId =
    params.lessonId ||
    cleanId(`ALSN_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, 'ALSN');
  const courseRef = doc(db, 'academyCourses', params.courseId);
  const lessonRef = doc(
    db,
    'academyCourses',
    params.courseId,
    'lessons',
    lessonId,
  );

  const cleanModuleIdx = Math.min(50, Math.max(1, Math.round(params.moduleIndex)));
  const cleanModuleTitle =
    params.moduleTitle.trim().slice(0, 100) || `Week ${cleanModuleIdx}`;
  const cleanOrderIdx = Math.min(100, Math.max(1, Math.round(params.orderIndex)));
  const cleanTitle = params.title.trim().slice(0, 120);
  const cleanNotes = params.notes.trim().slice(0, 12000);
  const cleanDuration = params.durationLabel.trim().slice(0, 30) || '15 mins';
  const cleanVideoUrl = (params.videoUrl || '').replace(/[\r\n]+/g, '').trim().slice(0, 512);
  if (cleanVideoUrl && !/^https?:\/\//i.test(cleanVideoUrl)) {
    throw new Error('Video URL must start with https:// or http://');
  }
  const cleanAttachments = params.attachments
    .filter((a) => a.url && /^https?:\/\//i.test(a.url))
    .slice(0, 10)
    .map((a, i) => ({
      id: a.id || `att_${i}`,
      name: a.name.trim().slice(0, 100) || 'Attachment',
      url: a.url.trim().slice(0, 1024),
      kind: a.kind === 'pdf' ? 'pdf' : 'image',
    }));

  const cleanQuiz = params.quizQuestions
    .filter((q) => q.question.trim().length > 0 && q.options.filter((o) => o.trim()).length >= 2)
    .slice(0, 25)
    .map((q, i) => {
      const opts = q.options.map((o) => o.trim()).filter(Boolean).slice(0, 6);
      const safeIdx = Math.min(Math.max(0, Math.round(q.correctIndex)), opts.length - 1);
      return {
        id: q.id || `q_${i}`,
        question: q.question.trim().slice(0, 400),
        options: opts,
        correctIndex: safeIdx,
        ...(q.explanation?.trim()
          ? { explanation: q.explanation.trim().slice(0, 500) }
          : {}),
      };
    });

  const cleanAssignment = (params.assignmentPrompt || '').trim().slice(0, 2000);
  const cleanPassing = Math.min(100, Math.max(0, Math.round(params.passingScorePct ?? 70)));

  try {
    await runTransaction(db, async (tx) => {
      const courseSnap = await tx.get(courseRef);
      if (!courseSnap.exists()) {
        throw new Error('Course not found.');
      }
      const existingOutline = Array.isArray(courseSnap.data().lessonOutline)
        ? (courseSnap.data().lessonOutline as unknown[])
            .map(mapOutlineItem)
            .filter((x): x is AcademyLessonOutlineItem => x !== null)
        : [];

      const outlineEntry: AcademyLessonOutlineItem = {
        lessonId,
        moduleIndex: cleanModuleIdx,
        moduleTitle: cleanModuleTitle,
        orderIndex: cleanOrderIdx,
        title: cleanTitle,
        durationLabel: cleanDuration,
        hasQuiz: cleanQuiz.length > 0,
        hasAssignment: cleanAssignment.length > 0,
        isFreePreview: Boolean(params.isFreePreview),
      };

      const filteredOutline = existingOutline.filter(
        (item) => item.lessonId !== lessonId,
      );
      filteredOutline.push(outlineEntry);
      const { lessonOutline, modulesCount, lessonsCount } =
        buildOutlineStats(filteredOutline);

      if (isNew) {
        const lessonPayload: Record<string, unknown> = {
          lessonId,
          courseId: params.courseId,
          instructorId: params.instructorId,
          moduleIndex: cleanModuleIdx,
          moduleTitle: cleanModuleTitle,
          orderIndex: cleanOrderIdx,
          title: cleanTitle,
          notes: cleanNotes,
          videoUrl: cleanVideoUrl,
          durationLabel: cleanDuration,
          isFreePreview: Boolean(params.isFreePreview),
          attachments: cleanAttachments,
          quizQuestions: cleanQuiz,
          passingScorePct: cleanPassing,
          assignmentPrompt: cleanAssignment,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        tx.set(lessonRef, lessonPayload);
      } else {
        tx.update(lessonRef, {
          moduleIndex: cleanModuleIdx,
          moduleTitle: cleanModuleTitle,
          orderIndex: cleanOrderIdx,
          title: cleanTitle,
          notes: cleanNotes,
          videoUrl: cleanVideoUrl,
          durationLabel: cleanDuration,
          isFreePreview: Boolean(params.isFreePreview),
          attachments: cleanAttachments,
          quizQuestions: cleanQuiz,
          passingScorePct: cleanPassing,
          assignmentPrompt: cleanAssignment,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(courseRef, {
        lessonOutline,
        modulesCount,
        lessonsCount,
        updatedAt: serverTimestamp(),
      });
    });

    return lessonId;
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `academyCourses/${params.courseId}/lessons/${lessonId}`,
    );
  }
}

export async function deleteAcademyLesson(
  courseId: string,
  lessonId: string,
): Promise<void> {
  const courseRef = doc(db, 'academyCourses', courseId);
  const lessonRef = doc(db, 'academyCourses', courseId, 'lessons', lessonId);
  try {
    await runTransaction(db, async (tx) => {
      const courseSnap = await tx.get(courseRef);
      if (!courseSnap.exists()) return;
      const existingOutline = Array.isArray(courseSnap.data().lessonOutline)
        ? (courseSnap.data().lessonOutline as unknown[])
            .map(mapOutlineItem)
            .filter((x): x is AcademyLessonOutlineItem => x !== null)
        : [];
      const remaining = existingOutline.filter((x) => x.lessonId !== lessonId);
      const { lessonOutline, modulesCount, lessonsCount } =
        buildOutlineStats(remaining);
      tx.delete(lessonRef);
      tx.update(courseRef, {
        lessonOutline,
        modulesCount,
        lessonsCount,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `academyCourses/${courseId}/lessons/${lessonId}`,
    );
  }
}

export async function adminSetUserRoleAndVip(params: {
  targetUid: string;
  role: 'admin' | 'student';
  isVip: boolean;
}): Promise<void> {
  const path = `users/${params.targetUid}`;
  try {
    await updateDoc(doc(db, 'users', params.targetUid), {
      role: params.role,
      isVip: params.isVip,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminGrantCourseEnrollment(params: {
  course: AcademyCourseItem;
  studentId: string;
  studentName: string;
  adminUid: string;
}): Promise<void> {
  const enrollmentId = `${params.course.courseId}_${params.studentId}`;
  const ref = doc(db, 'academyEnrollments', enrollmentId);
  try {
    await setDoc(ref, {
      enrollmentId,
      courseId: params.course.courseId,
      courseTitle: params.course.title.slice(0, 120),
      userId: params.studentId,
      userName: params.studentName.trim().slice(0, 80) || 'Student',
      accessType: 'admin_granted',
      status: 'active',
      paymentMethod: 'admin',
      paymentRef: `ADM_${Date.now()}`,
      grossAmountNgn: 0,
      grantedBy: params.adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `academyEnrollments/${enrollmentId}`,
    );
  }
}

export async function adminGradeSubmission(params: {
  courseId: string;
  submissionId: string;
  graderUid: string;
  gradeScore: number;
  feedback: string;
}): Promise<void> {
  const path = `academyCourses/${params.courseId}/submissions/${params.submissionId}`;
  try {
    await updateDoc(
      doc(
        db,
        'academyCourses',
        params.courseId,
        'submissions',
        params.submissionId,
      ),
      {
        status: 'graded',
        gradeScore: Math.min(100, Math.max(0, Math.round(params.gradeScore))),
        feedback: params.feedback.trim().slice(0, 2000),
        gradedBy: params.graderUid,
        updatedAt: serverTimestamp(),
      },
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminCreateStarterForexCurriculum(params: {
  instructorId: string;
  instructorName: string;
}): Promise<string> {
  const courseId = cleanId(`ACRS_USYFX_${Date.now()}`, 'ACRS');
  const l1Id = cleanId(`ALSN_${Date.now()}_1`, 'ALSN');
  const l2Id = cleanId(`ALSN_${Date.now()}_2`, 'ALSN');
  const l3Id = cleanId(`ALSN_${Date.now()}_3`, 'ALSN');

  const outline: AcademyLessonOutlineItem[] = [
    {
      lessonId: l1Id,
      moduleIndex: 1,
      moduleTitle: 'Week 1: Market Structure & Sessions',
      orderIndex: 1,
      title: 'Forex Sessions, Liquidity & Market Structure',
      durationLabel: '14 mins',
      hasQuiz: true,
      hasAssignment: false,
      isFreePreview: true,
    },
    {
      lessonId: l2Id,
      moduleIndex: 1,
      moduleTitle: 'Week 1: Market Structure & Sessions',
      orderIndex: 2,
      title: 'Support, Resistance & Institutional Zones',
      durationLabel: '18 mins',
      hasQuiz: true,
      hasAssignment: true,
      isFreePreview: false,
    },
    {
      lessonId: l3Id,
      moduleIndex: 2,
      moduleTitle: 'Week 2: Risk Management & Psychology',
      orderIndex: 1,
      title: 'Position Sizing, 1% Risk Rule & Trading Plan',
      durationLabel: '16 mins',
      hasQuiz: true,
      hasAssignment: true,
      isFreePreview: false,
    },
  ];

  const batch = writeBatch(db);
  batch.set(doc(db, 'academyCourses', courseId), {
    courseId,
    instructorId: params.instructorId,
    instructorName:
      params.instructorName.trim().slice(0, 80) || 'Usy FX Academy',
    title: 'Usy FX Academy: Forex Foundations & Price Action',
    description:
      'Step-by-step mastery of London/New York session liquidity, market structure breaks, risk-to-reward execution, and trading psychology.',
    category: 'forex',
    accessLevel: 'free',
    priceNgn: 0,
    modulesCount: 2,
    lessonsCount: 3,
    enrolledCount: 0,
    lessonOutline: outline,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'academyCourses', courseId, 'lessons', l1Id), {
    lessonId: l1Id,
    courseId,
    instructorId: params.instructorId,
    moduleIndex: 1,
    moduleTitle: 'Week 1: Market Structure & Sessions',
    orderIndex: 1,
    title: 'Forex Sessions, Liquidity & Market Structure',
    notes:
      'Key Objectives:\n1. Identify Higher Highs (HH) and Higher Lows (HL) in bullish trends.\n2. Trade during high-volume London (08:00 WAT) and New York (13:00 WAT) overlaps.\n3. Wait for Break of Structure (BOS) before entering pullbacks.',
    videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    durationLabel: '14 mins',
    isFreePreview: true,
    attachments: [],
    quizQuestions: [
      {
        id: 'q1',
        question: 'Which trading overlap typically brings the highest EUR/USD liquidity?',
        options: [
          'Sydney & Tokyo',
          'London & New York',
          'Tokyo & Sydney close',
          'Weekend OTC',
        ],
        correctIndex: 1,
        explanation:
          'London and New York overlap (13:00–17:00 WAT) handles the largest institutional FX volume.',
      },
      {
        id: 'q2',
        question: 'What defines an intact bullish market structure?',
        options: [
          'Lower Highs and Lower Lows',
          'Equal highs with zero volume',
          'Higher Highs and Higher Lows',
          'Flat consolidation',
        ],
        correctIndex: 2,
        explanation: 'A bullish trend prints successive Higher Highs and Higher Lows.',
      },
    ],
    passingScorePct: 70,
    assignmentPrompt: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'academyCourses', courseId, 'lessons', l2Id), {
    lessonId: l2Id,
    courseId,
    instructorId: params.instructorId,
    moduleIndex: 1,
    moduleTitle: 'Week 1: Market Structure & Sessions',
    orderIndex: 2,
    title: 'Support, Resistance & Institutional Zones',
    notes:
      'Price moves from liquidity pool to liquidity pool.\n\nChecklist before execution:\n- Mark weekly & daily key levels first\n- Watch for rejection wicks or engulfing closes at the level\n- Never chase extended candles far from structure.',
    videoUrl: '',
    durationLabel: '18 mins',
    isFreePreview: false,
    attachments: [],
    quizQuestions: [
      {
        id: 'q1',
        question: 'Which timeframe should you check first when mapping major Support & Resistance?',
        options: ['1-Minute', 'Daily / 4-Hour', '5-Second', '15-Minute only'],
        correctIndex: 1,
      },
    ],
    passingScorePct: 70,
    assignmentPrompt:
      'Upload or describe 1 clean Daily/H4 support-to-resistance flip on EUR/USD or XAU/USD and explain where your invalidation (Stop Loss) sits.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'academyCourses', courseId, 'lessons', l3Id), {
    lessonId: l3Id,
    courseId,
    instructorId: params.instructorId,
    moduleIndex: 2,
    moduleTitle: 'Week 2: Risk Management & Psychology',
    orderIndex: 1,
    title: 'Position Sizing, 1% Risk Rule & Trading Plan',
    notes:
      'Lot Size Formula:\nRisk Amount ($) = Account Balance × Risk %\nLot Size = Risk Amount ÷ (Stop Loss Pips × Pip Value).\n\nProtecting capital ensures you survive losing streaks and let 1:3 R:R winners compound.',
    videoUrl: '',
    durationLabel: '16 mins',
    isFreePreview: false,
    attachments: [],
    quizQuestions: [
      {
        id: 'q1',
        question: 'On a $1,000 account risking 1% per trade, what is your maximum loss per setup?',
        options: ['$100', '$50', '$10', '$1'],
        correctIndex: 2,
        explanation: '1% of $1,000 is $10 maximum risk per trade.',
      },
    ],
    passingScorePct: 70,
    assignmentPrompt:
      'Calculate the lot size for a $2,000 account risking 1% with a 20-pip Stop Loss on EUR/USD ($10/pip per standard lot). Show your steps.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return courseId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `academyCourses/${courseId}`);
  }
}

// ============================================================================
// STUDENT ENROLLMENT, QUIZ / PROGRESS & CERTIFICATE
// ============================================================================

export async function enrollInAcademyCourse(params: {
  course: AcademyCourseItem;
  userId: string;
  userName: string;
  isUserVip: boolean;
  paymentMethod?: 'wallet' | 'paystack';
  paystackReference?: string;
}): Promise<void> {
  const { course, userId, userName, isUserVip } = params;
  const enrollmentId = `${course.courseId}_${userId}`;
  const enrollmentRef = doc(db, 'academyEnrollments', enrollmentId);
  const courseRef = doc(db, 'academyCourses', course.courseId);

  try {
    await runTransaction(db, async (tx) => {
      const [courseSnap, enrollSnap] = await Promise.all([
        tx.get(courseRef),
        tx.get(enrollmentRef),
      ]);
      if (!courseSnap.exists()) throw new Error('Course not found.');
      if (enrollSnap.exists()) return;

      const cData = courseSnap.data();
      const accessLevel = String(cData.accessLevel || 'free');
      const prevEnrolled = Math.max(0, Math.round(Number(cData.enrolledCount ?? 0)));

      let accessType: AcademyEnrollmentItem['accessType'] = 'free';
      let paymentMethod: AcademyEnrollmentItem['paymentMethod'] = 'free';
      let paymentRef = `FREE_${Date.now()}`;
      let grossAmountNgn = 0;

      if (accessLevel === 'free') {
        accessType = 'free';
        paymentMethod = 'free';
      } else if (isUserVip) {
        accessType = 'vip';
        paymentMethod = 'vip';
        paymentRef = `VIP_${Date.now()}`;
      } else if (accessLevel === 'paid') {
        if (!params.paymentMethod) {
          throw new Error('Choose Wallet or Paystack to unlock this course.');
        }
        const priceNgn = Math.max(100, Math.round(Number(cData.priceNgn ?? 100)));
        paymentRef = await applyAtomicServicePayment({
          tx,
          userId,
          serviceKey: 'course',
          targetId: course.courseId,
          amountNgn: priceNgn,
          paymentMethod: params.paymentMethod,
          paystackReference: params.paystackReference,
          planName: `Usy FX Academy: ${course.title}`,
        });
        accessType = 'paid';
        paymentMethod = params.paymentMethod;
        grossAmountNgn = priceNgn;
      } else {
        throw new Error('VIP Academy membership is required to unlock this course.');
      }

      tx.set(enrollmentRef, {
        enrollmentId,
        courseId: course.courseId,
        courseTitle: course.title.slice(0, 120),
        userId,
        userName: userName.trim().slice(0, 80) || 'Student',
        accessType,
        status: 'active',
        paymentMethod,
        paymentRef,
        grossAmountNgn,
        grantedBy: userId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(courseRef, {
        enrolledCount: prevEnrolled + 1,
      });
    });
  } catch (err) {
    if (err instanceof Error && /wallet|VIP|unlock|Paystack/i.test(err.message)) {
      throw err;
    }
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `academyEnrollments/${enrollmentId}`,
    );
  }
}

function computeProgressMetrics(params: {
  course: AcademyCourseItem;
  completedLessonIds: string[];
  passedQuizLessonIds: string[];
}): { completionPercent: number; isComplete: boolean } {
  const validLessonIds = new Set(params.course.lessonOutline.map((l) => l.lessonId));
  const quizLessonIds = new Set(
    params.course.lessonOutline.filter((l) => l.hasQuiz).map((l) => l.lessonId),
  );

  const completedCount = params.completedLessonIds.filter((id) =>
    validLessonIds.has(id),
  ).length;
  const passedQuizzesCount = params.passedQuizLessonIds.filter((id) =>
    quizLessonIds.has(id),
  ).length;

  const totalUnits = validLessonIds.size + quizLessonIds.size;
  if (totalUnits === 0) {
    return { completionPercent: 0, isComplete: false };
  }
  const doneUnits = completedCount + passedQuizzesCount;
  const pct = Math.min(100, Math.round((doneUnits / totalUnits) * 100));
  const isComplete =
    validLessonIds.size > 0 &&
    completedCount === validLessonIds.size &&
    passedQuizzesCount === quizLessonIds.size;

  return { completionPercent: isComplete ? 100 : Math.min(99, pct), isComplete };
}

function makeCertificateSerial(courseId: string, userId: string): string {
  const year = new Date().getFullYear();
  const cSlug = courseId.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase();
  const uSlug = userId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase();
  return `USYFX-${year}-${cSlug}${uSlug}`;
}

export async function toggleLessonCompletion(params: {
  course: AcademyCourseItem;
  lessonId: string;
  userId: string;
  studentName: string;
  existingProgress?: AcademyProgressItem;
}): Promise<void> {
  const progressId = `${params.course.courseId}_${params.userId}`;
  const ref = doc(db, 'academyProgress', progressId);

  const prevCompleted = new Set(
    params.existingProgress?.completedLessonIds || [],
  );
  if (prevCompleted.has(params.lessonId)) {
    prevCompleted.delete(params.lessonId);
  } else {
    prevCompleted.add(params.lessonId);
  }

  const completedLessonIds = Array.from(prevCompleted).slice(0, 100);
  const passedQuizLessonIds =
    params.existingProgress?.passedQuizLessonIds || [];
  const quizScores = params.existingProgress?.quizScores || {};

  const { completionPercent, isComplete } = computeProgressMetrics({
    course: params.course,
    completedLessonIds,
    passedQuizLessonIds,
  });

  const existingCertId = params.existingProgress?.certificateId;
  const certId =
    existingCertId ||
    (isComplete
      ? makeCertificateSerial(params.course.courseId, params.userId)
      : undefined);

  try {
    if (!params.existingProgress) {
      const payload: Record<string, unknown> = {
        progressId,
        courseId: params.course.courseId,
        userId: params.userId,
        studentName: params.studentName.trim().slice(0, 80) || 'Student',
        completedLessonIds,
        quizScores,
        passedQuizLessonIds,
        completionPercent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (certId) {
        payload.certificateId = certId;
        payload.certificateIssuedAt = serverTimestamp();
      }
      await setDoc(ref, payload);
    } else {
      const patch: Record<string, unknown> = {
        studentName: params.studentName.trim().slice(0, 80) || 'Student',
        completedLessonIds,
        quizScores,
        passedQuizLessonIds,
        completionPercent,
        updatedAt: serverTimestamp(),
      };
      if (certId && !existingCertId) {
        patch.certificateId = certId;
        patch.certificateIssuedAt = serverTimestamp();
      }
      await updateDoc(ref, patch);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `academyProgress/${progressId}`);
  }
}

export async function submitLessonQuizResult(params: {
  course: AcademyCourseItem;
  lesson: AcademyLessonItem;
  userId: string;
  studentName: string;
  selectedAnswers: Record<string, number>;
  existingProgress?: AcademyProgressItem;
}): Promise<AcademyLessonQuizScore> {
  const { course, lesson, userId, studentName, selectedAnswers, existingProgress } =
    params;
  const total = lesson.quizQuestions.length;
  let correct = 0;
  const cleanSelectedAnswers: Record<string, number> = {};
  const questionResults: AcademyQuizQuestionResult[] = [];

  for (const q of lesson.quizQuestions) {
    const picked =
      typeof selectedAnswers[q.id] === 'number' && Number.isFinite(selectedAnswers[q.id])
        ? Math.round(selectedAnswers[q.id])
        : -1;
    if (picked >= 0) {
      cleanSelectedAnswers[q.id] = picked;
    }
    const isCorrect = picked === q.correctIndex;
    if (isCorrect) {
      correct += 1;
    }
    questionResults.push({
      questionId: q.id,
      questionText: q.question.slice(0, 220),
      selectedIndex: picked,
      selectedOption: (q.options[picked] ?? 'No answer').slice(0, 140),
      correctIndex: q.correctIndex,
      correctOption: (q.options[q.correctIndex] ?? '').slice(0, 140),
      isCorrect,
    });
  }

  const scorePct = total > 0 ? Math.round((correct / total) * 100) : 100;
  const passed = scorePct >= (lesson.passingScorePct ?? 70);
  const nowMs = Date.now();
  const prevScore = existingProgress?.quizScores?.[lesson.lessonId];

  const scoreEntry: AcademyLessonQuizScore = {
    scorePct,
    correctCount: correct,
    totalQuestions: total,
    passed,
    updatedAtMs: nowMs,
    attemptsCount: (prevScore?.attemptsCount ?? 0) + 1,
    sentToInstructorAtMs: nowMs,
    selectedAnswers: cleanSelectedAnswers,
    questionResults: questionResults.slice(0, 25),
  };

  const progressId = `${course.courseId}_${userId}`;
  const ref = doc(db, 'academyProgress', progressId);

  const completedSet = new Set(existingProgress?.completedLessonIds || []);
  if (passed) {
    completedSet.add(lesson.lessonId);
  }
  const passedSet = new Set(existingProgress?.passedQuizLessonIds || []);
  if (passed) {
    passedSet.add(lesson.lessonId);
  }

  const completedLessonIds = Array.from(completedSet).slice(0, 100);
  const passedQuizLessonIds = Array.from(passedSet).slice(0, 100);
  const quizScores = {
    ...(existingProgress?.quizScores || {}),
    [lesson.lessonId]: scoreEntry,
  };

  const { completionPercent, isComplete } = computeProgressMetrics({
    course,
    completedLessonIds,
    passedQuizLessonIds,
  });

  const existingCertId = existingProgress?.certificateId;
  const certId =
    existingCertId ||
    (isComplete ? makeCertificateSerial(course.courseId, userId) : undefined);

  try {
    if (!existingProgress) {
      const payload: Record<string, unknown> = {
        progressId,
        courseId: course.courseId,
        userId,
        studentName: studentName.trim().slice(0, 80) || 'Student',
        completedLessonIds,
        quizScores,
        passedQuizLessonIds,
        completionPercent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (certId) {
        payload.certificateId = certId;
        payload.certificateIssuedAt = serverTimestamp();
      }
      await setDoc(ref, payload);
    } else {
      const patch: Record<string, unknown> = {
        studentName: studentName.trim().slice(0, 80) || 'Student',
        completedLessonIds,
        quizScores,
        passedQuizLessonIds,
        completionPercent,
        updatedAt: serverTimestamp(),
      };
      if (certId && !existingCertId) {
        patch.certificateId = certId;
        patch.certificateIssuedAt = serverTimestamp();
      }
      await updateDoc(ref, patch);
    }

    // Automatically notify the course instructor with the student's score
    if (course.instructorId && course.instructorId !== userId) {
      try {
        const notifRef = doc(collection(db, 'notifications'));
        const cleanActor =
          studentName.replace(/[\r\n]+/g, ' ').trim().slice(0, 80) || 'Student';
        const cleanMsg =
          `Quiz "${lesson.title.slice(0, 55)}": ${scorePct}% (${correct}/${total}) - ${
            passed ? 'Passed' : 'Failed'
          }`.slice(0, 240);
        await setDoc(notifRef, {
          recipientId: course.instructorId,
          actorId: userId,
          actorName: cleanActor,
          type: 'quiz_result',
          message: cleanMsg,
          read: false,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking: full quiz score & per-question breakdown are already saved in academyProgress.
      }
    }

    return scoreEntry;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `academyProgress/${progressId}`);
  }
}

export async function submitLessonAssignment(params: {
  courseId: string;
  lessonId: string;
  userId: string;
  userName: string;
  userHandle: string;
  answerText: string;
  attachmentUrl?: string;
  attachmentName?: string;
  existingSubmission?: AcademyAssignmentSubmission;
  courseInstructorId?: string;
  lessonTitle?: string;
}): Promise<void> {
  const submissionId = `${params.lessonId}_${params.userId}`;
  const ref = doc(
    db,
    'academyCourses',
    params.courseId,
    'submissions',
    submissionId,
  );
  const cleanAnswer = params.answerText.trim().slice(0, 6000);
  if (!cleanAnswer) {
    throw new Error('Please write your assignment response before submitting.');
  }
  const cleanUrl = (params.attachmentUrl || '').trim().slice(0, 1024);
  if (
    cleanUrl &&
    !/^https:\/\/(firebasestorage\.googleapis\.com|storage\.googleapis\.com|res\.cloudinary\.com\/[a-zA-Z0-9_-]+\/(image|video|raw)\/upload)\//.test(
      cleanUrl,
    )
  ) {
    throw new Error('Invalid attachment URL. Please re-upload your chart or PDF.');
  }
  const cleanName = cleanUrl
    ? (params.attachmentName || '').trim().slice(0, 120) || 'Chart Attachment'
    : '';

  try {
    const existingSnap = await retryOnOffline(() => getDoc(ref), 3);
    if (!existingSnap.exists()) {
      const payload: Record<string, unknown> = {
        submissionId,
        courseId: params.courseId,
        lessonId: params.lessonId,
        userId: params.userId,
        userName: params.userName.trim().slice(0, 80) || 'Student',
        userHandle: buildHandle(params.userHandle, params.userId),
        answerText: cleanAnswer,
        status: 'submitted',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanUrl) {
        payload.attachmentUrl = cleanUrl;
        payload.attachmentName = cleanName;
      }
      await setDoc(ref, payload);
    } else {
      const existingData = existingSnap.data();
      if (existingData.status === 'graded') {
        throw new Error('ALREADY_GRADED');
      }
      await updateDoc(ref, {
        answerText: cleanAnswer,
        attachmentUrl: cleanUrl,
        attachmentName: cleanName,
        updatedAt: serverTimestamp(),
      });
    }

    if (params.courseInstructorId && params.courseInstructorId !== params.userId) {
      try {
        const notifRef = doc(collection(db, 'notifications'));
        const cleanActor =
          params.userName.replace(/[\r\n]+/g, ' ').trim().slice(0, 80) ||
          'Student';
        const titleLabel = (params.lessonTitle || 'Lesson').slice(0, 55);
        await setDoc(notifRef, {
          recipientId: params.courseInstructorId,
          actorId: params.userId,
          actorName: cleanActor,
          type: 'comment',
          message: `Assignment "${titleLabel}" submitted for grading.`.slice(0, 240),
          read: false,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking: assignment is already saved cleanly in submissions.
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'ALREADY_GRADED') {
      throw err;
    }
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `academyCourses/${params.courseId}/submissions/${submissionId}`,
    );
  }
}

// ============================================================================
// LESSON Q&A COMMENTS
// ============================================================================

export async function postLessonComment(params: {
  courseId: string;
  lessonId: string;
  parentCommentId?: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorAvatarUrl?: string;
  isInstructor: boolean;
  text: string;
}): Promise<void> {
  const cleanText = params.text.trim().slice(0, 1500);
  if (!cleanText) return;

  const commentId = cleanId(
    `ACMT_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    'ACMT',
  );
  const ref = doc(db, 'academyCourses', params.courseId, 'comments', commentId);
  const payload: Record<string, unknown> = {
    commentId,
    courseId: params.courseId,
    lessonId: params.lessonId,
    authorId: params.authorId,
    authorName: params.authorName.trim().slice(0, 80) || 'Member',
    authorHandle: buildHandle(params.authorHandle, params.authorId),
    isInstructor: Boolean(params.isInstructor),
    text: cleanText,
    createdAt: serverTimestamp(),
  };
  if (params.parentCommentId) {
    payload.parentCommentId = params.parentCommentId;
  }
  if (
    params.authorAvatarUrl &&
    params.authorAvatarUrl.length <= 160000 &&
    (/^https?:\/\//.test(params.authorAvatarUrl) ||
      /^data:image\/(jpeg|jpg|png|webp);base64,/.test(params.authorAvatarUrl))
  ) {
    payload.authorAvatarUrl = params.authorAvatarUrl;
  }

  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `academyCourses/${params.courseId}/comments/${commentId}`,
    );
  }
}

export async function deleteLessonComment(
  courseId: string,
  commentId: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'academyCourses', courseId, 'comments', commentId));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `academyCourses/${courseId}/comments/${commentId}`,
    );
  }
}
