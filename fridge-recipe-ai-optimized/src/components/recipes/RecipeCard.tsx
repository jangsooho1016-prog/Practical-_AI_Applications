"use client";

import {
  AlertTriangle,
  Bookmark,
  ChefHat,
  Clock,
  Flame,
  Loader2,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import { CUISINE_LABELS, DIFFICULTY_LABELS } from "@/lib/recipe-constants";
import type { CookTimeOption, GeneratedRecipe } from "@/types/recipes";

interface Props {
  recipe: GeneratedRecipe;
  maxTimeMinutes: CookTimeOption;
  saved: boolean;
  /** 저장 요청 진행 중 (중복 클릭 방지) */
  saving?: boolean;
  onSelect: (recipe: GeneratedRecipe) => void;
  onSave: (recipe: GeneratedRecipe) => void;
}

export function RecipeCard({ recipe, maxTimeMinutes, saved, saving = false, onSelect, onSave }: Props) {
  const exceedsTime =
    maxTimeMinutes !== null && recipe.totalTimeMinutes > maxTimeMinutes;

  return (
    <article
      className="card flex flex-col justify-between gap-4 p-5 transition-colors hover:border-herb"
      data-testid="recipe-card"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="rounded-full bg-herb-soft px-2.5 py-0.5 font-semibold text-herb-dark">
            {CUISINE_LABELS[recipe.cuisine]}
          </span>
          <span className="rounded-full bg-cream px-2.5 py-0.5 font-medium text-ink-muted">
            {DIFFICULTY_LABELS[recipe.difficulty]}
          </span>
          {exceedsTime && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amberwarn-soft px-2.5 py-0.5 font-semibold text-amberwarn">
              <AlertTriangle className="h-3 w-3" aria-hidden />
              희망 시간 초과
            </span>
          )}
        </div>

        <div>
          <h3 className="text-lg font-bold leading-snug text-ink">{recipe.title}</h3>
          <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{recipe.summary}</p>
        </div>

        <dl className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-ink-muted">
          <div className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-herb" aria-hidden />
            <dt className="sr-only">조리 시간</dt>
            <dd>{recipe.totalTimeMinutes}분</dd>
          </div>
          <div className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5 text-herb" aria-hidden />
            <dt className="sr-only">인분</dt>
            <dd>{recipe.servings}인분</dd>
          </div>
          {recipe.estimatedCaloriesPerServing !== null && (
            <div className="inline-flex items-center gap-1">
              <Flame className="h-3.5 w-3.5 text-amberwarn" aria-hidden />
              <dt className="sr-only">추정 칼로리</dt>
              <dd>약 {recipe.estimatedCaloriesPerServing}kcal (추정)</dd>
            </div>
          )}
        </dl>

        {/* 보유 재료 매칭률 (숫자 + 게이지 병기) */}
        <div className="space-y-1.5 rounded-lg bg-cream/80 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-ink">보유 재료 매칭률</span>
            <span className="font-bold text-herb" data-testid="match-rate">
              {recipe.matchRate}%
            </span>
          </div>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-line"
            role="progressbar"
            aria-valuenow={recipe.matchRate}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`보유 재료 매칭률 ${recipe.matchRate}%`}
          >
            <div
              className="h-full rounded-full bg-herb transition-all"
              style={{ width: `${recipe.matchRate}%` }}
            />
          </div>
          <p className="flex items-center gap-1 text-xs text-ink-muted">
            <UtensilsCrossed className="h-3.5 w-3.5 flex-none" aria-hidden />
            {recipe.missingCount > 0 ? (
              <span className="font-medium text-amberwarn">
                추가 필요 {recipe.missingCount}개
              </span>
            ) : (
              <span className="font-medium text-herb-dark">보유 재료만으로 가능</span>
            )}
          </p>
        </div>
      </div>

      <div className="flex gap-2 pt-1">
        <button
          type="button"
          className="btn-primary flex-1"
          onClick={() => onSelect(recipe)}
        >
          <ChefHat className="h-4 w-4" aria-hidden />
          자세히 보기
        </button>
        <button
          type="button"
          className="btn-secondary px-3"
          aria-label={
            saving
              ? `${recipe.title} 저장 중`
              : saved
                ? `${recipe.title} 저장됨`
                : `${recipe.title} 저장하기`
          }
          aria-pressed={saved}
          disabled={saving || saved}
          aria-busy={saving}
          onClick={() => onSave(recipe)}
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Bookmark className={`h-4 w-4 ${saved ? "fill-herb text-herb" : ""}`} aria-hidden />
          )}
          <span className="sr-only sm:not-sr-only">
            {saving ? "저장 중…" : saved ? "저장됨" : "저장"}
          </span>
        </button>
      </div>
    </article>
  );
}
