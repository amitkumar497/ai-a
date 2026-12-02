import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Camera,
  Image as ImageIcon,
  RotateCcw,
  Sparkles,
  Upload,
  Volume2,
} from 'lucide-react';
import { SUBJECTS } from '../lib/education';
import type { BoardType, ClassGroup, LanguageMode } from '../lib/education';
import { StructuredLessonView } from './FormattedContent';

interface VisionSolution {
  detectedQuestion: string;
  subjectDetected: string;
  stepByStep: string[];
  formulas: string[];
  diagramExplanation: string;
  examples: string[];
  finalAnswer: string;
  speechSummary: string;
}

interface CameraSolverProps {
  classGroup: ClassGroup;
  board: BoardType;
  subject: string;
  language: LanguageMode;
  childSafeMode: boolean;
  userId?: string;
  onSaveVisionQuestion: (question: string, answer: string, subjectDetected: string) => Promise<void>;
  onRecordScan: (subjectDetected: string, title: string, summary: string) => Promise<void>;
  onOpenPlans: () => void;
}

const SAMPLE_MATH_URL = '/src/assets/images/sample_math_problem_1796218715442.jpg';
const SAMPLE_SCIENCE_URL = '/src/assets/images/sample_science_diagram_1796218716075.jpg';

export function CameraSolver({
  classGroup,
  board,
  subject,
  language,
  childSafeMode,
  userId,
  onSaveVisionQuestion,
  onRecordScan,
  onOpenPlans,
}: CameraSolverProps) {
  const [selectedSubject, setSelectedSubject] = useState(subject);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');
  const [customPrompt, setCustomPrompt] = useState('');

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [solving, setSolving] = useState(false);
  const [solveError, setSolveError] = useState<string | null>(null);
  const [quotaWarning, setQuotaWarning] = useState(false);
  const [solution, setSolution] = useState<VisionSolution | null>(null);
  const [saved, setSaved] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    setSolveError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera access is not supported in this browser. Please upload an image instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setCameraError('Could not access camera. Please allow camera permission or upload a photo.');
    }
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 960;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setImageDataUrl(dataUrl);
    setImageMime('image/jpeg');
    setSolution(null);
    setSaved(false);
    stopCamera();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSolveError(null);
    setCameraError(null);
    stopCamera();

    const reader = new FileReader();
    reader.onload = () => {
      setImageDataUrl(String(reader.result));
      setImageMime(file.type || 'image/jpeg');
      setSolution(null);
      setSaved(false);
    };
    reader.readAsDataURL(file);
  };

  const loadSampleImage = async (url: string, sampleSubject: string, sampleNote: string) => {
    setSolveError(null);
    setCameraError(null);
    stopCamera();
    setSelectedSubject(sampleSubject);
    setCustomPrompt(sampleNote);
    setSolution(null);
    setSaved(false);

    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const reader = new FileReader();
      reader.onloadend = () => {
        setImageDataUrl(String(reader.result));
        setImageMime(blob.type || 'image/jpeg');
      };
      reader.readAsDataURL(blob);
    } catch {
      setSolveError('Failed to load sample image.');
    }
  };

  const analyzeImage = async () => {
    if (!imageDataUrl || solving) return;
    setSolving(true);
    setSolveError(null);
    setQuotaWarning(false);
    setSaved(false);

    try {
      const res = await fetch('/api/vision/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: imageDataUrl,
          mimeType: imageMime,
          prompt: customPrompt || 'Read this question or science diagram and explain step by step.',
          subject: selectedSubject,
          classGroup,
          board,
          language,
          childSafeMode,
          userId,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.quotaExceeded) setQuotaWarning(true);
        throw new Error(data.error || 'Could not analyze image.');
      }

      setSolution(data as VisionSolution);
      void onRecordScan(
        data.subjectDetected || selectedSubject,
        (data.detectedQuestion || 'Camera Homework Scan').slice(0, 120),
        (data.finalAnswer || 'Step-by-step visual solution generated.').slice(0, 220),
      );
    } catch (err) {
      setSolveError(err instanceof Error ? err.message : 'Vision analysis failed.');
    } finally {
      setSolving(false);
    }
  };

  const speakSummary = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = language === 'Hindi' ? 'hi-IN' : 'en-IN';
    window.speechSynthesis.speak(u);
  };

  const handleSave = async () => {
    if (!solution) return;
    const summaryText = [
      `Final Answer: ${solution.finalAnswer}`,
      solution.formulas.length ? `Formulas: ${solution.formulas.join('; ')}` : '',
      ...solution.stepByStep.map((s, i) => `${i + 1}. ${s}`),
    ]
      .filter(Boolean)
      .join('\n');

    await onSaveVisionQuestion(
      solution.detectedQuestion,
      summaryText,
      solution.subjectDetected || selectedSubject,
    );
    setSaved(true);
  };

  return (
    <section aria-label="AI Camera Question Solver" className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: Camera Capture & Image Upload */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">AI Camera Question Solver</h2>
            <p className="text-xs text-slate-500">
              Capture textbook questions, math equations, or science diagrams.
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="vision-subject" className="block text-xs font-medium text-slate-500 mb-1">
            Subject Focus
          </label>
          <select
            id="vision-subject"
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {SUBJECTS.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {/* Camera / Image Viewport */}
        <div className="relative aspect-[4/3] w-full rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center">
          {cameraActive ? (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          ) : imageDataUrl ? (
            <img
              src={imageDataUrl}
              alt="Captured homework question"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain bg-white"
            />
          ) : (
            <div className="text-center p-6 space-y-2">
              <ImageIcon className="w-10 h-10 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                Open your camera or upload a homework photo
              </p>
              <p className="text-xs text-slate-500">
                Supports handwritten math, textbook pages, and labeled science diagrams.
              </p>
            </div>
          )}
        </div>

        {cameraError && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            {cameraError}
          </div>
        )}

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2.5">
          {cameraActive ? (
            <>
              <button
                type="button"
                onClick={captureFromCamera}
                className="px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors inline-flex items-center justify-center gap-2"
              >
                <Camera className="w-4 h-4" />
                Capture Photo
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors"
              >
                Cancel Camera
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void startCamera()}
                className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2"
              >
                <Camera className="w-4 h-4" />
                Open Camera
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors inline-flex items-center justify-center gap-2"
              >
                <Upload className="w-4 h-4" />
                Upload Image
              </button>
            </>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileUpload}
          className="hidden"
          aria-label="Upload homework image file"
        />

        {/* Sample Images for Instant Testing */}
        <div className="pt-2 border-t border-slate-100">
          <div className="text-xs font-medium text-slate-500 mb-2">
            Or test AI Vision with a textbook sample:
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                void loadSampleImage(
                  SAMPLE_MATH_URL,
                  'Mathematics',
                  'Verify both problems and explain each step clearly.',
                )
              }
              className="px-3 py-2 rounded-lg border border-blue-200 bg-blue-50/70 text-xs font-medium text-blue-800 hover:bg-blue-100 transition-colors text-left"
            >
              Sample: Math Algebra & Triangle
            </button>
            <button
              type="button"
              onClick={() =>
                void loadSampleImage(
                  SAMPLE_SCIENCE_URL,
                  'Biology',
                  'Explain every labeled part of this photosynthesis leaf diagram.',
                )
              }
              className="px-3 py-2 rounded-lg border border-purple-200 bg-purple-50/70 text-xs font-medium text-purple-800 hover:bg-purple-100 transition-colors text-left"
            >
              Sample: Leaf Biology Diagram
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="vision-note" className="block text-xs font-medium text-slate-500 mb-1">
            Optional Student Note
          </label>
          <input
            id="vision-note"
            type="text"
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder="e.g., Explain question 2 and show formulas..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!imageDataUrl || solving}
            onClick={() => void analyzeImage()}
            className="flex-1 px-4 py-3 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            {solving ? 'Reading Image & Solving...' : 'Solve with AI Vision'}
          </button>
          {imageDataUrl && (
            <button
              type="button"
              onClick={() => {
                setImageDataUrl(null);
                setSolution(null);
                setSolveError(null);
              }}
              aria-label="Reset camera image"
              className="h-11 w-11 rounded-xl border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Right Column: Step-by-Step AI Vision Solution */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Step-by-Step Visual Solution</h3>
            <p className="text-xs text-slate-500">
              Formulas, diagram breakdown, and textbook examples
            </p>
          </div>
          {solution && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => speakSummary(solution.speechSummary || solution.finalAnswer)}
                className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-blue-100"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Listen
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saved}
                className="px-3 py-1.5 rounded-lg border border-purple-200 bg-purple-50 text-purple-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-purple-100 disabled:opacity-70"
              >
                {saved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                {saved ? 'Saved' : 'Save'}
              </button>
            </div>
          )}
        </div>

        {solveError && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 flex items-center justify-between gap-3">
            <span>{solveError}</span>
            {quotaWarning && (
              <button
                type="button"
                onClick={onOpenPlans}
                className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Upgrade
              </button>
            )}
          </div>
        )}

        {solving ? (
          <div className="flex-1 flex flex-col items-center justify-center py-16 text-center space-y-2">
            <div className="h-9 w-9 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
            <p className="text-sm font-medium text-slate-800">
              Analyzing handwriting, equations, and diagrams...
            </p>
            <p className="text-xs text-slate-500">
              Preparing Class {classGroup} ({board}) step-by-step explanation
            </p>
          </div>
        ) : solution ? (
          <div className="space-y-4 overflow-y-auto">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="text-xs font-semibold text-slate-500 mb-1">
                Detected Question · {solution.subjectDetected}
              </div>
              <p className="text-sm font-medium text-slate-900">{solution.detectedQuestion}</p>
            </div>

            <StructuredLessonView
              stepByStep={solution.stepByStep}
              formulas={solution.formulas}
              diagramExplanation={solution.diagramExplanation}
              examples={solution.examples}
              finalAnswer={solution.finalAnswer}
            />
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center py-16 text-center max-w-md mx-auto space-y-2">
            <p className="text-sm font-semibold text-slate-800">
              Ready to solve your homework photo
            </p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Capture a question with your camera, upload an image from your gallery, or click one of the textbook sample buttons on the left to watch AMIT EDU AI break it down step by step.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
