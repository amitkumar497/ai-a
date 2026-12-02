import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Megaphone,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { BOARDS, CLASS_GROUPS, getPlanById } from '../lib/education';
import type { BoardType, ClassGroup, PlanId } from '../lib/education';
import type {
  AnnouncementDoc,
  CourseDoc,
  LearningHistoryDoc,
  QuizAttemptDoc,
  SavedQuestionDoc,
  UserProfileDoc,
} from '../lib/firestoreService';

interface StudentDashboardProps {
  isAuthenticated: boolean;
  profile: UserProfileDoc | null;
  activeClassGroup: ClassGroup;
  activeBoard: BoardType;
  activePlan: PlanId;
  childSafeMode: boolean;
  parentalConsent: boolean;
  parentEmail: string;
  savedQuestions: SavedQuestionDoc[];
  quizAttempts: QuizAttemptDoc[];
  history: LearningHistoryDoc[];
  courses: CourseDoc[];
  announcements: AnnouncementDoc[];
  onSignIn: () => Promise<void>;
  onUpdateSafetyAndClass: (updates: {
    classGroup: ClassGroup;
    board: BoardType;
    childSafeMode: boolean;
    parentalConsent: boolean;
    parentEmail: string;
  }) => Promise<void>;
  onDeleteSavedQuestion: (id: string) => Promise<void>;
  onOpenPlans: () => void;
  onStartSubjectLesson: (subject: string) => void;
}

