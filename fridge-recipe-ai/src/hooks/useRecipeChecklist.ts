"use client";

import { useCallback, useEffect, useState } from "react";
import { RECIPE_CHECKLIST_STORAGE_KEY } from "@/lib/recipe-constants";
import type { RecipeIngredientItem } from "@/types/recipes";

type ChecklistState = Record<string, boolean>;

function loadStoredState(): ChecklistState {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(RECIPE_CHECKLIST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as ChecklistState) : {};
  } catch {
    return {};
  }
}

function makeKey(recipeId: string, index: number, name: string): string {
  return `${recipeId}:${index}:${name}`;
}

/**
 * FR-2.4 & T2-13: 상세 화면 재료 체크리스트 상태를 세션 내(sessionStorage)에서 유지한다.
 * 기본값은 type === "owned" 인 항목만 체크된 상태다.
 */
export function useRecipeChecklist(recipeId: string) {
  const [state, setState] = useState<ChecklistState>(() => loadStoredState());

  useEffect(() => {
    setState(loadStoredState());
  }, [recipeId]);

  const isChecked = useCallback(
    (index: number, item: RecipeIngredientItem): boolean => {
      const key = makeKey(recipeId, index, item.name);
      if (key in state) return state[key];
      return item.type === "owned";
    },
    [recipeId, state],
  );

  const toggle = useCallback(
    (index: number, item: RecipeIngredientItem) => {
      const key = makeKey(recipeId, index, item.name);
      setState((prev) => {
        const current = key in prev ? prev[key] : item.type === "owned";
        const next = { ...prev, [key]: !current };
        try {
          window.sessionStorage.setItem(RECIPE_CHECKLIST_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // 저장소 접근 불가 시 메모리 상태만 유지
        }
        return next;
      });
    },
    [recipeId],
  );

  return { isChecked, toggle };
}
