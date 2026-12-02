import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Mic,
  MicOff,
  Send,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  BOARDS,
  CLASS_GROUPS,
  SUBJECTS,
} from '../lib/education';
import type {
  AvatarExpression,
  AvatarPersona,
  BoardType,
  ClassGroup,
  LanguageMode,
} from '../lib/education';
import { StructuredLessonView } from './FormattedContent';
import { ThreeAvatarTeacher } from './ThreeAvatarTeacher';

export interface TutorMessage {
  id: string;
  role: 'user' | 'teacher';
  text: string;
  stepByStep?: string[];
  formulas?: string[];
  examples?: string[];
  speechText?: string;
  subject: string;
  saved?: boolean;
}

interface AvatarClassroomProps {
  classGroup: ClassGroup;
  board: BoardType;
  subject: string;
  language: LanguageMode;
  persona: AvatarPersona;
  childSafeMode: boolean;
  userId?: string;
  onChangeClassGroup: (val: ClassGroup) => void;
  onChangeBoard: (val: BoardType) => void;
  onChangeSubject: (val: string) => void;
  onChangeLanguage: (val: LanguageMode) => void;
  onChangePersona: (val: AvatarPersona) => void;
  onSaveQuestion: (msg: TutorMessage, questionText: string) => Promise<void>;
  onRecordLesson: (subject: string, title: string, summary: string, isVoice: boolean) => Promise<void>;
  onOpenPlans: () => void;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function AvatarClassroom({
  classGroup,
  board,
  subject,
  language,
  persona,
  childSafeMode,
  userId,
  onChangeClassGroup,
  onChangeBoard,
  onChangeSubject,
  onChangeLanguage,
  onChangePersona,
  onSaveQuestion,
  onRecordLesson,
  onOpenPlans,
}: AvatarClassroomProps) {
  const teacherName = persona === 'male' ? 'Prof. Amit' : 'Dr. Priya';
  const currentSubjectInfo = SUBJECTS.find((s) => s.name === subject) ?? SUBJECTS[0];

  const [messages, setMessages] = useState<TutorMessage[]>([
    {
      id: 'welcome-1',
      role: 'teacher',
      text:
        persona === 'male'
          ? `Namaste! I am Prof. Amit, your AI teacher for ${subject} (Class ${classGroup}, ${board}). Ask me any concept by typing or using your microphone.`
          : `Namaste! I am Dr. Priya, your personal AI teacher for ${subject} (Class ${classGroup}, ${board}). Let's learn step by step—ask any doubt anytime!`,
      stepByStep: [
        'Pick your class, board, and subject above.',
        'Type a question or tap the microphone to speak in English or Hindi.',
        'Listen to my voice explanation with live lip-sync or save notes for revision.',
      ],
      subject,
    },
  ]);

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [quotaWarning, setQuotaWarning] = useState(false);

  const [autoSpeak, setAutoSpeak] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [expression, setExpression] = useState<AvatarExpression>('friendly');
  const [isListening, setIsListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);

  const audioLevelRef = useRef<number>(0);
  const audioContextRef = useRef<AudioContext | null>(null);
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const analyserRafRef = useRef<number>(0);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const stopSpeech = useCallback(() => {
    cancelAnimationFrame(analyserRafRef.current);
    audioLevelRef.current = 0;
    if (activeSourceRef.current) {
      try {
        activeSourceRef.current.stop();
      } catch {
        // already stopped
      }
      activeSourceRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setExpression('friendly');
  }, []);

  useEffect(() => {
    return () => {
      stopSpeech();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [stopSpeech]);

  const speakWithFallback = useCallback(
    (text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setIsSpeaking(false);
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language === 'Hindi' ? 'hi-IN' : 'en-IN';
      utterance.rate = 0.98;
      utterance.pitch = persona === 'female' ? 1.12 : 0.92;
      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => {
        setIsSpeaking(false);
        setExpression('friendly');
        audioLevelRef.current = 0;
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
        setExpression('friendly');
      };
      window.speechSynthesis.speak(utterance);
    },
    [language, persona],
  );

  const speakText = useCallback(
    async (text: string) => {
      if (!text.trim()) return;
      stopSpeech();
      setIsSpeaking(true);
      setExpression('explaining');

      try {
        const res = await fetch('/api/tutor/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, persona, language }),
        });

        if (!res.ok) {
          speakWithFallback(text);
          return;
        }

        const data = (await res.json()) as { audioBase64?: string };
        if (!data.audioBase64) {
          speakWithFallback(text);
          return;
        }

        const binary = atob(data.audioBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }

        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!audioContextRef.current) {
          audioContextRef.current = new AudioCtx();
        }
        const ctx = audioContextRef.current;
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }

        const decodedBuffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
        const source = ctx.createBufferSource();
        source.buffer = decodedBuffer;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        const freqData = new Uint8Array(analyser.frequencyBinCount);

        source.connect(analyser);
        analyser.connect(ctx.destination);
        activeSourceRef.current = source;

        const trackAmplitude = () => {
          if (!activeSourceRef.current) return;
          analyser.getByteTimeDomainData(freqData);
          let sumSq = 0;
          for (let i = 0; i < freqData.length; i++) {
            const norm = (freqData[i] - 128) / 128;
            sumSq += norm * norm;
          }
          audioLevelRef.current = Math.min(1, Math.sqrt(sumSq / freqData.length) * 3.5);
          analyserRafRef.current = requestAnimationFrame(trackAmplitude);
        };

        source.onended = () => {
          cancelAnimationFrame(analyserRafRef.current);
          activeSourceRef.current = null;
          audioLevelRef.current = 0;
          setIsSpeaking(false);
          setExpression('friendly');
        };

        source.start(0);
        trackAmplitude();
      } catch {
        speakWithFallback(text);
      }
    },
    [language, persona, speakWithFallback, stopSpeech],
  );

  const askQuestion = useCallback(
    async (questionOverride?: string, usedVoice = false) => {
      const q = (questionOverride ?? input).trim();
      if (!q || loading) return;

      setErrorMsg(null);
      setQuotaWarning(false);
      if (!questionOverride) setInput('');

      const userMsg: TutorMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        text: q,
        subject,
      };
      setMessages((prev) => [...prev, userMsg]);
      setLoading(true);
      setExpression('thinking');

      try {
        const historyPayload = messages.slice(-6).map((m) => ({
          role: m.role,
          text: m.text,
        }));

        const res = await fetch('/api/tutor/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: q,
            subject,
            classGroup,
            board,
            language,
            persona,
            childSafeMode,
            history: historyPayload,
            userId,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          if (data.quotaExceeded) {
            setQuotaWarning(true);
          }
          throw new Error(data.error || 'Could not get a response from AI Teacher.');
        }

        const nextExpr: AvatarExpression = ['friendly', 'explaining', 'encouraging', 'thinking'].includes(
          data.expression,
        )
          ? data.expression
          : 'explaining';
        setExpression(nextExpr);

        const teacherMsg: TutorMessage = {
          id: `t_${Date.now()}`,
          role: 'teacher',
          text: data.explanation || 'Here is your explanation.',
          stepByStep: Array.isArray(data.stepByStep) ? data.stepByStep : [],
          formulas: Array.isArray(data.formulas) ? data.formulas : [],
          examples: Array.isArray(data.examples) ? data.examples : [],
          speechText: data.speechText || data.explanation,
          subject,
        };

        setMessages((prev) => [...prev, teacherMsg]);
        void onRecordLesson(
          subject,
          q.slice(0, 120),
          (data.explanation || '').slice(0, 220),
          usedVoice,
        );

        if (autoSpeak && teacherMsg.speechText) {
          void speakText(teacherMsg.speechText);
        }
      } catch (err) {
        setExpression('friendly');
        setErrorMsg(err instanceof Error ? err.message : 'Something went wrong.');
      } finally {
        setLoading(false);
      }
    },
    [
      autoSpeak,
      board,
      childSafeMode,
      classGroup,
      input,
      language,
      loading,
      messages,
      onRecordLesson,
      persona,
      speakText,
      subject,
      userId,
    ],
  );

