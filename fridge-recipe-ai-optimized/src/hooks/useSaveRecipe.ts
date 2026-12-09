"use client";

import { useCallback, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import type { GeneratedRecipe, SaveRecipeContext } from "@/types/recipes";

export interface SaveRecipeActionResult {
  saved: boolean;
  requiresAuth: boolean;
  message: string;
  savedId?: string;
}

export interface UseSaveRecipeResult {
  save: (recipe: GeneratedRecipe, context: SaveRecipeContext) => Promise<SaveRecipeActionResult>;
  isSaving: boolean;
  isSaved: (tempId: string) => boolean;
  notice: string | null;
  clearNotice: () => void;
}

/**
 * 3단계 실제 레시피 저장 훅.
 * - 비로그인 / 401: Pending Save Intent 저장 후 로그인 모달 오픈 (T3-01, T3-11)
 * - Auth/DB 장애 시: Guest 기능 유지 + 일시적 저장 불가 안내 (T3-15)
 * - AuthProvider 미마운트(2단계 단독 테스트): 기존 3단계 로그인 연동 안내 유지
 */
export function useSaveRecipe(): UseSaveRecipeResult {
  const auth = useAuth();
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // 같은 레시피에 대한 중복 저장 요청 차단 (연타·동시 클릭)
  const inFlightRef = useRef<Set<string>>(new Set());

  const save = useCallback(
    async (
      recipe: GeneratedRecipe,
      context: SaveRecipeContext,
    ): Promise<SaveRecipeActionResult> => {
      if (!auth.hasProvider) {
        const message =
          "레시피 저장은 3단계 로그인 연동 후 사용할 수 있어요. 로그인하면 나만의 레시피 북에 영구 저장됩니다.";
        setNotice(message);
        return { saved: false, requiresAuth: true, message };
      }

      if (auth.authUnavailable) {
        const message =
          "일시적으로 저장 기능을 사용할 수 없어요. 재료 인식과 레시피 추천은 계속 이용하실 수 있어요.";
        setNotice(message);
        return { saved: false, requiresAuth: false, message };
      }

      if (!auth.user) {
        auth.queuePendingSave({ recipe, context });
        auth.openAuthModal({
          mode: "login",
          reason: "로그인하면 선택한 레시피가 자동으로 저장돼요.",
        });
        const message = "로그인하면 선택한 레시피가 자동으로 저장돼요.";
        setNotice(message);
        return { saved: false, requiresAuth: true, message };
      }

      if (inFlightRef.current.has(recipe.tempId)) {
        return { saved: false, requiresAuth: false, message: "저장 중이에요." };
      }
      if (auth.savedTempIds[recipe.tempId]) {
        return { saved: true, requiresAuth: false, message: "이미 저장된 레시피예요." };
      }

      inFlightRef.current.add(recipe.tempId);
      setIsSaving(true);
      try {
        const res = await fetch("/api/saved-recipes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ recipe, context }),
        });

        if (res.status === 201) {
          const created = (await res.json()) as { id: string; title: string };
          auth.markTempSaved(recipe.tempId, created.id);
          const message = `"${created.title}" 레시피를 저장했어요!`;
          setNotice(message);
          auth.showToast({ message, href: "/saved", linkLabel: "내 레시피 북 보기" });
          return { saved: true, requiresAuth: false, message, savedId: created.id };
        }

        if (res.status === 401) {
          auth.queuePendingSave({ recipe, context });
          auth.openAuthModal({
            mode: "login",
            reason: "세션이 만료되었어요. 다시 로그인하면 레시피가 자동 저장돼요.",
          });
          const message = "세션이 만료되어 다시 로그인이 필요해요.";
          setNotice(message);
          return { saved: false, requiresAuth: true, message };
        }

        const err = (await res.json().catch(() => null)) as {
          error?: { code?: string; message?: string };
        } | null;

        if (res.status === 409) {
          auth.markTempSaved(recipe.tempId, "existing");
          const message = err?.error?.message ?? "이미 저장된 레시피예요.";
          setNotice(message);
          return { saved: true, requiresAuth: false, message };
        }

        const message = err?.error?.message ?? "레시피를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.";
        setNotice(message);
        return { saved: false, requiresAuth: false, message };
      } catch {
        const message = "일시적으로 저장 기능을 사용할 수 없어요. 네트워크 상태를 확인해 주세요.";
        setNotice(message);
        return { saved: false, requiresAuth: false, message };
      } finally {
        inFlightRef.current.delete(recipe.tempId);
        setIsSaving(inFlightRef.current.size > 0);
      }
    },
    [auth],
  );

  const isSaved = useCallback(
    (tempId: string) => Boolean(auth.savedTempIds[tempId]),
    [auth.savedTempIds],
  );

  const clearNotice = useCallback(() => setNotice(null), []);

  return { save, isSaving, isSaved, notice, clearNotice };
}
