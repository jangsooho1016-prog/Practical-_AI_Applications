"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { SESSION_STORAGE_KEY } from "@/lib/constants";
import type { ConfirmedIngredient } from "@/types/ingredients";

interface FridgeContextValue {
  confirmedIngredients: ConfirmedIngredient[];
  hydrated: boolean;
  setConfirmedIngredients: (items: ConfirmedIngredient[]) => void;
  clearConfirmedIngredients: () => void;
}

const FridgeContext = createContext<FridgeContextValue | null>(null);

export function FridgeProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ConfirmedIngredient[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ConfirmedIngredient[];
        if (Array.isArray(parsed)) setItems(parsed);
      }
    } catch {
      // 저장소 접근 불가 시 무시
    }
    setHydrated(true);
  }, []);

  const setConfirmedIngredients = useCallback((next: ConfirmedIngredient[]) => {
    setItems(next);
    try {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // 무시
    }
  }, []);

  const clearConfirmedIngredients = useCallback(() => {
    setItems([]);
    try {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // 무시
    }
  }, []);

  const value = useMemo(
    () => ({ confirmedIngredients: items, hydrated, setConfirmedIngredients, clearConfirmedIngredients }),
    [items, hydrated, setConfirmedIngredients, clearConfirmedIngredients],
  );

  return <FridgeContext.Provider value={value}>{children}</FridgeContext.Provider>;
}

export function useFridge(): FridgeContextValue {
  const ctx = useContext(FridgeContext);
  if (!ctx) throw new Error("useFridge는 FridgeProvider 안에서만 사용할 수 있습니다.");
  return ctx;
}
