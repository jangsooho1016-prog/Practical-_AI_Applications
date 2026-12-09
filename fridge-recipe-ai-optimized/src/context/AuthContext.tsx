"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useFridge } from "@/context/FridgeContext";
import { PENDING_SAVE_STORAGE_KEY } from "@/lib/profile-constants";
import type { AuthUser, UserProfile } from "@/types/profile";
import type { GeneratedRecipe, SaveRecipeContext } from "@/types/recipes";

export interface PendingSaveIntent {
  recipe: GeneratedRecipe;
  context: SaveRecipeContext;
}

export interface AuthModalOptions {
  mode?: "login" | "signup" | "reset";
  reason?: string;
}

export interface GlobalToast {
  message: string;
  href?: string;
  linkLabel?: string;
}

export interface AuthContextValue {
  hasProvider: boolean;
  user: AuthUser | null;
  profile: UserProfile | null;
  loading: boolean;
  authUnavailable: boolean;
  authModalOpen: boolean;
  authModalMode: "login" | "signup" | "reset";
  authModalReason: string | null;
  onboardingOpen: boolean;
  hasPendingSave: boolean;
  savedTempIds: Record<string, string>; // tempId -> savedId
  openAuthModal: (opts?: AuthModalOptions) => void;
  closeAuthModal: () => void;
  queuePendingSave: (intent: PendingSaveIntent) => void;
  markTempSaved: (tempId: string, savedId: string) => void;
  showToast: (toast: GlobalToast) => void;
  clearToast: () => void;
  handleAuthSuccess: (payload: {
    user: AuthUser;
    profile: UserProfile | null;
    needsOnboarding?: boolean;
  }) => Promise<void>;
  finishOnboarding: (updatedProfile?: UserProfile | null) => Promise<void>;
  updateLocalProfile: (profile: UserProfile) => void;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
  /** 서버 호출 없이 로컬 세션 상태(사용자·저장 대기·재료 등)만 정리 — 계정 삭제 후 등에 사용 */
  clearLocalSession: () => void;
}

const NOOP_ASYNC = async () => undefined;

const FALLBACK_GUEST_AUTH: AuthContextValue = {
  hasProvider: false,
  user: null,
  profile: null,
  loading: false,
  authUnavailable: false,
  authModalOpen: false,
  authModalMode: "login",
  authModalReason: null,
  onboardingOpen: false,
  hasPendingSave: false,
  savedTempIds: {},
  openAuthModal: () => undefined,
  closeAuthModal: () => undefined,
  queuePendingSave: () => undefined,
  markTempSaved: () => undefined,
  showToast: () => undefined,
  clearToast: () => undefined,
  handleAuthSuccess: NOOP_ASYNC,
  finishOnboarding: NOOP_ASYNC,
  updateLocalProfile: () => undefined,
  refreshAuth: NOOP_ASYNC,
  logout: NOOP_ASYNC,
  clearLocalSession: () => undefined,
};

const AuthContext = createContext<AuthContextValue | null>(null);
/**
 * 토스트 상태는 별도 Context 로 분리한다. 토스트가 뜰 때마다 AuthContext 값이 바뀌면
 * useAuth() 를 쓰는 모든 화면이 재렌더되기 때문 (showToast/clearToast 는 안정 참조로 AuthContext 에 유지).
 */
const ToastStateContext = createContext<GlobalToast | null>(null);

function readPendingSave(): PendingSaveIntent | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_SAVE_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PendingSaveIntent;
  } catch {
    return null;
  }
}

