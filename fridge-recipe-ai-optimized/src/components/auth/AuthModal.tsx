"use client";

import { BookmarkCheck, KeyRound, Loader2, LogIn, UserPlus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useModalA11y } from "@/hooks/useModalA11y";
import {
  describeHttpError,
  getRetryAfterSec,
  NETWORK_ERROR_MESSAGE,
  rateLimitMessage,
  readJsonSafe,
  type ApiErrorBody,
} from "@/lib/client-errors";
import type { AuthUser, UserProfile } from "@/types/profile";

export function AuthModal() {
  const {
    authModalOpen,
    authModalMode,
    authModalReason,
    hasPendingSave,
    closeAuthModal,
    handleAuthSuccess,
  } = useAuth();

  const [mode, setMode] = useState<"login" | "signup" | "reset">(authModalMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetRequested, setResetRequested] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  // 429(요청 과다) 시 남은 대기 시간 — 0 이 될 때까지 제출 버튼을 막고 카운트다운을 보여준다.
  const [cooldownSec, setCooldownSec] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (authModalOpen) {
      setMode(authModalMode);
      setError(null);
      setInfo(null);
      setResetRequested(false);
    }
  }, [authModalOpen, authModalMode]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = setTimeout(() => setCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldownSec]);

  useModalA11y({
    open: authModalOpen,
    containerRef: dialogRef,
    onClose: closeAuthModal,
    initialFocusSelector: "input",
  });

  if (!authModalOpen) return null;

  function switchMode(next: "login" | "signup" | "reset") {
    setMode(next);
    setError(null);
    setInfo(null);
    setCooldownSec(0);
  }

  /** 실패 응답 처리: 429 는 카운트다운, 그 외는 원인·다음 행동을 알려주는 문구 */
  function showFailure(res: Response, data: ApiErrorBody | null, fallback: string) {
    if (res.status === 429) {
      setError(null);
      setCooldownSec(getRetryAfterSec(res, data) ?? 30);
      return;
    }
    setError(describeHttpError(res, data, fallback));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      if (mode === "login") {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const data = await readJsonSafe<
          ApiErrorBody & { user?: AuthUser; profile?: UserProfile | null; needsOnboarding?: boolean }
        >(res);
        if (!res.ok || !data?.user) {
          showFailure(res, data, "로그인하지 못했어요. 이메일과 비밀번호를 확인해 주세요.");
          return;
        }
        await handleAuthSuccess({
          user: data.user,
          profile: data.profile ?? null,
          needsOnboarding: Boolean(data.needsOnboarding),
        });
        setPassword("");
      } else if (mode === "signup") {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            password,
            ...(nickname.trim() ? { nickname: nickname.trim() } : {}),
          }),
        });
        const data = await readJsonSafe<
          ApiErrorBody & { user?: AuthUser; profile?: UserProfile | null; needsOnboarding?: boolean }
        >(res);
        if (!res.ok || !data?.user) {
          showFailure(res, data, "회원가입하지 못했어요. 입력한 내용을 확인해 주세요.");
          return;
        }
        await handleAuthSuccess({
          user: data.user,
          profile: data.profile ?? null,
          needsOnboarding: true,
        });
        setPassword("");
      } else if (!resetRequested) {
        const res = await fetch("/api/auth/reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "request", email }),
        });
        const data = await readJsonSafe<
          ApiErrorBody & { message?: string; devResetToken?: string }
        >(res);
        if (!res.ok || !data) {
          showFailure(res, data, "재설정 요청을 처리하지 못했어요. 이메일을 확인해 주세요.");
          return;
        }
        setResetRequested(true);
        if (data.devResetToken) {
          setResetToken(data.devResetToken);
          setInfo("로컬 개발 환경용 재설정 토큰이 자동 입력되었어요. 새 비밀번호를 설정해 주세요.");
        } else {
          setInfo(data.message ?? "비밀번호 재설정 안내를 발송했어요.");
        }
      } else {
        const res = await fetch("/api/auth/reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "confirm", token: resetToken, newPassword }),
        });
        const data = await readJsonSafe<ApiErrorBody & { message?: string }>(res);
        if (!res.ok) {
          showFailure(
            res,
            data,
            "비밀번호를 바꾸지 못했어요. 재설정 토큰이 만료되었다면 다시 발급받아 주세요.",
          );
          return;
        }
        setInfo(data?.message ?? "비밀번호가 변경되었어요. 새 비밀번호로 로그인해 주세요.");
        setMode("login");
        setPassword("");
        setNewPassword("");
        setResetRequested(false);
      }
    } catch {
      // fetch 자체가 실패한 경우만 연결 문제로 안내 (응답 파싱 실패는 위에서 따로 처리)
      setError(NETWORK_ERROR_MESSAGE);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAuthModal();
      }}
    >
      <div
        ref={dialogRef}
        className="card w-full max-w-md overflow-hidden bg-white shadow-2xl outline-none"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 id="auth-modal-title" className="text-lg font-bold text-ink">
            {mode === "login"
              ? "로그인"
              : mode === "signup"
                ? "회원가입"
                : "비밀번호 재설정"}
          </h2>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="닫기"
            className="btn-ghost h-10 w-10 min-h-0 px-0"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {(hasPendingSave || authModalReason) && (
            <div
              data-testid="pending-save-banner"
              className="flex items-start gap-2 rounded-lg border border-herb/30 bg-herb-soft p-3 text-xs font-medium text-herb-dark"
            >
              <BookmarkCheck className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
              <span>{authModalReason ?? "로그인하면 선택한 레시피가 자동으로 저장돼요."}</span>
            </div>
          )}

          {mode !== "reset" && (
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-line bg-cream p-1">
              <button
                type="button"
                onClick={() => switchMode("login")}
                className={`min-h-[40px] rounded-md text-sm font-semibold ${
                  mode === "login" ? "bg-herb text-white" : "text-ink-muted hover:bg-white"
                }`}
              >
                로그인
              </button>
              <button
                type="button"
                onClick={() => switchMode("signup")}
                className={`min-h-[40px] rounded-md text-sm font-semibold ${
                  mode === "signup" ? "bg-herb text-white" : "text-ink-muted hover:bg-white"
                }`}
              >
                회원가입
              </button>
            </div>
          )}

          <form onSubmit={onSubmit} className="space-y-3.5">
            {mode === "signup" && (
              <label className="block space-y-1 text-xs font-semibold text-ink-muted">
                <span>닉네임 (선택, 2~20자)</span>
                <input
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="비워두면 이메일 앞부분으로 설정돼요"
                  className="min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
                />
              </label>
            )}

            {!(mode === "reset" && resetRequested) && (
              <label className="block space-y-1 text-xs font-semibold text-ink-muted">
                <span>이메일</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="chef@example.com"
                  className="min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
                />
              </label>
            )}

            {mode !== "reset" && (
              <label className="block space-y-1 text-xs font-semibold text-ink-muted">
                <span>비밀번호</span>
                <input
                  type="password"
                  required
                  minLength={mode === "signup" ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "signup" ? "영문+숫자 포함 8자 이상" : "비밀번호 입력"}
                  className="min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
                />
              </label>
            )}

            {mode === "reset" && resetRequested && (
              <>
                <label className="block space-y-1 text-xs font-semibold text-ink-muted">
                  <span>재설정 토큰</span>
                  <input
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
                  />
                </label>
                <label className="block space-y-1 text-xs font-semibold text-ink-muted">
                  <span>새 비밀번호 (영문+숫자 8자 이상)</span>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
                  />
                </label>
              </>
            )}

            {error && (
              <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs font-medium text-red-700">
                {error}
              </p>
            )}
            {cooldownSec > 0 && (
              <p
                role="status"
                data-testid="auth-cooldown"
                className="rounded-lg bg-amberwarn-soft p-2.5 text-xs font-medium text-amberwarn"
              >
                {rateLimitMessage(cooldownSec)}
              </p>
            )}
            {info && (
              <p role="status" className="rounded-lg bg-herb-soft p-2.5 text-xs font-medium text-herb-dark">
                {info}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || cooldownSec > 0}
              aria-busy={submitting}
              className="btn-primary w-full"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : mode === "login" ? (
                <LogIn className="h-4 w-4" aria-hidden />
              ) : mode === "signup" ? (
                <UserPlus className="h-4 w-4" aria-hidden />
              ) : (
                <KeyRound className="h-4 w-4" aria-hidden />
              )}
              {mode === "login"
                ? "로그인"
                : mode === "signup"
                  ? "가입하고 시작하기"
                  : resetRequested
                    ? "비밀번호 변경"
                    : "재설정 토큰 발급"}
            </button>
          </form>

          <div className="flex justify-center pt-1 text-xs text-ink-muted">
            {mode === "login" ? (
              <button
                type="button"
                onClick={() => switchMode("reset")}
                className="underline hover:text-herb"
              >
                비밀번호를 잊으셨나요?
              </button>
            ) : mode === "reset" ? (
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="underline hover:text-herb"
              >
                로그인으로 돌아가기
              </button>
            ) : (
              <span>냉장고 원본 사진은 서버에 저장되지 않아요.</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
