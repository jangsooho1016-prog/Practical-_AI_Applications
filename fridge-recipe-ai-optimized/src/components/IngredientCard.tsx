"use client";

import {
  Apple,
  Beef,
  Check,
  Egg,
  Fish,
  Leaf,
  Package,
  Pencil,
  Soup,
  Sprout,
  Trash2,
  Wheat,
  X,
  CupSoda,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { CATEGORY_META, CATEGORY_ORDER, MAX_INGREDIENT_QUANTITY_LENGTH } from "@/lib/constants";
import { cleanName, isValidName } from "@/lib/ingredient-utils";
import type { EditableIngredient, IngredientCategory } from "@/types/ingredients";

const ICONS: Record<IngredientCategory, LucideIcon> = {
  vegetable: Leaf,
  fruit: Apple,
  meat: Beef,
  seafood: Fish,
  dairy_egg: Egg,
  grain_noodle: Wheat,
  seasoning: Sprout,
  processed: Soup,
  beverage: CupSoda,
  other: Package,
};

const CONFIDENCE_LABEL = { high: "확실", medium: "보통", low: "확인 필요" } as const;

const CONFIDENCE_STYLE = {
  high: "bg-herb-soft text-herb-dark",
  medium: "bg-stone-100 text-stone-700",
  low: "bg-amberwarn text-white",
} as const;

interface Props {
  item: EditableIngredient;
  onUpdate: (next: EditableIngredient) => void;
  onDelete: (id: string) => void;
}

export function IngredientCard({ item, onUpdate, onDelete }: Props) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(item.name);
  const [quantity, setQuantity] = useState(item.quantity ?? "");
  const [category, setCategory] = useState<IngredientCategory>(item.category);
  const [error, setError] = useState<string | null>(null);

  const Icon = ICONS[item.category];
  const isLow = item.confidence === "low";

  function startEdit() {
    setName(item.name);
    setQuantity(item.quantity ?? "");
    setCategory(item.category);
    setError(null);
    setEditing(true);
  }

  function save() {
    const cleaned = cleanName(name);
    if (!isValidName(cleaned)) {
      setError("이름은 공백 제외 1~30자로 입력해 주세요.");
      return;
    }
    onUpdate({
      ...item,
      name: cleaned,
      category,
      quantity: quantity.trim() ? quantity.trim() : null,
      // 사용자가 직접 확인/수정한 항목은 신뢰도를 높인다
      confidence: "high",
    });
    setEditing(false);
  }

  if (editing) {
    return (
      <li className="card space-y-3 border-herb p-3" data-testid="ingredient-card-editing">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="text-xs font-medium text-ink-muted">
            이름
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-line px-3 text-sm text-ink"
              aria-label="재료 이름"
            />
          </label>
          <label className="text-xs font-medium text-ink-muted">
            수량
            <input
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              maxLength={MAX_INGREDIENT_QUANTITY_LENGTH}
              placeholder="예: 3개"
              className="mt-1 min-h-[44px] w-full rounded-lg border border-line px-3 text-sm text-ink"
              aria-label="재료 수량"
            />
          </label>
          <label className="text-xs font-medium text-ink-muted">
            카테고리
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as IngredientCategory)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
              aria-label="재료 카테고리"
            >
              {CATEGORY_ORDER.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_META[c].label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex gap-2">
          <button type="button" className="btn-primary" onClick={save}>
            <Check className="h-4 w-4" aria-hidden />
            저장
          </button>
          <button type="button" className="btn-secondary" onClick={() => setEditing(false)}>
            <X className="h-4 w-4" aria-hidden />
            취소
          </button>
        </div>
      </li>
    );
  }

  return (
    <li
      data-testid="ingredient-card"
      data-confidence={item.confidence}
      className={`card flex items-center gap-3 p-3 ${isLow ? "border-2 border-amberwarn bg-amberwarn-soft" : ""}`}
    >
      <span
        className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-cream"
        style={{ color: CATEGORY_META[item.category].color }}
        title={CATEGORY_META[item.category].label}
      >
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <button
        type="button"
        onClick={startEdit}
        className="min-h-[44px] min-w-0 flex-1 text-left"
        aria-label={`${item.name} 수정`}
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold">{item.name}</span>
          {item.quantity && <span className="text-sm text-ink-muted">{item.quantity}</span>}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-ink-muted">{CATEGORY_META[item.category].label}</span>
          <span className={`rounded-full px-2 py-0.5 font-medium ${CONFIDENCE_STYLE[item.confidence]}`}>
            {CONFIDENCE_LABEL[item.confidence]}
          </span>
          {item.source === "manual" && (
            <span className="rounded-full bg-stone-200 px-2 py-0.5 font-medium text-stone-700">직접 추가</span>
          )}
        </span>
      </button>
      <button
        type="button"
        onClick={startEdit}
        className="btn-ghost h-11 w-11 flex-none px-0"
        aria-label={`${item.name} 편집`}
      >
        <Pencil className="h-4 w-4" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => onDelete(item.id)}
        className="btn-ghost h-11 w-11 flex-none px-0"
        aria-label={`${item.name} 삭제`}
      >
        <Trash2 className="h-4 w-4" aria-hidden />
      </button>
    </li>
  );
}
