"use client";

import { ArrowRight } from "lucide-react";

interface Props {
  count: number;
  onConfirm: () => void;
}

export function StickyConfirmBar({ count, onConfirm }: Props) {
  const disabled = count === 0;
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-end sm:gap-4 sm:px-6">
        {disabled && (
          <p className="text-center text-xs text-ink-muted sm:text-right">재료를 1개 이상 추가해 주세요</p>
        )}
        <button type="button" className="btn-primary w-full sm:w-auto sm:min-w-[320px]" disabled={disabled} onClick={onConfirm}>
          이 재료로 레시피 추천받기 ({count}개)
          <ArrowRight className="h-5 w-5" aria-hidden />
        </button>
      </div>
    </div>
  );
}
