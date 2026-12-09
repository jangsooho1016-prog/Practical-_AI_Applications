"use client";

import { AlertTriangle } from "lucide-react";
import type { RecipeErrorCode } from "@/types/recipes";

export interface RecipeDisplayError {
  code: RecipeErrorCode;
  message: string;
  retryAfterSec?: number;
}

const GUIDE: Record<RecipeErrorCode, { title: string; hint: string }> = {
  EMPTY_INGREDIENTS: {
    title: "재료가 필요해요",
    hint: "재료를 1개 이상 입력한 뒤 다시 시도해 주세요.",
  },
  ALLERGY_VIOLATION_RETRY_FAILED: {
    title: "조건에 맞는 레시피를 찾지 못했어요",
    hint: "제외 재료나 요리 조건을 조금 완화하거나 재료를 추가해 보세요.",
  },
  RATE_LIMITED: {
    title: "요청이 많아 잠시 쉬어가야 해요",
    hint: "카운트다운이 끝나면 다시 추천받을 수 있어요.",
  },
  TIMEOUT: {
    title: "응답 시간이 초과되었어요",
    hint: "잠시 후 다시 시도해 주세요.",
  },
  UPSTREAM_MODEL_ERROR: {
    title: "AI 모델에 일시적인 오류가 발생했어요",
    hint: "잠시 후 다시 시도해 주세요.",
  },
  PARSE_ERROR: {
    title: "레시피 결과를 해석하지 못했어요",
    hint: "다시 추천받기를 눌러 주세요.",
  },
};

interface Props {
  error: RecipeDisplayError;
  cooldownSec: number;
  onRetry: () => void;
  onRelaxFilters?: () => void;
}

export function RecipeErrorBanner({ error, cooldownSec, onRetry, onRelaxFilters }: Props) {
  const guide = GUIDE[error.code];
  const retryDisabled = cooldownSec > 0 || error.code === "EMPTY_INGREDIENTS";

  return (
    <div role="alert" className="card border-amberwarn bg-amberwarn-soft p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 flex-none text-amberwarn" aria-hidden />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold text-ink">{guide.title}</p>
          <p className="text-sm text-ink-muted">{error.message || guide.hint}</p>
          {cooldownSec > 0 && (
            <p className="text-sm font-medium text-amberwarn" data-testid="recipe-cooldown">
              {cooldownSec}초 후 다시 시도할 수 있어요
            </p>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {error.code !== "EMPTY_INGREDIENTS" && (
          <button type="button" className="btn-primary" disabled={retryDisabled} onClick={onRetry}>
            다시 추천받기
          </button>
        )}
        {error.code === "ALLERGY_VIOLATION_RETRY_FAILED" && onRelaxFilters && (
          <button type="button" className="btn-secondary" onClick={onRelaxFilters}>
            조건 완화하기
          </button>
        )}
      </div>
    </div>
  );
}
