"use client";

import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Check,
  Clock,
  Flame,
  Info,
  Lightbulb,
  Loader2,
  RefreshCw,
  Repeat,
  SlidersHorizontal,
  Timer,
  Users,
  X,
} from "lucide-react";
import { useRef } from "react";
import { useModalA11y } from "@/hooks/useModalA11y";
import { useRecipeChecklist } from "@/hooks/useRecipeChecklist";
import { CUISINE_LABELS, DIFFICULTY_LABELS } from "@/lib/recipe-constants";
import type { GeneratedRecipe, RecipeIngredientItem } from "@/types/recipes";

interface Props {
  recipe: GeneratedRecipe;
  saved: boolean;
  /** 저장 요청 진행 중 (중복 클릭 방지) */
  saving?: boolean;
  saveNotice: string | null;
  cooldownSec: number;
  onClose: () => void;
  onSave: (recipe: GeneratedRecipe) => void;
  onRecommendAnother: () => void;
  onChangeFilters: () => void;
}

const GROUPS: {
  type: RecipeIngredientItem["type"];
  title: string;
  badgeClass: string;
  description: string;
}[] = [
  {
    type: "owned",
    title: "보유 재료",
    badgeClass: "bg-herb-soft text-herb-dark",
    description: "냉장고에 있는 재료예요",
  },
  {
    type: "pantry",
    title: "기본 양념",
    badgeClass: "bg-stone-100 text-stone-700",
    description: "집에 있는 기본 양념이에요",
  },
  {
    type: "missing",
    title: "추가 필요 재료",
    badgeClass: "bg-amberwarn-soft text-amberwarn",
    description: "준비하거나 대체할 수 있어요",
  },
];

