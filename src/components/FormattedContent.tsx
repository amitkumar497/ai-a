import React from 'react';

interface StructuredLessonViewProps {
  explanation?: string;
  stepByStep?: string[];
  formulas?: string[];
  examples?: string[];
  diagramExplanation?: string;
  finalAnswer?: string;
}

export function StructuredLessonView({
  explanation,
  stepByStep,
  formulas,
  examples,
  diagramExplanation,
  finalAnswer,
}: StructuredLessonViewProps) {
  return (
    <div className="space-y-4 text-sm leading-relaxed text-slate-700">
      {explanation && <p className="text-slate-800 whitespace-pre-line">{explanation}</p>}

      {diagramExplanation && diagramExplanation.trim().length > 0 && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5">
          <div className="text-xs font-semibold text-indigo-800 mb-1">
            Diagram & Visual Breakdown
          </div>
          <p className="text-slate-700 whitespace-pre-line">{diagramExplanation}</p>
        </div>
      )}

      {formulas && formulas.length > 0 && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3.5">
          <div className="text-xs font-semibold text-blue-800 mb-2">Key Formulas & Rules</div>
          <div className="space-y-1.5">
            {formulas.map((formula, idx) => (
              <div
                key={idx}
                className="font-mono text-xs sm:text-sm bg-white border border-blue-100 rounded-lg px-3 py-2 text-slate-900"
              >
                {formula}
              </div>
            ))}
          </div>
        </div>
      )}

      {stepByStep && stepByStep.length > 0 && (
        <div>
          <div className="text-xs font-semibold text-slate-800 mb-2">Step-by-Step Explanation</div>
          <ol className="space-y-2">
            {stepByStep.map((step, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-blue-600 text-[11px] font-semibold text-white tabular-nums mt-0.5">
                  {idx + 1}
                </span>
                <span className="text-slate-700">{step}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {examples && examples.length > 0 && (
        <div className="rounded-xl border border-purple-200 bg-purple-50/50 p-3.5">
          <div className="text-xs font-semibold text-purple-800 mb-1.5">Practice Examples</div>
          <ul className="space-y-1.5 list-disc list-inside text-slate-700">
            {examples.map((ex, idx) => (
              <li key={idx}>{ex}</li>
            ))}
          </ul>
        </div>
      )}

      {finalAnswer && finalAnswer.trim().length > 0 && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
          <div className="text-xs font-semibold text-emerald-800 mb-1">Final Answer</div>
          <p className="font-medium text-slate-900">{finalAnswer}</p>
        </div>
      )}
    </div>
  );
}