function writePendingSave(intent: PendingSaveIntent | null) {
  if (typeof window === "undefined") return;
  try {
    if (intent) {
      window.sessionStorage.setItem(PENDING_SAVE_STORAGE_KEY, JSON.stringify(intent));
    } else {
      window.sessionStorage.removeItem(PENDING_SAVE_STORAGE_KEY);
    }
  } catch {
    // 무시
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { clearConfirmedIngredients } = useFridge();

  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authUnavailable, setAuthUnavailable] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"login" | "signup" | "reset">("login");
  const [authModalReason, setAuthModalReason] = useState<string | null>(null);
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  const [hasPendingSave, setHasPendingSave] = useState(false);
  const [savedTempIds, setSavedTempIds] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<GlobalToast | null>(null);

  const showToast = useCallback((next: GlobalToast) => {
    setToast(next);
  }, []);

  const clearToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const markTempSaved = useCallback((tempId: string, savedId: string) => {
    setSavedTempIds((prev) => ({ ...prev, [tempId]: savedId }));
  }, []);

  const flushPendingSave = useCallback(async () => {
    const pending = readPendingSave();
    if (!pending) return;
    writePendingSave(null);
    setHasPendingSave(false);

    try {
      const res = await fetch("/api/saved-recipes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pending),
      });
      if (res.status === 201) {
        const saved = (await res.json()) as { id: string; title: string };
        markTempSaved(pending.recipe.tempId, saved.id);
        showToast({
          message: `"${saved.title}" 레시피가 자동으로 저장되었어요!`,
          href: "/saved",
          linkLabel: "내 레시피 북 보기",
        });
      } else if (res.status === 409) {
        markTempSaved(pending.recipe.tempId, "existing");
        showToast({
          message: "이미 저장된 레시피예요.",
          href: "/saved",
          linkLabel: "내 레시피 북 보기",
        });
      } else {
        const err = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        showToast({
          message: err?.error?.message ?? "대기 중이던 레시피를 저장하지 못했어요.",
        });
      }
    } catch {
      showToast({ message: "네트워크 오류로 레시피 자동 저장에 실패했어요." });
    }
  }, [markTempSaved, showToast]);

  const refreshAuth = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) {
        setAuthUnavailable(true);
        setUser(null);
        setProfile(null);
        return;
      }
      const data = (await res.json()) as { user: AuthUser | null; profile: UserProfile | null };
      setAuthUnavailable(false);
      setUser(data.user);
      setProfile(data.profile);
    } catch {
      // T3-15: 인증/DB 장애 시 1·2단계 Guest 기능은 정상 동작
      setAuthUnavailable(true);
      setUser(null);
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setHasPendingSave(Boolean(readPendingSave()));
    void refreshAuth();
  }, [refreshAuth]);

  const openAuthModal = useCallback((opts?: AuthModalOptions) => {
    setAuthModalMode(opts?.mode ?? "login");
    setAuthModalReason(opts?.reason ?? null);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setAuthModalReason(null);
  }, []);

  const queuePendingSave = useCallback((intent: PendingSaveIntent) => {
    writePendingSave(intent);
    setHasPendingSave(true);
  }, []);

  const handleAuthSuccess = useCallback(
    async (payload: {
      user: AuthUser;
      profile: UserProfile | null;
      needsOnboarding?: boolean;
    }) => {
      setUser(payload.user);
      setProfile(payload.profile);
      setAuthUnavailable(false);
      setAuthModalOpen(false);
      setAuthModalReason(null);

      if (payload.needsOnboarding) {
        setOnboardingOpen(true);
        return;
      }
      await flushPendingSave();
    },
    [flushPendingSave],
  );

  const finishOnboarding = useCallback(
    async (updatedProfile?: UserProfile | null) => {
      if (updatedProfile) setProfile(updatedProfile);
      setOnboardingOpen(false);
      await flushPendingSave();
    },
    [flushPendingSave],
  );

  const updateLocalProfile = useCallback((next: UserProfile) => {
    setProfile(next);
  }, []);

  const clearLocalSession = useCallback(() => {
    setUser(null);
    setProfile(null);
    setSavedTempIds({});
    setOnboardingOpen(false);
    writePendingSave(null);
    setHasPendingSave(false);
    // FR-3.1: 로그아웃 시 1~2단계 진행 상태는 유지하지 않음
    clearConfirmedIngredients();
  }, [clearConfirmedIngredients]);

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // 무시
    }
    clearLocalSession();
  }, [clearLocalSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      hasProvider: true,
      user,
      profile,
      loading,
      authUnavailable,
      authModalOpen,
      authModalMode,
      authModalReason,
      onboardingOpen,
      hasPendingSave,
      savedTempIds,
      openAuthModal,
      closeAuthModal,
      queuePendingSave,
      markTempSaved,
      showToast,
      clearToast,
      handleAuthSuccess,
      finishOnboarding,
      updateLocalProfile,
      refreshAuth,
      logout,
      clearLocalSession,
    }),
    [
      user,
      profile,
      loading,
      authUnavailable,
      authModalOpen,
      authModalMode,
      authModalReason,
      onboardingOpen,
      hasPendingSave,
      savedTempIds,
      openAuthModal,
      closeAuthModal,
      queuePendingSave,
      markTempSaved,
      showToast,
      clearToast,
      handleAuthSuccess,
      finishOnboarding,
      updateLocalProfile,
      refreshAuth,
      logout,
      clearLocalSession,
    ],
  );

  return (
    <AuthContext.Provider value={value}>
      <ToastStateContext.Provider value={toast}>{children}</ToastStateContext.Provider>
    </AuthContext.Provider>
  );
}

/** 현재 전역 토스트 (토스트 표시 컴포넌트 전용) */
export function useGlobalToast(): GlobalToast | null {
  return useContext(ToastStateContext);
}

/** AuthProvider 밖(단위 테스트 등)에서도 안전한 Guest 기본값을 반환한다. */
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  return ctx ?? FALLBACK_GUEST_AUTH;
}
