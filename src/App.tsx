import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import {
  Camera,
  ClipboardCheck,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  Shield,
} from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { AvatarClassroom } from './components/AvatarClassroom';
import type { TutorMessage } from './components/AvatarClassroom';
import { CameraSolver } from './components/CameraSolver';
import { QuizArena } from './components/QuizArena';
import { StudentDashboard } from './components/StudentDashboard';
import { SubscriptionView } from './components/SubscriptionModal';
import { auth, googleProvider } from './firebase';
import { CLASS_GROUPS, SUBJECTS } from './lib/education';
import type {
  AvatarPersona,
  BoardType,
  ClassGroup,
  LanguageMode,
  PlanId,
} from './lib/education';
import {
  addLearningHistoryToFirestore,
  commitVerifiedSubscriptionToFirestore,
  deleteSavedQuestionFromFirestore,
  ensureUserProfile,
  fetchPublicCatalogAndAnnouncements,
  fetchStudentWorkspaceData,
  incrementStudentCounters,
  isAdminUser,
  logAiUsageToFirestore,
  makeDocId,
  saveQuestionToFirestore,
  saveQuizAttemptToFirestore,
  updateUserPreferences,
} from './lib/firestoreService';
import type {
  AnnouncementDoc,
  CourseDoc,
  LearningHistoryDoc,
  QuizAttemptDoc,
  SavedQuestionDoc,
  UserProfileDoc,
} from './lib/firestoreService';

type ActiveTab = 'home' | 'classroom' | 'camera' | 'quiz' | 'dashboard' | 'plans' | 'admin';

