"use client";

import { Check, Clock, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { RECIPE_DEADLINE_MS } from "@/lib/recipe-constants";

export type RecipeGenerationStage = "analyzing" | "crafting" | "organizing";

/** 서버 요청 전체 데드라인(초) — 이 시간을 넘기면 서버가 시간 초과로 응답한다 */
const MAX_WAIT_SEC = Math.ceil(RECIPE_DEADLINE_MS / 1000);
/** 이 시간이 지나면 "붐비는 중" 안내로 바꾼다 */
const SLOW_NOTICE_SEC = 30;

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
  // 생성 시작(이 컴포넌트 마운트) 이후 경과 시간
  const [elapsedSec, setElapsedSec] = useState(0);
  useEffect(() => {
    const startedAt = Date.now();
    const t = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const slow = elapsedSec >= SLOW_NOTICE_SEC;
  const progressPct = Math.min(95, Math.round((elapsedSec / MAX_WAIT_SEC) * 100));

  return (
    <div className="space-y-4">
      <div className="card space-y-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <div role="status" aria-live="polite">
            <h2 className="text-base font-bold">맞춤 레시피 3가지를 만들고 있어요</h2>
            <p className="text-xs text-ink-muted" data-testid="recipe-progress-hint">
              {slow
                ? `AI 서버가 붐비는 것 같아요. 조금만 더 기다려 주세요 (최대 약 ${MAX_WAIT_SEC}초).`
                : `보통 20~40초, 붐빌 때는 최대 약 ${MAX_WAIT_SEC}초까지 걸릴 수 있어요.`}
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
        <div className="space-y-1.5">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-cream" aria-hidden>
            <div
              className="h-full rounded-full bg-herb transition-[width] duration-1000 ease-linear"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p
            className="flex items-center gap-1 text-xs text-ink-muted"
            aria-live="off"
            data-testid="recipe-elapsed"
          >
            <Clock className="h-3.5 w-3.5" aria-hidden />
            {elapsedSec}초 경과
          </p>
        </div>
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
