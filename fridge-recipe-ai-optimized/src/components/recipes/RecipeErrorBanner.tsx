"use client";

import { AlertTriangle, Camera, RefreshCw, SlidersHorizontal, UserCog } from "lucide-react";
import Link from "next/link";
import type { RecipeErrorCode } from "@/types/recipes";

export interface RecipeDisplayError {
  code: RecipeErrorCode;
  message: string;
  retryAfterSec?: number;
}

/** title: 무엇이 잘못됐는지 / action: 사용자가 다음에 할 일 */
const GUIDE: Record<RecipeErrorCode, { title: string; action: string }> = {
  EMPTY_INGREDIENTS: {
    title: "추천받을 재료가 없어요",
    action: "위쪽 '보유 재료'에 재료를 1개 이상 추가하거나, '재료 다시 인식'으로 냉장고 사진을 올려 주세요.",
  },
  VALIDATION_ERROR: {
    title: "입력한 조건 중 허용 범위를 넘은 값이 있어요",
    action: "제외 재료·재료 이름이 너무 길거나 많지 않은지 확인해 주세요. 프로필에 등록한 알레르기·비선호 재료도 함께 적용돼요.",
  },
  INVALID_REQUEST: {
    title: "요청을 처리하지 못했어요",
    action: "페이지를 새로고침한 뒤 다시 추천받아 주세요. 계속되면 1단계에서 재료를 다시 확정해 주세요.",
  },
  PAYLOAD_TOO_LARGE: {
    title: "한 번에 보낼 수 있는 양을 넘었어요",
    action: "재료나 제외 재료 개수를 줄인 뒤 다시 추천받아 주세요.",
  },
  ALLERGY_VIOLATION_RETRY_FAILED: {
    title: "조건에 맞는 레시피를 찾지 못했어요",
    action: "제외 재료나 요리 조건을 조금 완화하거나 재료를 추가해 보세요.",
  },
  RATE_LIMITED: {
    title: "요청이 많아 잠시 쉬어가야 해요",
    action: "카운트다운이 끝나면 '다시 추천받기'를 눌러 주세요.",
  },
  TIMEOUT: {
    title: "AI 응답이 너무 오래 걸렸어요",
    action: "AI 서버가 붐비는 중일 수 있어요. 잠시 후 다시 추천받거나 조건을 단순하게 바꿔 보세요.",
  },
  UPSTREAM_MODEL_ERROR: {
    title: "AI가 잠시 응답하지 않아요",
    action: "일시적인 문제예요. 잠시 후 '다시 추천받기'를 눌러 주세요.",
  },
  PARSE_ERROR: {
    title: "AI 답변을 레시피로 정리하지 못했어요",
    action: "같은 조건으로 한 번 더 시도하면 대부분 해결돼요.",
  },
};

const DEFAULT_GUIDE = {
  title: "레시피를 불러오지 못했어요",
  action: "잠시 후 '다시 추천받기'를 눌러 주세요.",
};

/** 조건을 고쳐야 해결되는 오류 — '조건 수정하기' 버튼을 보여준다 */
const FIX_CONDITION_CODES: ReadonlySet<RecipeErrorCode> = new Set([
  "VALIDATION_ERROR",
  "PAYLOAD_TOO_LARGE",
]);

interface Props {
  error: RecipeDisplayError;
  cooldownSec: number;
  onRetry: () => void;
  onRelaxFilters?: () => void;
  /** 조건 영역으로 이동 (VALIDATION_ERROR·PAYLOAD_TOO_LARGE 시 노출) */
  onEditFilters?: () => void;
  /** 로그인 사용자면 프로필 설정 링크도 함께 노출 (알레르기·비선호는 프로필에서 관리) */
  showProfileLink?: boolean;
}

export function RecipeErrorBanner({
  error,
  cooldownSec,
  onRetry,
  onRelaxFilters,
  onEditFilters,
  showProfileLink = false,
}: Props) {
  const guide = GUIDE[error.code] ?? DEFAULT_GUIDE;
  const retryDisabled = cooldownSec > 0 || error.code === "EMPTY_INGREDIENTS";
  const detail = error.message?.trim();
  const needsConditionFix = FIX_CONDITION_CODES.has(error.code);

  return (
    <div role="alert" className="card border-amberwarn bg-amberwarn-soft p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 flex-none text-amberwarn" aria-hidden />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold text-ink">{guide.title}</p>
          {detail && detail !== guide.action && (
            <p className="text-sm text-ink" data-testid="recipe-error-detail">
              {detail}
            </p>
          )}
          <p className="text-sm text-ink-muted">{guide.action}</p>
          {cooldownSec > 0 && (
            <p className="text-sm font-medium text-amberwarn" data-testid="recipe-cooldown">
              {cooldownSec}초 후 다시 시도할 수 있어요
            </p>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {needsConditionFix && onEditFilters && (
          <button type="button" className="btn-primary" onClick={onEditFilters}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
            조건 수정하기
          </button>
        )}
        {error.code !== "EMPTY_INGREDIENTS" && (
          <button
            type="button"
            className={needsConditionFix ? "btn-secondary" : "btn-primary"}
            disabled={retryDisabled}
            onClick={onRetry}
          >
            <RefreshCw className="h-4 w-4" aria-hidden />
            다시 추천받기
          </button>
        )}
        {error.code === "ALLERGY_VIOLATION_RETRY_FAILED" && onRelaxFilters && (
          <button type="button" className="btn-secondary" onClick={onRelaxFilters}>
            조건 완화하기
          </button>
        )}
        {needsConditionFix && showProfileLink && (
          <Link href="/profile" className="btn-ghost">
            <UserCog className="h-4 w-4" aria-hidden />
            프로필 설정 열기
          </Link>
        )}
        {error.code === "INVALID_REQUEST" && (
          <button type="button" className="btn-secondary" onClick={() => window.location.reload()}>
            새로고침
          </button>
        )}
        {error.code === "EMPTY_INGREDIENTS" && (
          <Link href="/" className="btn-secondary">
            <Camera className="h-4 w-4" aria-hidden />
            재료 다시 인식
          </Link>
        )}
      </div>
    </div>
  );
}
