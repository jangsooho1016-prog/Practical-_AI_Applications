"use client";

import { Check, Loader2, X } from "lucide-react";

export type RecipeGenerationStage = "analyzing" | "crafting" | "organizing";

const STAGES: { id: RecipeGenerationStage; label: string }[] = [
  { id: "analyzing", label: "재료 분석" },
  { id: "crafting", label: "레시피 구상" },
  { id: "organizing", label: "결과 정리" },
];

export function RecipeGenerationProgress({
  stage,
  onCancel,
}: {
  stage: RecipeGenerationStage;
  onCancel: () => void;
}) {
  const currentIndex = STAGES.findIndex((s) => s.id === stage);
  return (
    <div className="space-y-4" role="status" aria-live="polite">
      <div className="card space-y-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold">맞춤 레시피 3가지를 만들고 있어요</h2>
            <p className="text-xs text-ink-muted">
              무료 AI 모델 특성상 10~30초 정도 걸릴 수 있어요.
            </p>
          </div>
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
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3" aria-hidden>
        {[0, 1, 2].map((i) => (
          <div key={i} className="card space-y-3 p-5">
            <div className="skeleton h-6 w-2/3 rounded" />
            <div className="skeleton h-4 w-full rounded" />
            <div className="skeleton h-4 w-4/5 rounded" />
            <div className="skeleton h-8 w-full rounded-lg" />
            <div className="skeleton h-10 w-full rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}
