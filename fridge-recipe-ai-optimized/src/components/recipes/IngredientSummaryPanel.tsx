"use client";

import { AlertCircle, Camera, Plus, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { COMMON_KOREAN_INGREDIENTS } from "@/lib/constants";
import { cleanName, isValidName } from "@/lib/ingredient-utils";
import { RECIPE_MAX_INGREDIENTS } from "@/lib/recipe-constants";
import type { ConfirmedIngredient } from "@/types/ingredients";

interface Props {
  ingredients: ConfirmedIngredient[];
  onChange: (next: ConfirmedIngredient[]) => void;
}

export function IngredientSummaryPanel({ ingredients, onChange }: Props) {
  const [draft, setDraft] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  function addIngredient() {
    const cleaned = cleanName(draft);
    if (!isValidName(cleaned)) {
      setFeedback("재료 이름은 공백 제외 1~30자로 입력해 주세요.");
      return;
    }
    const key = cleaned.replace(/\s+/g, "");
    if (ingredients.some((i) => i.name.replace(/\s+/g, "") === key)) {
      setFeedback(`"${cleaned}"은(는) 이미 목록에 있어요.`);
      setDraft("");
      return;
    }
    const matched = COMMON_KOREAN_INGREDIENTS.find((c) => c.name === cleaned);
    const next: ConfirmedIngredient = {
      name: cleaned,
      category: matched?.category ?? "other",
      quantity: null,
      source: "manual",
    };
    onChange([...ingredients, next]);
    setDraft("");
    setFeedback(null);
  }

  function removeIngredient(name: string) {
    onChange(ingredients.filter((item) => item.name !== name));
  }

  return (
    <section className="card space-y-4 p-5" aria-labelledby="summary-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="summary-heading" className="text-base font-bold">
            보유 재료 <span className="text-herb">{ingredients.length}개</span>
          </h2>
          <p className="text-xs text-ink-muted">
            필요하면 여기서 바로 재료를 추가하거나 뺄 수 있어요.
          </p>
        </div>
        <Link href="/" className="btn-ghost min-h-[40px] px-3 text-xs sm:text-sm">
          <Camera className="h-4 w-4" aria-hidden />
          재료 다시 인식
        </Link>
      </div>

      {ingredients.length > 0 ? (
        <ul className="flex flex-wrap gap-2" data-testid="summary-ingredients">
          {ingredients.map((item) => (
            <li
              key={item.name}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-cream px-3 py-1.5 text-sm"
            >
              <span className="font-medium text-ink">{item.name}</span>
              {item.quantity && <span className="text-xs text-ink-muted">{item.quantity}</span>}
              <button
                type="button"
                onClick={() => removeIngredient(item.name)}
                aria-label={`${item.name} 제거`}
                className="ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-muted hover:bg-line/70 hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-lg border border-dashed border-line bg-cream/60 p-4 text-center text-sm text-ink-muted">
          아직 선택된 재료가 없어요. 아래에서 직접 입력하거나 1단계에서 냉장고 사진을 분석해 주세요.
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          addIngredient();
        }}
        className="flex gap-2"
      >
        <input
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setFeedback(null);
          }}
          placeholder="재료 추가 (예: 대파, 참치캔)"
          aria-label="보유 재료 추가"
          className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-line bg-white px-3 text-sm"
        />
        <button type="submit" className="btn-secondary">
          <Plus className="h-4 w-4" aria-hidden />
          추가
        </button>
      </form>

      {feedback && (
        <p className="text-xs text-amberwarn" role="status">
          {feedback}
        </p>
      )}

      {ingredients.length >= 1 && ingredients.length <= 2 && (
        <div
          className="flex items-start gap-2 rounded-lg border border-amberwarn/40 bg-amberwarn-soft p-3 text-xs text-ink sm:text-sm"
          role="note"
          data-testid="low-ingredient-banner"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-amberwarn" aria-hidden />
          <span>
            재료를 더 추가하면 추천이 좋아져요. 현재 재료만으로도 추천 가능하지만 추가 필요 재료가
            늘어날 수 있어요.
          </span>
        </div>
      )}

      {ingredients.length > RECIPE_MAX_INGREDIENTS && (
        <div className="flex items-start gap-2 rounded-lg bg-cream p-3 text-xs text-ink-muted">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-herb" aria-hidden />
          <span>
            최대 {RECIPE_MAX_INGREDIENTS}개 재료까지 추천에 반영되며 직접 추가한 재료가 우선
            적용됩니다.
          </span>
        </div>
      )}
    </section>
  );
}
