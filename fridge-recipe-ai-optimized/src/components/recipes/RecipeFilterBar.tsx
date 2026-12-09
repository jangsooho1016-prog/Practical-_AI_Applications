"use client";

import {
  Lock,
  Minus,
  Plus,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  COMMON_ALLERGENS,
  COOK_TIME_OPTIONS,
  CUISINE_OPTIONS,
  DIFFICULTY_OPTIONS,
  RECIPE_MAX_EXCLUDED_INGREDIENT_LENGTH,
  RECIPE_PRESETS,
  type RecipePreset,
} from "@/lib/recipe-constants";
import type { RecipePreferences } from "@/types/recipes";

interface Props {
  preferences: RecipePreferences;
  onChange: (next: RecipePreferences) => void;
  /** 3단계 프로필 알레르기 잠금(해제 불가) */
  lockedAllergens?: string[];
  /** 프로필 기본값으로 되돌리기 콜백 (로그인 시 표시) */
  onResetToProfile?: () => void;
  disabled?: boolean;
}

export function RecipeFilterBar({
  preferences,
  onChange,
  lockedAllergens = [],
  onResetToProfile,
  disabled = false,
}: Props) {
  const [excludeInput, setExcludeInput] = useState("");
  const [lockNotice, setLockNotice] = useState<string | null>(null);

  function update(patch: Partial<RecipePreferences>) {
    onChange({ ...preferences, ...patch });
  }

  function togglePreset(preset: RecipePreset) {
    const nextExtra = [...(preferences.extraInstructions ?? [])];
    const patch: Partial<RecipePreferences> = {};

    if (preset.extraInstruction) {
      const idx = nextExtra.indexOf(preset.extraInstruction);
      if (idx >= 0) nextExtra.splice(idx, 1);
      else nextExtra.push(preset.extraInstruction);
      patch.extraInstructions = nextExtra;
    }

    if (preset.patch) {
      const isAlreadyApplied =
        (preset.patch.maxTimeMinutes === undefined ||
          preferences.maxTimeMinutes === preset.patch.maxTimeMinutes) &&
        (preset.patch.difficulty === undefined ||
          preferences.difficulty === preset.patch.difficulty) &&
        (preset.patch.cuisine === undefined || preferences.cuisine === preset.patch.cuisine);

      if (isAlreadyApplied) {
        if (preset.patch.maxTimeMinutes !== undefined) patch.maxTimeMinutes = null;
        if (preset.patch.difficulty !== undefined) patch.difficulty = "any";
        if (preset.patch.cuisine !== undefined) patch.cuisine = "any";
      } else {
        Object.assign(patch, preset.patch);
      }
    }

    update(patch);
  }

  function isPresetActive(preset: RecipePreset): boolean {
    const extraOk = preset.extraInstruction
      ? (preferences.extraInstructions ?? []).includes(preset.extraInstruction)
      : true;
    const patchOk = preset.patch
      ? (preset.patch.maxTimeMinutes === undefined ||
          preferences.maxTimeMinutes === preset.patch.maxTimeMinutes) &&
        (preset.patch.difficulty === undefined ||
          preferences.difficulty === preset.patch.difficulty) &&
        (preset.patch.cuisine === undefined || preferences.cuisine === preset.patch.cuisine)
      : true;
    return extraOk && patchOk;
  }

  function addExcluded(raw: string) {
    const cleaned = raw.trim();
    if (!cleaned) return;
    if (preferences.excludedIngredients.includes(cleaned)) {
      setExcludeInput("");
      return;
    }
    update({ excludedIngredients: [...preferences.excludedIngredients, cleaned] });
    setExcludeInput("");
  }

  function removeExcluded(target: string) {
    if (lockedAllergens.includes(target)) {
      setLockNotice(
        `"${target}"은(는) 프로필 알레르기로 잠금 적용되어 있어요. 변경하려면 프로필 설정에서 수정해 주세요.`,
      );
      return;
    }
    setLockNotice(null);
    update({
      excludedIngredients: preferences.excludedIngredients.filter((item) => item !== target),
    });
  }

  function toggleAllergen(allergen: string) {
    if (preferences.excludedIngredients.includes(allergen)) {
      removeExcluded(allergen);
    } else {
      addExcluded(allergen);
    }
  }

  return (
    <section className="card space-y-5 p-5" aria-labelledby="filter-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-5 w-5 text-herb" aria-hidden />
          <h2 id="filter-heading" className="text-base font-bold">
            요리 조건 설정
          </h2>
          {lockedAllergens.length > 0 && (
            <span
              data-testid="profile-allergy-badge"
              className="inline-flex items-center gap-1 rounded-full bg-amberwarn-soft px-2.5 py-0.5 text-xs font-semibold text-amberwarn"
            >
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden />
              프로필 알레르기 적용
            </span>
          )}
        </div>
        {onResetToProfile && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setLockNotice(null);
              onResetToProfile();
            }}
            className="btn-ghost min-h-[36px] px-2.5 text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            프로필 기본값으로 되돌리기
          </button>
        )}
      </div>

      {/* 빠른 프리셋 */}
      <div className="space-y-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
          <Sparkles className="h-3.5 w-3.5 text-herb" aria-hidden />
          빠른 프리셋
        </p>
        <div className="flex flex-wrap gap-2">
          {RECIPE_PRESETS.map((preset) => {
            const active = isPresetActive(preset);
            return (
              <button
                key={preset.id}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => togglePreset(preset)}
                className={`min-h-[40px] rounded-full border px-3.5 text-sm font-medium transition-colors ${
                  active
                    ? "border-herb bg-herb text-white"
                    : "border-line bg-cream text-ink hover:border-herb"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* 조리 시간 */}
        <fieldset className="space-y-2" disabled={disabled}>
          <legend className="text-xs font-semibold text-ink-muted">조리 시간</legend>
          <div className="grid grid-cols-4 gap-1.5 rounded-lg border border-line bg-cream p-1">
            {COOK_TIME_OPTIONS.map((opt) => {
              const selected = preferences.maxTimeMinutes === opt.value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => update({ maxTimeMinutes: opt.value })}
                  className={`min-h-[40px] rounded-md px-2 text-xs font-medium sm:text-sm ${
                    selected ? "bg-herb text-white" : "text-ink-muted hover:bg-white"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* 난이도 */}
        <fieldset className="space-y-2" disabled={disabled}>
          <legend className="text-xs font-semibold text-ink-muted">난이도</legend>
          <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-line bg-cream p-1">
            {DIFFICULTY_OPTIONS.map((opt) => {
              const selected = preferences.difficulty === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => update({ difficulty: opt.value })}
                  className={`min-h-[40px] rounded-md px-2 text-xs font-medium sm:text-sm ${
                    selected ? "bg-herb text-white" : "text-ink-muted hover:bg-white"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* 음식 종류 */}
        <fieldset className="space-y-2 md:col-span-2" disabled={disabled}>
          <legend className="text-xs font-semibold text-ink-muted">음식 종류</legend>
          <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-line bg-cream p-1 sm:grid-cols-6">
            {CUISINE_OPTIONS.map((opt) => {
              const selected = preferences.cuisine === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => update({ cuisine: opt.value })}
                  className={`min-h-[40px] rounded-md px-2 text-xs font-medium sm:text-sm ${
                    selected ? "bg-herb text-white" : "text-ink-muted hover:bg-white"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* 인분 스테퍼 */}
        <div className="flex items-center justify-between rounded-lg border border-line bg-cream/60 px-4 py-2.5">
          <div>
            <p className="text-sm font-semibold">인분</p>
            <p className="text-xs text-ink-muted">1~4인분 선택</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={disabled || preferences.servings <= 1}
              onClick={() =>
                update({ servings: Math.max(1, preferences.servings - 1) as 1 | 2 | 3 | 4 })
              }
              aria-label="인분 줄이기"
              className="btn-secondary h-10 w-10 min-h-0 px-0"
            >
              <Minus className="h-4 w-4" aria-hidden />
            </button>
            <span className="min-w-[3.5rem] text-center text-sm font-bold" data-testid="servings-value">
              {preferences.servings}인분
            </span>
            <button
              type="button"
              disabled={disabled || preferences.servings >= 4}
              onClick={() =>
                update({ servings: Math.min(4, preferences.servings + 1) as 1 | 2 | 3 | 4 })
              }
              aria-label="인분 늘리기"
              className="btn-secondary h-10 w-10 min-h-0 px-0"
            >
              <Plus className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>

        {/* 기본 양념 보유 가정 토글 */}
        <div className="flex items-center justify-between rounded-lg border border-line bg-cream/60 px-4 py-2.5">
          <div className="pr-3">
            <p className="text-sm font-semibold">기본 양념 보유 가정</p>
            <p className="text-xs text-ink-muted">소금, 설탕, 간장, 식용유, 후추, 마늘 등</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={preferences.assumePantry}
            aria-label="기본 양념 보유 가정"
            disabled={disabled}
            onClick={() => update({ assumePantry: !preferences.assumePantry })}
            className={`relative inline-flex h-7 w-12 flex-none items-center rounded-full transition-colors ${
              preferences.assumePantry ? "bg-herb" : "bg-stone-300"
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                preferences.assumePantry ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>
      </div>

      {/* 제외 재료 / 알레르기 */}
      <div className="space-y-2.5">
        <label htmlFor="exclude-input" className="block text-xs font-semibold text-ink-muted">
          제외 재료 · 알레르기 (절대 포함하지 않아요)
        </label>
        <div className="flex flex-wrap gap-1.5">
          {COMMON_ALLERGENS.map((allergen) => {
            const active = preferences.excludedIngredients.includes(allergen);
            const locked = lockedAllergens.includes(allergen);
            return (
              <button
                key={allergen}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => toggleAllergen(allergen)}
                className={`inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 text-xs font-medium transition-colors ${
                  active
                    ? "border-amberwarn bg-amberwarn text-white"
                    : "border-line bg-white text-ink-muted hover:border-amberwarn hover:text-ink"
                }`}
              >
                {locked && <Lock className="h-3 w-3" aria-hidden />}
                {allergen}
              </button>
            );
          })}
        </div>

        <div className="flex gap-2">
          <input
            id="exclude-input"
            maxLength={RECIPE_MAX_EXCLUDED_INGREDIENT_LENGTH}
            value={excludeInput}
            disabled={disabled}
            onChange={(e) => setExcludeInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addExcluded(excludeInput);
              }
            }}
            placeholder="직접 제외할 재료 입력 후 Enter (예: 고수, 오이)"
            className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-line bg-white px-3 text-sm"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => addExcluded(excludeInput)}
            className="btn-secondary"
          >
            제외 추가
          </button>
        </div>

        {preferences.excludedIngredients.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" data-testid="excluded-list">
            {preferences.excludedIngredients.map((item) => {
              const locked = lockedAllergens.includes(item);
              return (
                <li
                  key={item}
                  data-locked={locked ? "true" : "false"}
                  className="inline-flex items-center gap-1 rounded-full bg-amberwarn-soft px-3 py-1 text-xs font-semibold text-amberwarn"
                >
                  {locked && <Lock className="h-3 w-3" aria-hidden />}
                  <span>{item}</span>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => removeExcluded(item)}
                    aria-label={locked ? `${item} 프로필 알레르기 잠금` : `${item} 제외 해제`}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full hover:bg-amberwarn/20"
                  >
                    {locked ? <Lock className="h-3 w-3" aria-hidden /> : <X className="h-3 w-3" aria-hidden />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {lockNotice && (
          <p
            role="status"
            data-testid="allergy-lock-notice"
            className="rounded-lg bg-amberwarn-soft p-2.5 text-xs font-medium text-amberwarn"
          >
            {lockNotice}{" "}
            <Link href="/profile" className="underline">
              프로필 설정으로 이동
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}