export function StudentDashboard({
  isAuthenticated,
  profile,
  activeClassGroup,
  activeBoard,
  activePlan,
  childSafeMode,
  parentalConsent,
  parentEmail,
  savedQuestions,
  quizAttempts,
  history,
  courses,
  announcements,
  onSignIn,
  onUpdateSafetyAndClass,
  onDeleteSavedQuestion,
  onOpenPlans,
  onStartSubjectLesson,
}: StudentDashboardProps) {
  const [classDraft, setClassDraft] = useState<ClassGroup>(activeClassGroup);
  const [boardDraft, setBoardDraft] = useState<BoardType>(activeBoard);
  const [safeDraft, setSafeDraft] = useState<boolean>(childSafeMode);
  const [consentDraft, setConsentDraft] = useState<boolean>(parentalConsent);
  const [parentEmailDraft, setParentEmailDraft] = useState<string>(parentEmail);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const plan = getPlanById(activePlan);
  const completedLessons = profile?.completedLessons ?? history.length;
  const avgQuizAccuracy =
    quizAttempts.length > 0
      ? Math.round(
          quizAttempts.reduce((acc, q) => acc + q.accuracy, 0) / quizAttempts.length,
        )
      : 0;

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    setSavedNotice(false);
    try {
      await onUpdateSafetyAndClass({
        classGroup: classDraft,
        board: boardDraft,
        childSafeMode: safeDraft,
        parentalConsent: consentDraft,
        parentEmail: parentEmailDraft,
      });
      setSavedNotice(true);
    } finally {
      setSavingPrefs(false);
    }
  };

  return (
    <section aria-label="Student Dashboard" className="space-y-6">
      {/* Top Profile & KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-xl bg-blue-600 text-white flex items-center justify-center text-lg font-bold">
              {(profile?.displayName || 'S').slice(0, 1).toUpperCase()}
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                {profile?.displayName || 'Guest Student'}
              </h2>
              <div className="text-xs text-slate-500">
                Class {activeClassGroup} · {activeBoard} · {plan.name}
                {profile?.email ? ` · ${profile.email}` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {!isAuthenticated && (
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
              >
                Sign in with Google to Sync
              </button>
            )}
            <button
              type="button"
              onClick={onOpenPlans}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors"
            >
              Manage Subscription
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-5">
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4">
            <div className="text-xs text-slate-500">Completed Lessons</div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {completedLessons}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4">
            <div className="text-xs text-slate-500">Quizzes Taken</div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {quizAttempts.length}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4">
            <div className="text-xs text-slate-500">Average Quiz Score</div>
            <div className="text-2xl font-bold text-blue-700 tabular-nums mt-1">
              {avgQuizAccuracy}%
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4">
            <div className="text-xs text-slate-500">Saved Questions</div>
            <div className="text-2xl font-bold text-purple-700 tabular-nums mt-1">
              {savedQuestions.length}
            </div>
          </div>
        </div>
      </div>

      {/* Announcements Banner (if any) */}
      {announcements.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Megaphone className="w-4 h-4 text-purple-600" />
            <span>Campus Announcements</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {announcements.slice(0, 4).map((a) => (
              <div key={a.id} className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                <div className="text-sm font-semibold text-slate-900">{a.title}</div>
                <p className="text-xs text-slate-600 mt-1">{a.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Middle Row: Class & Child Safety Settings + Quiz Scores */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={(e) => void handleSaveSettings(e)}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            <h3 className="text-base font-semibold text-slate-900">
              Class, Parental Consent & Child Safety
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="dash-class" className="block text-xs font-medium text-slate-500 mb-1">
                Selected Class
              </label>
              <select
                id="dash-class"
                value={classDraft}
                onChange={(e) => setClassDraft(e.target.value as ClassGroup)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900"
              >
                {CLASS_GROUPS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="dash-board" className="block text-xs font-medium text-slate-500 mb-1">
                Board
              </label>
              <select
                id="dash-board"
                value={boardDraft}
                onChange={(e) => setBoardDraft(e.target.value as BoardType)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900"
              >
                {BOARDS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="parent-email" className="block text-xs font-medium text-slate-500 mb-1">
              Parent / Guardian Email (Optional)
            </label>
            <input
              id="parent-email"
              type="email"
              value={parentEmailDraft}
              onChange={(e) => setParentEmailDraft(e.target.value)}
              placeholder="parent@example.com"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={consentDraft}
                onChange={(e) => setConsentDraft(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span className="text-xs text-slate-700">
                Parental Consent verified for minor learners under 18
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={safeDraft}
                onChange={(e) => setSafeDraft(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span className="text-xs text-slate-700">
                Child-Safe AI Filter enabled (enforces strictly age-appropriate school responses)
              </span>
            </label>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="submit"
              disabled={savingPrefs}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors"
            >
              {savingPrefs ? 'Saving...' : 'Save Preferences'}
            </button>
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Saved
              </span>
            )}
          </div>
        </form>

        {/* Recent Quiz Scores & Learning Progress */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-purple-600" />
              <h3 className="text-base font-semibold text-slate-900">Quiz Scores & Progress</h3>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              {quizAttempts.length} recorded
            </span>
          </div>

          {quizAttempts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
              Complete a quiz in the AI Quiz tab to view your score reports and accuracy here.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {quizAttempts.map((attempt) => (
                <div
                  key={attempt.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{attempt.topic}</div>
                    <div className="text-xs text-slate-500">
                      {attempt.subject} · Class {attempt.classGroup} ·{' '}
                      {attempt.mode === 'daily' ? 'Daily Test' : 'Practice'}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="text-sm font-bold text-blue-700">
                      {attempt.score}/{attempt.totalQuestions}
                    </div>
                    <div className="text-xs text-slate-500">{attempt.accuracy}%</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Saved Questions & Learning History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <h3 className="text-base font-semibold text-slate-900">Saved Questions</h3>
          {savedQuestions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
              Bookmark answers from the AI Avatar Classroom or Camera Solver to build your revision deck.
            </div>
          ) : (
            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {savedQuestions.map((sq) => (
                <div key={sq.id} className="rounded-xl border border-slate-200 p-3.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-blue-700">
                        {sq.subject} · {sq.source === 'camera' ? 'Camera Solver' : 'AI Teacher'}
                      </div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5">
                        {sq.question}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteSavedQuestion(sq.id)}
                      aria-label={`Delete saved question ${sq.question}`}
                      className="text-slate-400 hover:text-red-600 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 whitespace-pre-line line-clamp-4">
                    {sq.answer}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <h3 className="text-base font-semibold text-slate-900">Learning History & Courses</h3>
          {history.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
              Your lessons, voice sessions, and camera scans appear here automatically.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {history.map((item) => (
                <div key={item.id} className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="text-xs text-slate-500 capitalize">
                    {item.type} · {item.subject}
                  </div>
                  <div className="text-sm font-medium text-slate-900">{item.title}</div>
                  <p className="text-xs text-slate-600 line-clamp-2">{item.summary}</p>
                </div>
              ))}
            </div>
          )}

          {courses.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-blue-600" />
                Recommended Courses
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {courses.slice(0, 4).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onStartSubjectLesson(c.subject)}
                    className="text-left rounded-lg border border-slate-200 p-2.5 hover:border-blue-300 hover:bg-blue-50/40 transition-colors"
                  >
                    <div className="text-xs font-semibold text-slate-900">{c.title}</div>
                    <div className="text-[11px] text-slate-500">
                      {c.subject} · Class {c.classGroup}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
