"use client";

import { AlertTriangle } from "lucide-react";
import type { ApiErrorCode } from "@/types/ingredients";

export interface DisplayError {
  code: ApiErrorCode;
  message: string;
  retryAfterSec?: number;
  /** 코드 기본 제목 대신 보여줄 제목 (예: 샘플 사진 로드 실패) */
  title?: string;
}

/** title: 무엇이 잘못됐는지 / action: 사용자가 다음에 할 일 */
const GUIDE: Record<ApiErrorCode, { title: string; action: string }> = {
  INVALID_FILE_TYPE: {
    title: "지원하지 않는 사진 형식이에요",
    action: "JPG, PNG, WebP 형식의 사진을 다시 선택해 주세요.",
  },
  INVALID_REQUEST: {
    title: "사진을 전송하지 못했어요",
    action: "페이지를 새로고침한 뒤 사진을 다시 올려 주세요.",
  },
  FILE_TOO_LARGE: {
    title: "사진 용량이 너무 커요",
    action: "10MB 이하 사진을 선택하거나 해상도를 낮춰 다시 찍어 주세요.",
  },
  NOT_FOOD_IMAGE: {
    title: "식재료가 잘 보이지 않아요",
    action: "냉장고 칸 안의 재료가 잘 보이도록 밝은 곳에서 다시 찍어 주세요.",
  },
  RATE_LIMITED: {
    title: "요청이 많아 잠시 쉬어가야 해요",
    action: "카운트다운이 끝나면 '다시 시도'를 눌러 주세요.",
  },
  UPSTREAM_MODEL_ERROR: {
    title: "AI가 잠시 응답하지 않아요",
    action: "일시적인 문제예요. 잠시 후 '다시 시도'를 눌러 주세요.",
  },
  PARSE_ERROR: {
    title: "분석 결과를 정리하지 못했어요",
    action: "같은 사진으로 한 번 더 분석하면 대부분 해결돼요.",
  },
};

const DEFAULT_GUIDE = { title: "문제가 발생했어요", action: "잠시 후 다시 시도해 주세요." };

interface Props {
  error: DisplayError;
  cooldownSec: number;
  canRetry: boolean;
  onRetry: () => void;
  onPickAnother: () => void;
}

export function ErrorBanner({ error, cooldownSec, canRetry, onRetry, onPickAnother }: Props) {
  const guide = GUIDE[error.code] ?? DEFAULT_GUIDE;
  const retryBlocked = cooldownSec > 0;
  const detail = error.message?.trim();
  return (
    <div role="alert" className="card border-amberwarn bg-amberwarn-soft p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 flex-none text-amberwarn" aria-hidden />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold">{error.title ?? guide.title}</p>
          {detail && detail !== guide.action && (
            <p className="text-sm text-ink" data-testid="error-detail">
              {detail}
            </p>
          )}
          {!error.title && <p className="text-sm text-ink-muted">{guide.action}</p>}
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
