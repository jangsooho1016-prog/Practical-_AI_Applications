"use client";

import { Info, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IngredientCard } from "@/components/IngredientCard";
import { ManualIngredientInput } from "@/components/ManualIngredientInput";
import { CATEGORY_ORDER, UNDO_TIMEOUT_MS } from "@/lib/constants";
import { makeManualIngredient, sortIngredients } from "@/lib/ingredient-utils";
import type { EditableIngredient } from "@/types/ingredients";

interface Props {
  ingredients: EditableIngredient[];
  notes: string | null;
  onChange: (next: EditableIngredient[]) => void;
}

interface DeletedEntry {
  item: EditableIngredient;
  index: number;
}

export function IngredientListPanel({ ingredients, notes, onChange }: Props) {
  const [sortMode, setSortMode] = useState<"confidence" | "category">("confidence");
  const [deleted, setDeleted] = useState<DeletedEntry | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const sorted = useMemo(
    () => sortIngredients(ingredients, sortMode, CATEGORY_ORDER),
    [ingredients, sortMode],
  );

  const handleDelete = useCallback(
    (id: string) => {
      const index = ingredients.findIndex((i) => i.id === id);
      if (index === -1) return;
      setDeleted({ item: ingredients[index], index });
      onChange(ingredients.filter((i) => i.id !== id));
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setDeleted(null), UNDO_TIMEOUT_MS);
    },
    [ingredients, onChange],
  );

  function handleUndo() {
    if (!deleted) return;
    const next = [...ingredients];
    next.splice(Math.min(deleted.index, next.length), 0, deleted.item);
    onChange(next);
    setDeleted(null);
    if (timerRef.current) clearTimeout(timerRef.current);
  }

  function handleUpdate(updated: EditableIngredient) {
    onChange(ingredients.map((i) => (i.id === updated.id ? updated : i)));
  }

  const lowCount = ingredients.filter((i) => i.confidence === "low").length;

  return (
    <section className="space-y-4" aria-labelledby="result-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="result-heading" className="text-lg font-bold">
            인식된 재료 <span className="text-herb">{ingredients.length}개</span>
          </h2>
          {lowCount > 0 && (
            <p className="text-xs text-amberwarn">확인이 필요한 재료가 {lowCount}개 있어요.</p>
          )}
        </div>
        <div className="inline-flex rounded-lg border border-line bg-white p-0.5 text-sm" role="group" aria-label="정렬">
          {(
            [
              ["confidence", "신뢰도순"],
              ["category", "카테고리순"],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              aria-pressed={sortMode === mode}
              onClick={() => setSortMode(mode)}
              className={`min-h-[40px] rounded-md px-3 font-medium ${
                sortMode === mode ? "bg-herb text-white" : "text-ink-muted hover:bg-cream"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {notes && (
        <div className="flex items-start gap-2 rounded-lg border border-line bg-white p-3 text-sm" role="note">
          <Info className="mt-0.5 h-4 w-4 flex-none text-herb" aria-hidden />
          <p>
            <span className="font-medium">AI 참고사항:</span> {notes}
            <span className="block text-xs text-ink-muted">사진이 어둡거나 일부만 보인다면 다시 촬영해 보세요.</span>
          </p>
        </div>
      )}

      <ManualIngredientInput
        existingNames={ingredients.map((i) => i.name)}
        onAdd={(name, category) => onChange([...ingredients, makeManualIngredient(name, category)])}
      />

      {ingredients.length === 0 ? (
        <div className="card p-6 text-center" data-testid="empty-state">
          <p className="font-semibold">재료를 찾지 못했어요</p>
          <p className="mt-1 text-sm text-ink-muted">위 입력창에서 재료를 직접 추가해 주세요.</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {sorted.map((item) => (
            <IngredientCard key={item.id} item={item} onUpdate={handleUpdate} onDelete={handleDelete} />
          ))}
        </ul>
      )}

      {deleted && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-lg bg-ink px-4 py-2 text-sm text-white shadow-lg"
        >
          <span>&ldquo;{deleted.item.name}&rdquo; 삭제됨</span>
          <button
            type="button"
            onClick={handleUndo}
            className="flex min-h-[36px] items-center gap-1 rounded-md px-2 font-semibold text-emerald-300 hover:bg-white/10"
          >
            <Undo2 className="h-4 w-4" aria-hidden />
            실행 취소
          </button>
        </div>
      )}
    </section>
  );
}
