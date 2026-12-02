import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardList, Clock, RotateCcw, XCircle } from 'lucide-react';
import { calculateQuizResult, SUBJECTS } from '../lib/education';
import type { BoardType, ClassGroup, LanguageMode } from '../lib/education';

interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: string;
}

interface QuizArenaProps {
  classGroup: ClassGroup;
  board: BoardType;
  subject: string;
  language: LanguageMode;
  userId?: string;
  onCompleteQuiz: (attempt: {
    subject: string;
    classGroup: ClassGroup;
    topic: string;
    mode: 'daily' | 'practice';
    score: number;
    totalQuestions: number;
    accuracy: number;
  }) => Promise<void>;
  onOpenPlans: () => void;
}

export function QuizArena({
  classGroup,
  board,
  subject,
  language,
  userId,
  onCompleteQuiz,
  onOpenPlans,
}: QuizArenaProps) {
  const [quizSubject, setQuizSubject] = useState(subject);
  const [topic, setTopic] = useState('Core Concepts & Problem Solving');
  const [mode, setMode] = useState<'daily' | 'practice'>('practice');
  const [count, setCount] = useState<number>(5);

  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [quotaWarning, setQuotaWarning] = useState(false);

  const [quizTitle, setQuizTitle] = useState('');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [selectedAnswers, setSelectedAnswers] = useState<(number | null)[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (questions.length === 0 || submitted) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [questions.length, submitted]);

  const startQuiz = async () => {
    if (generating) return;
    setGenerating(true);
    setErrorMsg(null);
    setQuotaWarning(false);
    setSubmitted(false);
    setElapsedSeconds(0);

    try {
      const res = await fetch('/api/quiz/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: quizSubject,
          classGroup,
          board,
          topic: mode === 'daily' ? `Daily Challenge: ${topic}` : topic,
          mode,
          count,
          language,
          userId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.quotaExceeded) setQuotaWarning(true);
        throw new Error(data.error || 'Could not generate quiz.');
      }

      const qs = Array.isArray(data.questions) ? (data.questions as QuizQuestion[]) : [];
      if (qs.length === 0) {
        throw new Error('No questions were returned. Please try another topic.');
      }

      setQuizTitle(data.title || `${quizSubject} ${mode === 'daily' ? 'Daily Test' : 'Practice Quiz'}`);
      setQuestions(qs);
      setSelectedAnswers(new Array(qs.length).fill(null));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Quiz generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSelectOption = (qIndex: number, optIndex: number) => {
    if (submitted) return;
    setSelectedAnswers((prev) => {
      const next = [...prev];
      next[qIndex] = optIndex;
      return next;
    });
  };

  const submitQuiz = async () => {
    if (submitted || questions.length === 0) return;
    setSubmitted(true);
    const result = calculateQuizResult(questions, selectedAnswers);
    await onCompleteQuiz({
      subject: quizSubject,
      classGroup,
      topic,
      mode,
      score: result.score,
      totalQuestions: result.totalQuestions,
      accuracy: result.accuracy,
    });
  };

  const result = submitted ? calculateQuizResult(questions, selectedAnswers) : null;
  const answeredCount = selectedAnswers.filter((v) => v !== null).length;

  const formatTimer = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  return (
    <section aria-label="AI Quiz System" className="space-y-6">
      {/* Setup Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">AI Quiz & Daily Test System</h2>
            <p className="text-xs text-slate-500">
              Automatic MCQs, instant grading, and detailed step-by-step explanations for Class {classGroup} ({board}).
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('practice')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                mode === 'practice'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Practice Questions
            </button>
            <button
              type="button"
              onClick={() => setMode('daily')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                mode === 'daily'
                  ? 'bg-white text-purple-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daily Test
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="quiz-subject" className="block text-xs font-medium text-slate-500 mb-1">
              Subject
            </label>
            <select
              id="quiz-subject"
              value={quizSubject}
              onChange={(e) => setQuizSubject(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {SUBJECTS.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="quiz-topic" className="block text-xs font-medium text-slate-500 mb-1">
              Chapter or Topic
            </label>
            <input
              id="quiz-topic"
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Quadratic Equations, Photosynthesis, Laws of Motion"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-end gap-2">
            <div className="w-24">
              <label htmlFor="quiz-count" className="block text-xs font-medium text-slate-500 mb-1">
                Questions
              </label>
              <select
                id="quiz-count"
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value={3}>3</option>
                <option value={5}>5</option>
                <option value={8}>8</option>
              </select>
            </div>
            <button
              type="button"
              disabled={generating || !topic.trim()}
              onClick={() => void startQuiz()}
              className="flex-1 h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {generating ? 'Generating...' : 'Generate Quiz'}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center justify-between gap-3">
            <span>{errorMsg}</span>
            {quotaWarning && (
              <button
                type="button"
                onClick={onOpenPlans}
                className="px-3 py-1 rounded-md bg-blue-600 text-white font-semibold"
              >
                Upgrade
              </button>
            )}
          </div>
        )}
      </div>

      {/* Active Quiz Runner */}
      {questions.length > 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-semibold text-slate-900">{quizTitle}</h3>
              <div className="text-xs text-slate-500 tabular-nums">
                {answeredCount} of {questions.length} answered · {mode === 'daily' ? 'Daily Test' : 'Practice'}
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs font-mono font-medium text-slate-700 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-blue-600" />
                {formatTimer(elapsedSeconds)}
              </span>
              {submitted && (
                <button
                  type="button"
                  onClick={() => void startQuiz()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-sans"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  New Quiz
                </button>
              )}
            </div>
          </div>

          {result && (
            <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-blue-700">Performance Report</div>
                <div className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
                  {result.score} / {result.totalQuestions} Correct ({result.accuracy}%)
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  {result.accuracy >= 80
                    ? 'Excellent mastery! Review any subtle notes below.'
                    : 'Great effort! Read the explanations below to strengthen every concept.'}
                </p>
              </div>
              <div className="text-right text-xs text-slate-600 tabular-nums">
                <div>Time Taken: {formatTimer(elapsedSeconds)}</div>
                <div>Saved to Student Dashboard</div>
              </div>
            </div>
          )}

          <div className="space-y-6">
            {questions.map((q, qIdx) => {
              const chosen = selectedAnswers[qIdx];
              const isCorrect = submitted && chosen === q.correctIndex;
              return (
                <div
                  key={q.id || qIdx}
                  className="rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-sm font-semibold text-slate-900">
                      <span className="text-blue-600 mr-2 tabular-nums">Q{qIdx + 1}.</span>
                      {q.question}
                    </div>
                    <span className="text-xs text-slate-500 shrink-0 capitalize">
                      {q.difficulty}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {q.options.map((opt, optIdx) => {
                      const isSelected = chosen === optIdx;
                      const isRightOption = q.correctIndex === optIdx;

                      let btnStyle =
                        'border-slate-200 bg-white text-slate-800 hover:border-blue-300 hover:bg-blue-50/40';
                      if (submitted) {
                        if (isRightOption) {
                          btnStyle = 'border-emerald-500 bg-emerald-50 text-emerald-900 font-medium';
                        } else if (isSelected && !isRightOption) {
                          btnStyle = 'border-red-400 bg-red-50 text-red-900';
                        }
                      } else if (isSelected) {
                        btnStyle = 'border-blue-600 bg-blue-50 text-blue-900 font-medium';
                      }

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          disabled={submitted}
                          onClick={() => handleSelectOption(qIdx, optIdx)}
                          className={`text-left px-3.5 py-2.5 rounded-xl border text-sm transition-colors flex items-center justify-between gap-2 ${btnStyle}`}
                        >
                          <span>
                            <strong className="mr-2 text-xs font-mono">
                              {String.fromCharCode(65 + optIdx)}.
                            </strong>
                            {opt}
                          </span>
                          {submitted && isRightOption && (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          )}
                          {submitted && isSelected && !isRightOption && (
                            <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {submitted && (
                    <div
                      className={`rounded-lg p-3 text-xs leading-relaxed ${
                        isCorrect
                          ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                          : 'bg-slate-50 text-slate-700 border border-slate-200'
                      }`}
                    >
                      <strong className="block mb-0.5">
                        {isCorrect ? 'Correct!' : 'Explanation:'}
                      </strong>
                      {q.explanation}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {!submitted && (
            <div className="flex items-center justify-end pt-2">
              <button
                type="button"
                disabled={answeredCount === 0}
                onClick={() => void submitQuiz()}
                className="px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                Submit Quiz & Calculate Score
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <ClipboardList className="w-9 h-9 text-blue-600 mx-auto" />
          <h3 className="text-base font-semibold text-slate-900">
            Generate an instant AI quiz in seconds
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Choose a subject and chapter topic above, then click Generate Quiz to receive custom MCQs aligned with your Class {classGroup} ({board}) syllabus.
          </p>
        </div>
      )}
    </section>
  );
}
