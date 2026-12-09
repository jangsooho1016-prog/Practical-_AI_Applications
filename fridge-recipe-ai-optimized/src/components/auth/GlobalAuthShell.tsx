"use client";

import { CheckCircle2, X } from "lucide-react";
import Link from "next/link";
import { AuthModal } from "@/components/auth/AuthModal";
import { OnboardingModal } from "@/components/auth/OnboardingModal";
import { useAuth, useGlobalToast } from "@/context/AuthContext";

export function GlobalAuthShell() {
  return (
    <>
      <AuthModal />
      <OnboardingModal />
      <GlobalToastBanner />
    </>
  );
}

/** 토스트 상태만 구독 — 토스트가 바뀌어도 모달·다른 useAuth 소비자는 재렌더되지 않는다 */
function GlobalToastBanner() {
  const toast = useGlobalToast();
  const { clearToast } = useAuth();

  return (
    <>
      {toast && (
        <div
          role="status"
          data-testid="global-toast"
          className="fixed bottom-6 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-xl bg-ink px-4 py-3 text-sm text-white shadow-xl"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 flex-none text-emerald-300" aria-hidden />
            <span>{toast.message}</span>
          </span>
          <div className="flex flex-none items-center gap-2">
            {toast.href && (
              <Link
                href={toast.href}
                onClick={clearToast}
                className="font-semibold text-emerald-300 underline hover:text-emerald-200"
              >
                {toast.linkLabel ?? "보기"}
              </Link>
            )}
            <button
              type="button"
              onClick={clearToast}
              aria-label="알림 닫기"
              className="rounded p-1 hover:bg-white/10"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
