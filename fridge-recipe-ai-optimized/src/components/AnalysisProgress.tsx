"use client";

import { Check, Loader2, X } from "lucide-react";

export type AnalysisStage = "optimizing" | "analyzing" | "organizing";

const STAGES: { id: AnalysisStage; label: string }[] = [
  { id: "optimizing", label: "이미지 최적화" },
  { id: "analyzing", label: "AI 분석 중" },
  { id: "organizing", label: "결과 정리" },
];

export function AnalysisProgress({
  stage,
  onCancel,
}: {
  stage: AnalysisStage;
  onCancel: () => void;
}) {
  const currentIndex = STAGES.findIndex((s) => s.id === stage);
  return (
    <div className="card space-y-4 p-5" role="status" aria-live="polite">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">재료를 찾고 있어요</h2>
        <button type="button" className="btn-ghost min-h-[36px] px-3" onClick={onCancel}>
          <X className="h-4 w-4" aria-hidden />
          취소
        </button>
      </div>
      <ol className="flex flex-wrap gap-2 text-sm">
        {STAGES.map((s, i) => (
          <li
            key={s.id}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1 ${
              i < currentIndex
                ? "bg-herb-soft text-herb-dark"
                : i === currentIndex
                  ? "bg-herb text-white"
                  : "bg-cream text-ink-muted"
            }`}
          >
            {i < currentIndex ? (
              <Check className="h-4 w-4" aria-hidden />
            ) : i === currentIndex ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : null}
            {s.label}
          </li>
        ))}
      </ol>
      <div className="space-y-2" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-14 rounded-lg" />
        ))}
      </div>
    </div>
  );
}