export function RecipeDetailModal({
  recipe,
  saved,
  saving = false,
  saveNotice,
  cooldownSec,
  onClose,
  onSave,
  onRecommendAnother,
  onChangeFilters,
}: Props) {
  const { isChecked, toggle } = useRecipeChecklist(recipe.tempId);

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  useModalA11y({ open: true, containerRef: dialogRef, onClose, initialFocusRef: closeButtonRef });

  const indexedIngredients = recipe.ingredients.map((item, idx) => ({ item, idx }));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recipe-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="flex max-h-[95vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl outline-none sm:max-h-[90vh] sm:rounded-2xl"
      >
        {/* 헤더 */}
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="rounded-full bg-herb-soft px-2.5 py-0.5 font-semibold text-herb-dark">
                {CUISINE_LABELS[recipe.cuisine]}
              </span>
              <span className="rounded-full bg-cream px-2.5 py-0.5 font-medium text-ink-muted">
                {DIFFICULTY_LABELS[recipe.difficulty]}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2.5 py-0.5 font-medium text-ink-muted">
                <Clock className="h-3 w-3 text-herb" aria-hidden />
                {recipe.totalTimeMinutes}분
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2.5 py-0.5 font-medium text-ink-muted">
                <Users className="h-3 w-3 text-herb" aria-hidden />
                {recipe.servings}인분
              </span>
              {recipe.estimatedCaloriesPerServing !== null && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amberwarn-soft px-2.5 py-0.5 font-medium text-amberwarn">
                  <Flame className="h-3 w-3" aria-hidden />약 {recipe.estimatedCaloriesPerServing}
                  kcal (AI 추정)
                </span>
              )}
            </div>
            <h2 id="recipe-detail-title" className="text-xl font-bold text-ink sm:text-2xl">
              {recipe.title}
            </h2>
            <p className="text-sm text-ink-muted">{recipe.summary}</p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="상세 닫기"
            className="btn-ghost h-11 w-11 flex-none px-0"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        {/* 본문 */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
          {saveNotice && (
            <div
              role="status"
              data-testid="save-notice"
              className="flex items-start gap-2 rounded-lg border border-herb/30 bg-herb-soft p-3 text-xs text-herb-dark sm:text-sm"
            >
              <Info className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
              <span>{saveNotice}</span>
            </div>
          )}

          {/* 재료 체크리스트 (3그룹) */}
          <section aria-labelledby="ingredients-section-title" className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="ingredients-section-title" className="text-base font-bold">
                재료 체크리스트
              </h3>
              <span className="text-xs font-semibold text-herb">
                보유 매칭률 {recipe.matchRate}%
              </span>
            </div>

            <div className="space-y-4">
              {GROUPS.map((group) => {
                const groupItems = indexedIngredients.filter((x) => x.item.type === group.type);
                if (groupItems.length === 0) return null;
                return (
                  <div
                    key={group.type}
                    className={`rounded-xl border p-4 ${
                      group.type === "missing"
                        ? "border-amberwarn/40 bg-amberwarn-soft/50"
                        : "border-line bg-cream/40"
                    }`}
                  >
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${group.badgeClass}`}
                      >
                        {group.title} ({groupItems.length})
                      </span>
                      <span className="text-xs text-ink-muted">{group.description}</span>
                    </div>
                    <ul className="space-y-1.5">
                      {groupItems.map(({ item, idx }) => {
                        const checked = isChecked(idx, item);
                        const inputId = `ing-${recipe.tempId}-${idx}`;
                        return (
                          <li key={inputId}>
                            <label
                              htmlFor={inputId}
                              className="flex min-h-[40px] cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-1 hover:bg-white/80"
                            >
                              <span className="flex items-center gap-2.5">
                                <input
                                  id={inputId}
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggle(idx, item)}
                                  className="h-4 w-4 rounded border-line accent-herb"
                                />
                                <span
                                  className={`text-sm font-medium ${
                                    checked ? "text-ink-muted line-through" : "text-ink"
                                  }`}
                                >
                                  {item.name}
                                </span>
                              </span>
                              <span className="text-sm text-ink-muted">{item.amount}</span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 조리 순서 */}
          <section aria-labelledby="steps-section-title" className="space-y-3">
            <h3 id="steps-section-title" className="text-base font-bold">
              조리 순서
            </h3>
            <ol className="space-y-3">
              {recipe.steps.map((step) => (
                <li
                  key={step.order}
                  className="flex items-start gap-3 rounded-xl border border-line bg-white p-3.5"
                >
                  <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-herb text-xs font-bold text-white">
                    {step.order}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="text-sm leading-relaxed text-ink">{step.instruction}</p>
                    {step.timerMinutes !== null && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-herb-soft px-2.5 py-0.5 text-xs font-semibold text-herb-dark">
                        <Timer className="h-3.5 w-3.5" aria-hidden />
                        약 {step.timerMinutes}분
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {/* 대체 재료 */}
          {recipe.substitutions.length > 0 && (
            <section aria-labelledby="sub-section-title" className="space-y-2.5">
              <h3
                id="sub-section-title"
                className="flex items-center gap-1.5 text-base font-bold"
              >
                <Repeat className="h-4 w-4 text-herb" aria-hidden />
                대체 재료 제안
              </h3>
              <ul className="space-y-2">
                {recipe.substitutions.map((sub, i) => (
                  <li
                    key={`${sub.ingredient}-${i}`}
                    className="flex flex-wrap items-center gap-2 rounded-lg bg-cream px-3.5 py-2.5 text-sm"
                  >
                    <span className="font-semibold text-ink">{sub.ingredient}</span>
                    <span className="text-ink-muted" aria-hidden>
                      →
                    </span>
                    <span className="text-herb-dark">{sub.alternative}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* 셰프 팁 */}
          {recipe.tips.length > 0 && (
            <section aria-labelledby="tips-section-title" className="space-y-2.5">
              <h3
                id="tips-section-title"
                className="flex items-center gap-1.5 text-base font-bold"
              >
                <Lightbulb className="h-4 w-4 text-amberwarn" aria-hidden />
                셰프 팁
              </h3>
              <ul className="space-y-2">
                {recipe.tips.map((tip, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2 rounded-lg bg-cream px-3.5 py-2.5 text-sm text-ink"
                  >
                    <Check className="mt-0.5 h-4 w-4 flex-none text-herb" aria-hidden />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* 식품 안전 / AI 추정치 면책 고지 */}
          <div
            className="flex items-start gap-2 rounded-xl border border-line bg-cream/80 p-3.5 text-xs leading-relaxed text-ink-muted"
            data-testid="safety-disclaimer"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-amberwarn" aria-hidden />
            <p>
              칼로리와 영양 정보는 AI 추정치이며 정확하지 않을 수 있습니다. 알레르기가 있는 경우
              재료 성분을 반드시 직접 확인하세요. 본 정보는 의료 조언이 아닙니다.
            </p>
          </div>
        </div>

        {/* 하단 액션 */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-cream/50 px-5 py-3 sm:px-6">
          <button
            type="button"
            className="btn-primary flex-1 sm:flex-none"
            disabled={saving || saved}
            aria-busy={saving}
            onClick={() => onSave(recipe)}
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : saved ? (
              <BookmarkCheck className="h-4 w-4" aria-hidden />
            ) : (
              <Bookmark className="h-4 w-4" aria-hidden />
            )}
            {saving ? "저장 중…" : saved ? "저장됨" : "저장하기"}
          </button>
          <div className="flex flex-1 gap-2 sm:flex-none">
            <button
              type="button"
              className="btn-secondary flex-1 sm:flex-none"
              disabled={cooldownSec > 0}
              onClick={() => {
                onClose();
                onRecommendAnother();
              }}
            >
              <RefreshCw className="h-4 w-4" aria-hidden />
              다른 레시피 추천
            </button>
            <button
              type="button"
              className="btn-secondary flex-1 sm:flex-none"
              onClick={() => {
                onClose();
                onChangeFilters();
              }}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden />
              조건 변경
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
