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

/** sessionStorage 에 보관할 최대 체크 항목 수 — 추천마다 새 tempId 가 생겨 키가 무한히 쌓이는 것을 방지 */
export const RECIPE_CHECKLIST_MAX_ENTRIES = 300;

/** 오래된 항목부터 제거 (객체 문자열 키는 삽입 순서를 유지하므로 LRU 처럼 동작) */
function trimOldest(state: ChecklistState): ChecklistState {
  const keys = Object.keys(state);
  if (keys.length <= RECIPE_CHECKLIST_MAX_ENTRIES) return state;
  const keep = keys.slice(keys.length - RECIPE_CHECKLIST_MAX_ENTRIES);
  const trimmed: ChecklistState = {};
  for (const k of keep) trimmed[k] = state[k];
  return trimmed;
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
        // 갱신한 키를 맨 뒤로 옮겨 최근 사용 순서를 유지한 뒤 상한 초과분을 잘라낸다
        const { [key]: _old, ...rest } = prev;
        const next = trimOldest({ ...rest, [key]: !current });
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