  const toggleVoiceMic = async () => {
    if (isListening) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        mediaRecorderRef.current.stop();
      }
      setIsListening(false);
      setVoiceStatus(null);
      return;
    }

    setErrorMsg(null);
    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => BrowserSpeechRecognition }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => BrowserSpeechRecognition }).webkitSpeechRecognition;

    if (SpeechRecCtor) {
      try {
        const recognition = new SpeechRecCtor();
        recognition.lang = language === 'Hindi' ? 'hi-IN' : 'en-IN';
        recognition.continuous = false;
        recognition.interimResults = true;
        let finalTranscript = '';

        recognition.onresult = (event) => {
          let combined = '';
          for (let i = 0; i < event.results.length; i++) {
            combined += event.results[i][0].transcript;
          }
          finalTranscript = combined;
          setInput(combined);
        };

        recognition.onerror = (ev) => {
          setIsListening(false);
          setVoiceStatus(null);
          if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
            setErrorMsg(`Microphone error: ${ev.error}. Please allow microphone permissions.`);
          }
        };

        recognition.onend = () => {
          setIsListening(false);
          setVoiceStatus(null);
          if (finalTranscript.trim().length > 1) {
            void askQuestion(finalTranscript.trim(), true);
          }
        };

        recognitionRef.current = recognition;
        setIsListening(true);
        setVoiceStatus(language === 'Hindi' ? 'Listening in Hindi...' : 'Listening...');
        recognition.start();
        return;
      } catch {
        // Fallback to MediaRecorder + Gemini transcription below
      }
    }

    // MediaRecorder + Gemini /api/tutor/transcribe fallback
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64 = String(reader.result || '').split(',')[1] || '';
          if (!base64) return;
          setVoiceStatus('Transcribing voice...');
          try {
            const res = await fetch('/api/tutor/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                audioBase64: base64,
                mimeType: recorder.mimeType || 'audio/webm',
                language,
              }),
            });
            const data = await res.json();
            if (res.ok && data.transcript) {
              setInput(data.transcript);
              void askQuestion(data.transcript, true);
            } else {
              setErrorMsg(data.error || 'Could not transcribe voice recording.');
            }
          } finally {
            setVoiceStatus(null);
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsListening(true);
      setVoiceStatus('Recording... Tap mic again to send');
    } catch {
      setErrorMsg('Microphone permission is required for Live AI Voice Teacher.');
    }
  };

  const handleSave = async (msg: TutorMessage) => {
    const idx = messages.findIndex((m) => m.id === msg.id);
    const prevUser = [...messages.slice(0, idx)].reverse().find((m) => m.role === 'user');
    const qText = prevUser?.text || `${subject} Concept`;
    await onSaveQuestion(msg, qText);
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, saved: true } : m)));
  };

  return (
    <section aria-label="AI Avatar Classroom" className="space-y-5">
      {/* Classroom Configuration Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label htmlFor="class-select" className="block text-xs font-medium text-slate-500 mb-1">
              Class Level
            </label>
            <select
              id="class-select"
              value={classGroup}
              onChange={(e) => onChangeClassGroup(e.target.value as ClassGroup)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {CLASS_GROUPS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="board-select" className="block text-xs font-medium text-slate-500 mb-1">
              Education Board
            </label>
            <select
              id="board-select"
              value={board}
              onChange={(e) => onChangeBoard(e.target.value as BoardType)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {BOARDS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="subject-select" className="block text-xs font-medium text-slate-500 mb-1">
              Subject
            </label>
            <select
              id="subject-select"
              value={subject}
              onChange={(e) => onChangeSubject(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {SUBJECTS.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name} ({s.hindiName})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="lang-select" className="block text-xs font-medium text-slate-500 mb-1">
              Teaching Language
            </label>
            <select
              id="lang-select"
              value={language}
              onChange={(e) => onChangeLanguage(e.target.value as LanguageMode)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="Bilingual">English + Hindi (Bilingual)</option>
              <option value="English">English</option>
              <option value="Hindi">Hindi (हिंदी)</option>
            </select>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-500 mb-1">3D AI Mentor</span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => onChangePersona('female')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  persona === 'female'
                    ? 'bg-white text-purple-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Dr. Priya
              </button>
              <button
                type="button"
                onClick={() => onChangePersona('male')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  persona === 'male'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Prof. Amit
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Two-Zone Classroom Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Zone: 3D Avatar Teacher Stage */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{teacherName}</h2>
              <div className="text-xs text-slate-500">
                {subject} · Class {classGroup} · {board}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isSpeaking && (
                <button
                  type="button"
                  onClick={stopSpeech}
                  aria-label="Stop teacher voice"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
                >
                  <Square className="w-3 h-3" />
                  Stop
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const next = !autoSpeak;
                  setAutoSpeak(next);
                  if (!next) stopSpeech();
                }}
                aria-label={autoSpeak ? 'Mute automatic voice' : 'Enable automatic voice'}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                  autoSpeak
                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                {autoSpeak ? 'Voice On' : 'Muted'}
              </button>
            </div>
          </div>

          <div className="relative h-[340px] sm:h-[390px] w-full">
            <ThreeAvatarTeacher
              persona={persona}
              isSpeaking={isSpeaking}
              expression={expression}
              audioLevelRef={audioLevelRef}
            />
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              State:{' '}
              <strong className="text-slate-900 capitalize">
                {loading ? 'Preparing lesson' : isSpeaking ? 'Speaking with lip-sync' : expression}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => void askQuestion(currentSubjectInfo.samplePrompt)}
              className="text-blue-600 hover:text-blue-700 font-medium underline underline-offset-2"
            >
              Try {subject} sample
            </button>
          </div>
        </div>

        {/* Right Zone: Real-Time Teaching Conversation & Voice Console */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between shadow-xs min-h-[480px] max-h-[640px]">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Interactive Teaching Board
              </h2>
              <p className="text-xs text-slate-500">
                {currentSubjectInfo.tagline}
              </p>
            </div>
            <span className="text-xs font-medium text-slate-500">
              {childSafeMode ? 'Child-Safe Active' : 'Standard Mode'}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[92%] rounded-2xl px-4 py-3.5 ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white text-sm'
                      : 'bg-slate-50 border border-slate-200 text-slate-800 w-full'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <p>{msg.text}</p>
                  ) : (
                    <div className="space-y-3">
                      <StructuredLessonView
                        explanation={msg.text}
                        stepByStep={msg.stepByStep}
                        formulas={msg.formulas}
                        examples={msg.examples}
                      />
                      <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center gap-3 text-xs">
                        <button
                          type="button"
                          onClick={() => void speakText(msg.speechText || msg.text)}
                          className="inline-flex items-center gap-1.5 text-blue-700 hover:text-blue-800 font-medium"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          Listen Again
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSave(msg)}
                          disabled={msg.saved}
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            msg.saved
                              ? 'text-emerald-700'
                              : 'text-purple-700 hover:text-purple-800'
                          }`}
                        >
                          {msg.saved ? (
                            <>
                              <BookmarkCheck className="w-3.5 h-3.5" />
                              Saved
                            </>
                          ) : (
                            <>
                              <Bookmark className="w-3.5 h-3.5" />
                              Save Question
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-sm text-slate-600">
                {teacherName} is writing a step-by-step explanation...
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Errors & Quota Prompt */}
          {errorMsg && (
            <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-center justify-between gap-3">
              <span>{errorMsg}</span>
              {quotaWarning && (
                <button
                  type="button"
                  onClick={onOpenPlans}
                  className="shrink-0 px-3 py-1 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700"
                >
                  Upgrade Plan
                </button>
              )}
            </div>
          )}

          {voiceStatus && (
            <div className="mb-2 text-xs font-medium text-purple-700">{voiceStatus}</div>
          )}

          {/* Quick Follow-ups + Input Composer */}
          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  void askQuestion('Explain the previous concept even more simply for beginners.')
                }
                className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 transition-colors"
              >
                Explain simpler
              </button>
              <button
                type="button"
                onClick={() =>
                  void askQuestion(`Give me a solved practice problem in ${subject} for Class ${classGroup}.`)
                }
                className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 transition-colors"
              >
                Practice problem
              </button>
              <button
                type="button"
                onClick={() =>
                  void askQuestion(`Summarize the key ${subject} formulas I must remember for exams.`)
                }
                className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 transition-colors"
              >
                Key formulas
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void askQuestion();
              }}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={() => void toggleVoiceMic()}
                aria-label={isListening ? 'Stop voice microphone' : 'Start voice microphone'}
                className={`h-11 w-11 shrink-0 rounded-xl flex items-center justify-center transition-colors ${
                  isListening
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100'
                }`}
              >
                {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>

              <label htmlFor="tutor-question-input" className="sr-only">
                Ask your AI teacher a question
              </label>
              <input
                id="tutor-question-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={`Ask ${teacherName} anything in ${subject}...`}
                className="flex-1 h-11 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
              />

              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Send question to AI teacher"
                className="h-11 px-4 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>Ask</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
