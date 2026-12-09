"use client";

import { AlertTriangle } from "lucide-react";
import type { ApiErrorCode } from "@/types/ingredients";

export interface DisplayError {
  code: ApiErrorCode;
  message: string;
  retryAfterSec?: number;
}

const GUIDE: Record<ApiErrorCode, { title: string; hint: string }> = {
  INVALID_FILE_TYPE: { title: "지원하지 않는 형식이에요", hint: "JPG, PNG, WebP 사진만 가능해요." },
  FILE_TOO_LARGE: { title: "사진 용량이 너무 커요", hint: "10MB 이하 사진을 사용해 주세요." },
  NOT_FOOD_IMAGE: { title: "식재료 사진이 아닌 것 같아요", hint: "냉장고 내부 사진을 올려주세요." },
  RATE_LIMITED: { title: "요청이 많아요", hint: "잠시 기다린 뒤 다시 시도해 주세요." },
  UPSTREAM_MODEL_ERROR: { title: "AI 모델 오류", hint: "일시적인 오류예요. 다시 시도해 주세요." },
  PARSE_ERROR: { title: "결과를 해석하지 못했어요", hint: "다시 분석해 주세요." },
};

interface Props {
  error: DisplayError;
  cooldownSec: number;
  canRetry: boolean;
  onRetry: () => void;
  onPickAnother: () => void;
}

export function ErrorBanner({ error, cooldownSec, canRetry, onRetry, onPickAnother }: Props) {
  const guide = GUIDE[error.code];
  const retryBlocked = cooldownSec > 0;
  return (
    <div role="alert" className="card border-amberwarn bg-amberwarn-soft p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 flex-none text-amberwarn" aria-hidden />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold">{guide.title}</p>
          <p className="text-sm text-ink-muted">{error.message || guide.hint}</p>
          {retryBlocked && (
            <p className="text-sm font-medium text-amberwarn" data-testid="cooldown">
              {cooldownSec}초 후 다시 시도할 수 있어요
            </p>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {canRetry && (
          <button type="button" className="btn-primary" disabled={retryBlocked} onClick={onRetry}>
            다시 시도
          </button>
        )}
        <button type="button" className="btn-secondary" onClick={onPickAnother}>
          다른 사진 선택
        </button>
      </div>
    </div>
  );
}
