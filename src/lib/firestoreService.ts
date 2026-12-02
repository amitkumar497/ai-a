import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AvatarPersona,
  BoardType,
  ClassGroup,
  LanguageMode,
  PlanId,
} from './education';

export interface UserProfileDoc {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  role: 'student' | 'admin';
  classGroup: ClassGroup;
  board: BoardType;
  preferredLanguage: LanguageMode;
  avatarPersona: AvatarPersona;
  plan: PlanId;
  lastReceiptId?: string;
  parentalConsent: boolean;
  parentEmail?: string;
  childSafeMode: boolean;
  aiQuestionsUsed: number;
  cameraQuestionsUsed: number;
  completedLessons: number;
  streakDays: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavedQuestionDoc {
  id: string;
  userId: string;
  subject: string;
  classGroup: ClassGroup;
  board: string;
  question: string;
  answer: string;
  source: 'tutor' | 'camera';
  createdAt?: unknown;
}

export interface QuizAttemptDoc {
  id: string;
  userId: string;
  subject: string;
  classGroup: ClassGroup;
  topic: string;
  mode: 'daily' | 'practice';
  score: number;
  totalQuestions: number;
  accuracy: number;
  createdAt?: unknown;
}

export interface LearningHistoryDoc {
  id: string;
  userId: string;
  type: 'lesson' | 'camera' | 'quiz' | 'voice';
  subject: string;
  title: string;
  summary: string;
  createdAt?: unknown;
}

export interface CourseDoc {
  id: string;
  title: string;
  subject: string;
  classGroup: ClassGroup;
  board: string;
  description: string;
  lessonsCount: number;
  isPublished: boolean;
  createdAt?: unknown;
}

export interface AnnouncementDoc {
  id: string;
  title: string;
  body: string;
  audience: 'all' | 'students' | 'premium';
  authorEmail: string;
  createdAt?: unknown;
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return sanitizeId(`${prefix}_${Date.now()}_${rand}`);
}

export async function ensureUserProfile(
  user: User,
  defaults: {
    classGroup: ClassGroup;
    board: BoardType;
    preferredLanguage: LanguageMode;
    avatarPersona: AvatarPersona;
  },
): Promise<UserProfileDoc> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfileDoc;
    }

    const newProfile: UserProfileDoc = {
      uid: user.uid,
      displayName: (user.displayName || 'Student').slice(0, 100),
      email: (user.email || 'student@amiteduai.in').slice(0, 160),
      photoURL: (user.photoURL || '').slice(0, 500),
      role: 'student',
      classGroup: defaults.classGroup,
      board: defaults.board,
      preferredLanguage: defaults.preferredLanguage,
      avatarPersona: defaults.avatarPersona,
      plan: 'free',
      parentalConsent: true,
      parentEmail: '',
      childSafeMode: true,
      aiQuestionsUsed: 0,
      cameraQuestionsUsed: 0,
      completedLessons: 0,
      streakDays: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, newProfile);
    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: Partial<
    Pick<
      UserProfileDoc,
      | 'displayName'
      | 'classGroup'
      | 'board'
      | 'preferredLanguage'
      | 'avatarPersona'
      | 'parentalConsent'
      | 'parentEmail'
      | 'childSafeMode'
    >
  >,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const cleanUpdates: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) cleanUpdates.displayName = updates.displayName.slice(0, 100);
    if (updates.classGroup !== undefined) cleanUpdates.classGroup = updates.classGroup;
    if (updates.board !== undefined) cleanUpdates.board = updates.board;
    if (updates.preferredLanguage !== undefined) cleanUpdates.preferredLanguage = updates.preferredLanguage;
    if (updates.avatarPersona !== undefined) cleanUpdates.avatarPersona = updates.avatarPersona;
    if (updates.parentalConsent !== undefined) cleanUpdates.parentalConsent = Boolean(updates.parentalConsent);
    if (updates.parentEmail !== undefined) cleanUpdates.parentEmail = updates.parentEmail.slice(0, 160);
    if (updates.childSafeMode !== undefined) cleanUpdates.childSafeMode = Boolean(updates.childSafeMode);

    await updateDoc(doc(db, 'users', uid), cleanUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function incrementStudentCounters(
  uid: string,
  counters: {
    aiQuestionsUsed: number;
    cameraQuestionsUsed: number;
    completedLessons: number;
    streakDays: number;
  },
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      aiQuestionsUsed: counters.aiQuestionsUsed,
      cameraQuestionsUsed: counters.cameraQuestionsUsed,
      completedLessons: counters.completedLessons,
      streakDays: counters.streakDays,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function commitVerifiedSubscriptionToFirestore(
  uid: string,
  receipt: {
    id: string;
    planId: 'student' | 'premium' | 'family';
    amountInr: number;
    orderId: string;
    paymentId: string;
  },
): Promise<void> {
  const path = `paymentReceipts/${receipt.id}`;
  try {
    const cleanReceiptId = sanitizeId(receipt.id);
    const batch = writeBatch(db);
    batch.set(doc(db, 'paymentReceipts', cleanReceiptId), {
      id: cleanReceiptId,
      userId: uid,
      planId: receipt.planId,
      amountInr: receipt.amountInr,
      orderId: receipt.orderId.slice(0, 128),
      paymentId: receipt.paymentId.slice(0, 128),
      status: 'verified',
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', uid), {
      plan: receipt.planId,
      lastReceiptId: cleanReceiptId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveQuestionToFirestore(
  uid: string,
  payload: Omit<SavedQuestionDoc, 'id' | 'userId' | 'createdAt'>,
): Promise<SavedQuestionDoc> {
  const id = makeDocId('sq');
  const path = `users/${uid}/savedQuestions/${id}`;
  try {
    const docData = {
      id,
      userId: uid,
      subject: payload.subject.slice(0, 60),
      classGroup: payload.classGroup,
      board: payload.board.slice(0, 40),
      question: payload.question.slice(0, 2000),
      answer: payload.answer.slice(0, 8000),
      source: payload.source,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'savedQuestions', id), docData);
    return docData;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSavedQuestionFromFirestore(uid: string, questionId: string): Promise<void> {
  const path = `users/${uid}/savedQuestions/${questionId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'savedQuestions', questionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveQuizAttemptToFirestore(
  uid: string,
  payload: Omit<QuizAttemptDoc, 'id' | 'userId' | 'createdAt'>,
): Promise<QuizAttemptDoc> {
  const id = makeDocId('qa');
  const path = `users/${uid}/quizAttempts/${id}`;
  try {
    const docData = {
      id,
      userId: uid,
      subject: payload.subject.slice(0, 60),
      classGroup: payload.classGroup,
      topic: payload.topic.slice(0, 160),
      mode: payload.mode,
      score: Math.round(payload.score),
      totalQuestions: Math.round(payload.totalQuestions),
      accuracy: Number(payload.accuracy),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'quizAttempts', id), docData);
    return docData;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addLearningHistoryToFirestore(
  uid: string,
  payload: Omit<LearningHistoryDoc, 'id' | 'userId' | 'createdAt'>,
): Promise<LearningHistoryDoc> {
  const id = makeDocId('lh');
  const path = `users/${uid}/learningHistory/${id}`;
  try {
    const docData = {
      id,
      userId: uid,
      type: payload.type,
      subject: payload.subject.slice(0, 60),
      title: payload.title.slice(0, 200),
      summary: payload.summary.slice(0, 500),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'learningHistory', id), docData);
    return docData;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function logAiUsageToFirestore(
  uid: string,
  feature: 'tutor' | 'camera' | 'quiz' | 'voice',
  subject: string,
  tokensEstimate = 450,
): Promise<void> {
  const id = makeDocId('log');
  const path = `aiUsageLogs/${id}`;
  try {
    await setDoc(doc(db, 'aiUsageLogs', id), {
      id,
      userId: uid,
      feature,
      subject: subject.slice(0, 60),
      tokensEstimate,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchStudentWorkspaceData(uid: string): Promise<{
  savedQuestions: SavedQuestionDoc[];
  quizAttempts: QuizAttemptDoc[];
  history: LearningHistoryDoc[];
}> {
  try {
    const sqQuery = query(
      collection(db, 'users', uid, 'savedQuestions'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    const qaQuery = query(
      collection(db, 'users', uid, 'quizAttempts'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    const lhQuery = query(
      collection(db, 'users', uid, 'learningHistory'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(30),
    );

    const [sqSnap, qaSnap, lhSnap] = await Promise.all([
      getDocs(sqQuery),
      getDocs(qaQuery),
      getDocs(lhQuery),
    ]);

    return {
      savedQuestions: sqSnap.docs.map((d) => d.data() as SavedQuestionDoc),
      quizAttempts: qaSnap.docs.map((d) => d.data() as QuizAttemptDoc),
      history: lhSnap.docs.map((d) => d.data() as LearningHistoryDoc),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}`);
  }
}

export async function fetchPublicCatalogAndAnnouncements(): Promise<{
  courses: CourseDoc[];
  announcements: AnnouncementDoc[];
}> {
  try {
    const coursesSnap = await getDocs(
      query(collection(db, 'courses'), where('isPublished', '==', true), limit(40)),
    );
    const annSnap = await getDocs(
      query(
        collection(db, 'announcements'),
        where('audience', 'in', ['all', 'students', 'premium']),
        limit(20),
      ),
    );
    return {
      courses: coursesSnap.docs.map((d) => d.data() as CourseDoc),
      announcements: annSnap.docs.map((d) => d.data() as AnnouncementDoc),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'courses');
  }
}

// --- Admin Operations ---
export function isAdminUser(user: User | null, profile: UserProfileDoc | null): boolean {
  if (!user) return false;
  return (
    (user.email === ADMIN_EMAIL && user.emailVerified) ||
    profile?.role === 'admin'
  );
}

export async function fetchAdminDashboardData(): Promise<{
  users: UserProfileDoc[];
  courses: CourseDoc[];
  announcements: AnnouncementDoc[];
  usageLogs: { id: string; userId: string; feature: string; subject: string; tokensEstimate: number }[];
}> {
  try {
    const [usersSnap, coursesSnap, annSnap, logsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(100))),
      getDocs(query(collection(db, 'courses'), limit(100))),
      getDocs(query(collection(db, 'announcements'), limit(50))),
      getDocs(query(collection(db, 'aiUsageLogs'), limit(100))),
    ]);

    return {
      users: usersSnap.docs.map((d) => d.data() as UserProfileDoc),
      courses: coursesSnap.docs.map((d) => d.data() as CourseDoc),
      announcements: annSnap.docs.map((d) => d.data() as AnnouncementDoc),
      usageLogs: logsSnap.docs.map(
        (d) =>
          d.data() as {
            id: string;
            userId: string;
            feature: string;
            subject: string;
            tokensEstimate: number;
          },
      ),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_dashboard');
  }
}

export async function adminUpdateUserPlanOrRole(
  targetUid: string,
  updates: { plan?: PlanId; role?: 'student' | 'admin' },
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminCreateCourse(course: Omit<CourseDoc, 'id' | 'createdAt'>): Promise<CourseDoc> {
  const id = makeDocId('course');
  const path = `courses/${id}`;
  try {
    const docData = {
      id,
      title: course.title.slice(0, 160),
      subject: course.subject.slice(0, 60),
      classGroup: course.classGroup,
      board: course.board.slice(0, 40),
      description: course.description.slice(0, 600),
      lessonsCount: Math.max(1, Math.round(course.lessonsCount)),
      isPublished: Boolean(course.isPublished),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'courses', id), docData);
    return docData;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminDeleteCourse(courseId: string): Promise<void> {
  const path = `courses/${courseId}`;
  try {
    await deleteDoc(doc(db, 'courses', courseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminCreateAnnouncement(
  ann: Omit<AnnouncementDoc, 'id' | 'createdAt'>,
): Promise<AnnouncementDoc> {
  const id = makeDocId('ann');
  const path = `announcements/${id}`;
  try {
    const docData = {
      id,
      title: ann.title.slice(0, 160),
      body: ann.body.slice(0, 1000),
      audience: ann.audience,
      authorEmail: ann.authorEmail.slice(0, 160),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'announcements', id), docData);
    return docData;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminDeleteAnnouncement(announcementId: string): Promise<void> {
  const path = `announcements/${announcementId}`;
  try {
    await deleteDoc(doc(db, 'announcements', announcementId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