export default function App() {
  const initialTab: ActiveTab =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1'
      ? 'classroom'
      : 'home';

  const [activeTab, setActiveTab] = useState<ActiveTab>(initialTab);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [activeTab]);

  // Auth & Profile State
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Classroom & Learning Settings
  const [classGroup, setClassGroup] = useState<ClassGroup>('9-10');
  const [board, setBoard] = useState<BoardType>('CBSE');
  const [subject, setSubject] = useState<string>('Mathematics');
  const [language, setLanguage] = useState<LanguageMode>('Bilingual');
  const [persona, setPersona] = useState<AvatarPersona>('female');
  const [activePlan, setActivePlan] = useState<PlanId>('free');
  const [childSafeMode, setChildSafeMode] = useState(true);
  const [parentalConsent, setParentalConsent] = useState(true);
  const [parentEmail, setParentEmail] = useState('');

  // Student Workspace Data
  const [savedQuestions, setSavedQuestions] = useState<SavedQuestionDoc[]>([]);
  const [quizAttempts, setQuizAttempts] = useState<QuizAttemptDoc[]>([]);
  const [history, setHistory] = useState<LearningHistoryDoc[]>([]);
  const [courses, setCourses] = useState<CourseDoc[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementDoc[]>([]);

  const adminAccess = isAdminUser(user, profile);

  const loadPublicData = useCallback(async () => {
    try {
      const pub = await fetchPublicCatalogAndAnnouncements();
      setCourses(pub.courses);
      setAnnouncements(pub.announcements);
    } catch {
      // Optional public catalog may be empty initially
    }
  }, []);

  const syncServerSubscription = useCallback(async (uid?: string) => {
    try {
      const url = uid ? `/api/payments/status?userId=${encodeURIComponent(uid)}` : '/api/payments/status';
      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as { planId?: PlanId };
        if (data.planId) {
          setActivePlan(data.planId);
        }
      }
    } catch {
      // ignore offline check
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (firebaseUser) {
        try {
          const prof = await ensureUserProfile(firebaseUser, {
            classGroup,
            board,
            preferredLanguage: language,
            avatarPersona: persona,
          });
          setProfile(prof);
          setClassGroup(prof.classGroup);
          setBoard(prof.board);
          setLanguage(prof.preferredLanguage);
          setPersona(prof.avatarPersona);
          setActivePlan(prof.plan);
          setChildSafeMode(prof.childSafeMode);
          setParentalConsent(prof.parentalConsent);
          setParentEmail(prof.parentEmail || '');

          const workspace = await fetchStudentWorkspaceData(firebaseUser.uid);
          setSavedQuestions(workspace.savedQuestions);
          setQuizAttempts(workspace.quizAttempts);
          setHistory(workspace.history);
          await loadPublicData();
          await syncServerSubscription(firebaseUser.uid);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Unable to load student profile.');
        }
      } else {
        setProfile(null);
        await syncServerSubscription(undefined);
      }
    });

    return () => unsubscribe();
  }, [loadPublicData, syncServerSubscription]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in popup was cancelled or blocked.',
      );
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setProfile(null);
    setSavedQuestions([]);
    setQuizAttempts([]);
    setHistory([]);
    setActivePlan('free');
    if (activeTab === 'admin') setActiveTab('home');
  };

  const persistPreference = async (
    patch: Partial<{
      classGroup: ClassGroup;
      board: BoardType;
      preferredLanguage: LanguageMode;
      avatarPersona: AvatarPersona;
      childSafeMode: boolean;
      parentalConsent: boolean;
      parentEmail: string;
    }>,
  ) => {
    if (user && profile) {
      await updateUserPreferences(user.uid, patch);
      setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
    }
  };

  const handleSaveQuestion = async (msg: TutorMessage, questionText: string) => {
    const answerText = [
      msg.text,
      msg.formulas?.length ? `Formulas: ${msg.formulas.join('; ')}` : '',
      msg.stepByStep?.length ? msg.stepByStep.map((s, i) => `${i + 1}. ${s}`).join('\n') : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    if (user) {
      const saved = await saveQuestionToFirestore(user.uid, {
        subject: msg.subject,
        classGroup,
        board,
        question: questionText,
        answer: answerText,
        source: 'tutor',
      });
      setSavedQuestions((prev) => [saved, ...prev]);
    } else {
      setSavedQuestions((prev) => [
        {
          id: makeDocId('sq'),
          userId: 'guest',
          subject: msg.subject,
          classGroup,
          board,
          question: questionText,
          answer: answerText,
          source: 'tutor',
        },
        ...prev,
      ]);
    }
  };

  const handleSaveVisionQuestion = async (
    questionText: string,
    answerText: string,
    subjectDetected: string,
  ) => {
    if (user) {
      const saved = await saveQuestionToFirestore(user.uid, {
        subject: subjectDetected,
        classGroup,
        board,
        question: questionText,
        answer: answerText,
        source: 'camera',
      });
      setSavedQuestions((prev) => [saved, ...prev]);
    } else {
      setSavedQuestions((prev) => [
        {
          id: makeDocId('sq'),
          userId: 'guest',
          subject: subjectDetected,
          classGroup,
          board,
          question: questionText,
          answer: answerText,
          source: 'camera',
        },
        ...prev,
      ]);
    }
  };

  const handleDeleteSavedQuestion = async (id: string) => {
    if (user) {
      await deleteSavedQuestionFromFirestore(user.uid, id);
    }
    setSavedQuestions((prev) => prev.filter((q) => q.id !== id));
  };

  const handleRecordLesson = async (
    lessonSubject: string,
    title: string,
    summary: string,
    isVoice: boolean,
  ) => {
    const type = isVoice ? 'voice' : 'lesson';
    if (user && profile) {
      const entry = await addLearningHistoryToFirestore(user.uid, {
        type,
        subject: lessonSubject,
        title,
        summary,
      });
      setHistory((prev) => [entry, ...prev]);
      const nextCounters = {
        aiQuestionsUsed: profile.aiQuestionsUsed + 1,
        cameraQuestionsUsed: profile.cameraQuestionsUsed,
        completedLessons: profile.completedLessons + 1,
        streakDays: Math.max(1, profile.streakDays),
      };
      await incrementStudentCounters(user.uid, nextCounters);
      await logAiUsageToFirestore(user.uid, isVoice ? 'voice' : 'tutor', lessonSubject, 520);
      setProfile((prev) => (prev ? { ...prev, ...nextCounters } : prev));
    } else {
      setHistory((prev) => [
        {
          id: makeDocId('lh'),
          userId: 'guest',
          type,
          subject: lessonSubject,
          title,
          summary,
        },
        ...prev,
      ]);
    }
  };

  const handleRecordScan = async (subjectDetected: string, title: string, summary: string) => {
    if (user && profile) {
      const entry = await addLearningHistoryToFirestore(user.uid, {
        type: 'camera',
        subject: subjectDetected,
        title,
        summary,
      });
      setHistory((prev) => [entry, ...prev]);
      const nextCounters = {
        aiQuestionsUsed: profile.aiQuestionsUsed,
        cameraQuestionsUsed: profile.cameraQuestionsUsed + 1,
        completedLessons: profile.completedLessons + 1,
        streakDays: Math.max(1, profile.streakDays),
      };
      await incrementStudentCounters(user.uid, nextCounters);
      await logAiUsageToFirestore(user.uid, 'camera', subjectDetected, 780);
      setProfile((prev) => (prev ? { ...prev, ...nextCounters } : prev));
    } else {
      setHistory((prev) => [
        {
          id: makeDocId('lh'),
          userId: 'guest',
          type: 'camera',
          subject: subjectDetected,
          title,
          summary,
        },
        ...prev,
      ]);
    }
  };

  const handleCompleteQuiz = async (attempt: {
    subject: string;
    classGroup: ClassGroup;
    topic: string;
    mode: 'daily' | 'practice';
    score: number;
    totalQuestions: number;
    accuracy: number;
  }) => {
    if (user && profile) {
      const savedAttempt = await saveQuizAttemptToFirestore(user.uid, attempt);
      setQuizAttempts((prev) => [savedAttempt, ...prev]);
      const entry = await addLearningHistoryToFirestore(user.uid, {
        type: 'quiz',
        subject: attempt.subject,
        title: `${attempt.topic} (${attempt.score}/${attempt.totalQuestions})`,
        summary: `Scored ${attempt.accuracy}% in ${attempt.mode} quiz.`,
      });
      setHistory((prev) => [entry, ...prev]);
      await logAiUsageToFirestore(user.uid, 'quiz', attempt.subject, 640);
    } else {
      setQuizAttempts((prev) => [
        {
          id: makeDocId('qa'),
          userId: 'guest',
          ...attempt,
        },
        ...prev,
      ]);
    }
  };

  const handleSubscriptionVerified = async (receipt: {
    id: string;
    planId: 'student' | 'premium' | 'family';
    amountInr: number;
    orderId: string;
    paymentId: string;
    verifiedAt: string;
  }) => {
    setActivePlan(receipt.planId);
    if (user) {
      await commitVerifiedSubscriptionToFirestore(user.uid, receipt);
      setProfile((prev) => (prev ? { ...prev, plan: receipt.planId, lastReceiptId: receipt.id } : prev));
    }
  };

  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'classroom', label: 'Classroom' },
    { id: 'camera', label: 'Camera Solver' },
    { id: 'quiz', label: 'AI Quiz' },
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'plans', label: 'Plans' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col pb-16 md:pb-0">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white/95 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display hover:text-blue-600 transition-colors"
          >
            AMIT EDU AI
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                  activeTab === item.id
                    ? 'text-blue-600 border-blue-600 font-semibold'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            {authReady && user ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                Sign Out ({user.displayName?.split(' ')[0] || 'Student'})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {authError && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 pt-3">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 flex items-center justify-between">
            <span>{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="font-semibold underline ml-3"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {activeTab === 'home' && (
          <div className="space-y-12">
            {/* Hero Section */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-6 bg-white border border-slate-200 rounded-3xl p-7 sm:p-10 flex flex-col justify-between shadow-xs space-y-6">
                <div className="space-y-4">
                  <div className="text-xs font-semibold text-blue-600 tracking-wide">
                    AMIT EDU AI · CLASS 1 TO 12
                  </div>
                  <h1 className="text-3xl sm:text-5xl font-bold text-slate-900 leading-tight text-balance">
                    Your Personal AI Teacher – Learn Anything, Anywhere.
                  </h1>
                  <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                    Learn face-to-face with an interactive 3D AI Avatar Teacher who speaks Hindi and English, solves textbook photos via AI Camera Vision, and builds personalized quizzes for CBSE, ICSE, NCERT, and State Boards.
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveTab('classroom')}
                      className="px-6 py-3 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
                    >
                      Enter 3D Classroom
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('camera')}
                      className="px-5 py-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors"
                    >
                      Open Camera Solver
                    </button>
                  </div>

                  <div className="pt-4 border-t border-slate-100 grid grid-cols-3 gap-4 text-xs">
                    <div>
                      <div className="font-bold text-slate-900 text-base tabular-nums">9 Subjects</div>
                      <div className="text-slate-500">Math to Social Science</div>
                    </div>
                    <div>
                      <div className="font-bold text-slate-900 text-base tabular-nums">Hindi & English</div>
                      <div className="text-slate-500">Live Voice + Lip-Sync</div>
                    </div>
                    <div>
                      <div className="font-bold text-slate-900 text-base tabular-nums">Class 1–12</div>
                      <div className="text-slate-500">Child-Safe AI Shield</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 rounded-3xl overflow-hidden border border-slate-200 bg-white shadow-xs min-h-[300px]">
                <img
                  src="/src/assets/images/hero_classroom_backdrop_1796218716694.jpg"
                  alt="Futuristic bright white and electric blue AI educational studio"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </section>

            {/* Class Level Quick Selector */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900">Select Your Class</h2>
                  <p className="text-sm text-slate-600">
                    Lessons adapt automatically to your grade level and board curriculum.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {CLASS_GROUPS.map((cg) => {
                  const selected = classGroup === cg.id;
                  return (
                    <button
                      key={cg.id}
                      type="button"
                      onClick={() => {
                        setClassGroup(cg.id);
                        void persistPreference({ classGroup: cg.id });
                        setActiveTab('classroom');
                      }}
                      className={`text-left rounded-2xl border p-5 transition-colors ${
                        selected
                          ? 'border-blue-600 bg-blue-50/50'
                          : 'border-slate-200 bg-white hover:border-blue-300'
                      }`}
                    >
                      <div className="text-xs font-medium text-blue-700">{cg.ageBand}</div>
                      <div className="text-lg font-bold text-slate-900 mt-1">{cg.label}</div>
                      <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{cg.pedagogy}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 9 Subjects Grid */}
            <section className="space-y-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Explore 9 Core Subjects</h2>
                <p className="text-sm text-slate-600">
                  Tap any subject to open a live interactive session with Prof. Amit or Dr. Priya.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {SUBJECTS.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      setSubject(sub.name);
                      setActiveTab('classroom');
                    }}
                    className="text-left bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-5 transition-colors flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs font-medium text-purple-700">{sub.hindiName}</div>
                      <h3 className="text-base font-bold text-slate-900 mt-0.5">{sub.name}</h3>
                      <p className="text-xs text-slate-600 mt-1">{sub.tagline}</p>
                    </div>
                    <span className="text-xs font-semibold text-blue-600">Start Learning →</span>
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'classroom' && (
          <AvatarClassroom
            classGroup={classGroup}
            board={board}
            subject={subject}
            language={language}
            persona={persona}
            childSafeMode={childSafeMode}
            userId={user?.uid}
            onChangeClassGroup={(val) => {
              setClassGroup(val);
              void persistPreference({ classGroup: val });
            }}
            onChangeBoard={(val) => {
              setBoard(val);
              void persistPreference({ board: val });
            }}
            onChangeSubject={setSubject}
            onChangeLanguage={(val) => {
              setLanguage(val);
              void persistPreference({ preferredLanguage: val });
            }}
            onChangePersona={(val) => {
              setPersona(val);
              void persistPreference({ avatarPersona: val });
            }}
            onSaveQuestion={handleSaveQuestion}
            onRecordLesson={handleRecordLesson}
            onOpenPlans={() => setActiveTab('plans')}
          />
        )}

        {activeTab === 'camera' && (
          <CameraSolver
            classGroup={classGroup}
            board={board}
            subject={subject}
            language={language}
            childSafeMode={childSafeMode}
            userId={user?.uid}
            onSaveVisionQuestion={handleSaveVisionQuestion}
            onRecordScan={handleRecordScan}
            onOpenPlans={() => setActiveTab('plans')}
          />
        )}

        {activeTab === 'quiz' && (
          <QuizArena
            classGroup={classGroup}
            board={board}
            subject={subject}
            language={language}
            userId={user?.uid}
            onCompleteQuiz={handleCompleteQuiz}
            onOpenPlans={() => setActiveTab('plans')}
          />
        )}

        {activeTab === 'dashboard' && (
          <div className="space-y-4">
            {adminAccess && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveTab('admin')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-purple-600 text-white text-xs font-semibold hover:bg-purple-700 transition-colors"
                >
                  <Shield className="w-3.5 h-3.5" />
                  Open Admin Console
                </button>
              </div>
            )}
            <StudentDashboard
              isAuthenticated={Boolean(user)}
              profile={profile}
              activeClassGroup={classGroup}
              activeBoard={board}
              activePlan={activePlan}
              childSafeMode={childSafeMode}
              parentalConsent={parentalConsent}
              parentEmail={parentEmail}
              savedQuestions={savedQuestions}
              quizAttempts={quizAttempts}
              history={history}
              courses={courses}
              announcements={announcements}
              onSignIn={handleSignIn}
              onUpdateSafetyAndClass={async (updates) => {
                setClassGroup(updates.classGroup);
                setBoard(updates.board);
                setChildSafeMode(updates.childSafeMode);
                setParentalConsent(updates.parentalConsent);
                setParentEmail(updates.parentEmail);
                await persistPreference(updates);
              }}
              onDeleteSavedQuestion={handleDeleteSavedQuestion}
              onOpenPlans={() => setActiveTab('plans')}
              onStartSubjectLesson={(sub) => {
                setSubject(sub);
                setActiveTab('classroom');
              }}
            />
          </div>
        )}

        {activeTab === 'plans' && (
          <SubscriptionView
            currentPlan={activePlan}
            userId={user?.uid}
            userEmail={user?.email || undefined}
            onSubscriptionVerified={handleSubscriptionVerified}
          />
        )}

        {activeTab === 'admin' && (
          <AdminPanel
            isAdmin={adminAccess}
            adminEmail={user?.email || undefined}
            onRefreshPublicData={loadPublicData}
          />
        )}
      </main>

      {/* Desktop Footer */}
      <footer className="hidden md:block border-t border-slate-200 bg-white py-5 mt-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>AMIT EDU AI · Your Personal AI Teacher – Learn Anything, Anywhere.</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setActiveTab('classroom')}
              className="hover:text-slate-900"
            >
              3D Classroom
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('camera')}
              className="hover:text-slate-900"
            >
              Camera Solver
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('plans')}
              className="hover:text-slate-900"
            >
              Plans
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className="hover:text-slate-900"
            >
              Admin
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile-First App-Like Bottom Navigation (Height 56px < 15% cap) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-white border-t border-slate-200 grid grid-cols-5"
      >
        {[
          { id: 'classroom' as ActiveTab, label: 'Teacher', icon: GraduationCap },
          { id: 'camera' as ActiveTab, label: 'Camera', icon: Camera },
          { id: 'quiz' as ActiveTab, label: 'Quiz', icon: ClipboardCheck },
          { id: 'dashboard' as ActiveTab, label: 'Progress', icon: LayoutDashboard },
          { id: 'plans' as ActiveTab, label: 'Plans', icon: CreditCard },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-blue-600' : 'text-slate-500'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
