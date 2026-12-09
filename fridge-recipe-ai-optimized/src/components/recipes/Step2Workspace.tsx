"use client";

import {
  AlertTriangle,
  ArrowLeft,
  History,
  Info,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IngredientSummaryPanel } from "@/components/recipes/IngredientSummaryPanel";
import { RecipeCard } from "@/components/recipes/RecipeCard";
import { RecipeDetailModal } from "@/components/recipes/RecipeDetailModal";
import {
  RecipeErrorBanner,
  type RecipeDisplayError,
} from "@/components/recipes/RecipeErrorBanner";
import { RecipeFilterBar } from "@/components/recipes/RecipeFilterBar";
import {
  RecipeGenerationProgress,
  type RecipeGenerationStage,
} from "@/components/recipes/RecipeGenerationProgress";
import { useAuth } from "@/context/AuthContext";
import { useFridge } from "@/context/FridgeContext";
import { useSaveRecipe } from "@/hooks/useSaveRecipe";
import {
  getRetryAfterSec,
  NETWORK_ERROR_MESSAGE,
  readJsonSafe,
  SERVER_ERROR_MESSAGE,
} from "@/lib/client-errors";
import { profileToRecipePreferences } from "@/lib/profile-preferences";
import {
  DEFAULT_RECIPE_PREFERENCES,
  RECIPE_MAX_EXCLUDE_TITLES,
  RECIPE_MAX_EXCLUDED_INGREDIENTS,
  RECIPE_MIN_INTERVAL_MS,
} from "@/lib/recipe-constants";
import type { ScanHistoryItem } from "@/types/profile";
import type {
  GeneratedRecipe,
  GenerateRecipesResponse,
  RecipeApiErrorResponse,
  RecipePreferences,
} from "@/types/recipes";

interface Props {
  /** 3단계 프로필 설정 자동 프리필용 prop (PRD FR-2.1) */
  initialPreferences?: Partial<RecipePreferences>;
  /** 3단계 프로필 알레르기 잠금용 prop */
  lockedAllergens?: string[];
}

function mergeInitialPreferences(initial?: Partial<RecipePreferences>): RecipePreferences {
  return {
    ...DEFAULT_RECIPE_PREFERENCES,
    ...initial,
    excludedIngredients: initial?.excludedIngredients
      ? [...initial.excludedIngredients]
      : [...DEFAULT_RECIPE_PREFERENCES.excludedIngredients],
    extraInstructions: initial?.extraInstructions
      ? [...initial.extraInstructions]
      : [...(DEFAULT_RECIPE_PREFERENCES.extraInstructions ?? [])],
  };
}

export function Step2Workspace({ initialPreferences, lockedAllergens = [] }: Props) {
  const { confirmedIngredients, hydrated, setConfirmedIngredients } = useFridge();
  const { user, profile } = useAuth();
  const { save, isSaved, notice: saveNotice, clearNotice } = useSaveRecipe();
  // 지금 저장 요청 중인 레시피 — 해당 카드에만 "저장 중…"을 표시한다
  const [savingTempId, setSavingTempId] = useState<string | null>(null);

  const profileMapped = useMemo(
    () => (profile ? profileToRecipePreferences(profile) : null),
    [profile],
  );

  const effectiveLockedAllergens = useMemo(
    () => [
      ...new Set([
        ...lockedAllergens,
        ...(profileMapped?.lockedAllergens ?? []),
      ]),
    ],
    [lockedAllergens, profileMapped],
  );

  const [preferences, setPreferences] = useState<RecipePreferences>(() =>
    mergeInitialPreferences(initialPreferences ?? profileMapped?.preferences),
  );
  const appliedProfileVersionRef = useRef<string | null>(null);

  // 로그인 사용자의 프로필 로드/수정 시 2단계 조건 자동 프리필 (FR-3.4)
  useEffect(() => {
    if (!profile || !profileMapped || initialPreferences) return;
    const versionKey = `${profile.id}:${profile.updatedAt}`;
    if (appliedProfileVersionRef.current === versionKey) return;
    appliedProfileVersionRef.current = versionKey;
    setPreferences(mergeInitialPreferences(profileMapped.preferences));
  }, [profile, profileMapped, initialPreferences]);

  // 선택 확장: 최근 재료 스캔 히스토리 불러오기
  const [scanHistories, setScanHistories] = useState<ScanHistoryItem[]>([]);
  useEffect(() => {
    if (!user || !profile?.saveScanHistory) {
      setScanHistories([]);
      return;
    }
    let active = true;
    void fetch("/api/scan-histories")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { items?: ScanHistoryItem[] } | null) => {
        if (active && data?.items) setScanHistories(data.items.slice(0, 5));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [user, profile?.saveScanHistory]);

  const [recipes, setRecipes] = useState<GeneratedRecipe[] | null>(null);
  const [partial, setPartial] = useState(false);
  const [meta, setMeta] = useState<GenerateRecipesResponse["meta"] | null>(null);
  const [excludeTitles, setExcludeTitles] = useState<string[]>([]);
  const [selectedRecipe, setSelectedRecipe] = useState<GeneratedRecipe | null>(null);

  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState<RecipeGenerationStage>("analyzing");
  const [cooldownSec, setCooldownSec] = useState(0);
  const [error, setError] = useState<RecipeDisplayError | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const filterSectionRef = useRef<HTMLDivElement>(null);
  const lastRequestAtRef = useRef<number>(0);
  // 실패 후 "다시 추천받기"가 마지막 시도와 같은 excludeTitles 로 재시도하도록 보관
  const lastAttemptExcludeRef = useRef<string[]>([]);

  // 쿨다운 카운트다운
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = setTimeout(() => setCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldownSec]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const generate = useCallback(
    async (nextExcludeTitles: string[]) => {
      if (confirmedIngredients.length === 0 || loading || cooldownSec > 0) return;
      const now = Date.now();
      if (now - lastRequestAtRef.current < RECIPE_MIN_INTERVAL_MS && lastRequestAtRef.current > 0) {
        const waitSec = Math.ceil((RECIPE_MIN_INTERVAL_MS - (now - lastRequestAtRef.current)) / 1000);
        setCooldownSec((prev) => Math.max(prev, waitSec));
        return;
      }

      lastRequestAtRef.current = now;
      lastAttemptExcludeRef.current = nextExcludeTitles;
      setError(null);
      clearNotice();
      setLoading(true);
      setStage("analyzing");

      const controller = new AbortController();
      abortRef.current = controller;
      const t1 = setTimeout(() => setStage("crafting"), 600);

      // 안전 보장: 잠금 알레르기는 항상 요청에 포함 (T3-02).
      // 서버 상한(60개)에 맞춰 자르되, 잠금 알레르기를 앞에 두어 항상 유지한다.
      const mergedExcluded = [
        ...new Set([...effectiveLockedAllergens, ...preferences.excludedIngredients]),
      ].slice(0, RECIPE_MAX_EXCLUDED_INGREDIENTS);

      try {
        const res = await fetch("/api/recipes/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ingredients: confirmedIngredients,
            preferences: { ...preferences, excludedIngredients: mergedExcluded },
            excludeTitles: nextExcludeTitles,
          }),
          signal: controller.signal,
        });

        setStage("organizing");

        if (!res.ok) {
          const payload = await readJsonSafe<RecipeApiErrorResponse>(res);
          // 서버가 JSON 이 아닌 응답(게이트웨이 시간 초과·HTML 오류 페이지 등)을 준 경우 상태 코드로 추정
          const displayErr: RecipeDisplayError = payload?.error ??
            (res.status === 429
              ? { code: "RATE_LIMITED", message: "" }
              : res.status === 504
                ? { code: "TIMEOUT", message: "" }
                : { code: "UPSTREAM_MODEL_ERROR", message: SERVER_ERROR_MESSAGE });
          setError(displayErr);
          if (displayErr.code === "RATE_LIMITED") {
            setCooldownSec(displayErr.retryAfterSec ?? getRetryAfterSec(res, payload) ?? 30);
          }
          return;
        }

        const data = (await res.json()) as GenerateRecipesResponse;
        setRecipes(data.recipes);
        setPartial(data.partial);
        setMeta(data.meta);
        setExcludeTitles(nextExcludeTitles);
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setError({ code: "UPSTREAM_MODEL_ERROR", message: NETWORK_ERROR_MESSAGE });
      } finally {
        clearTimeout(t1);
        setLoading(false);
        abortRef.current = null;
      }
    },
    [confirmedIngredients, loading, cooldownSec, preferences, effectiveLockedAllergens, clearNotice],
  );

  function handlePrimaryGenerate() {
    void generate([]);
  }

  function handleRecommendAnother() {
    // 최근 추천된 제목만 유지 (서버도 최근 RECIPE_MAX_EXCLUDE_TITLES 개만 사용)
    const accumulated = [
      ...new Set([...excludeTitles, ...(recipes?.map((r) => r.title) ?? [])]),
    ].slice(-RECIPE_MAX_EXCLUDE_TITLES);
    void generate(accumulated);
  }

  function handleSave(recipe: GeneratedRecipe) {
    setSavingTempId(recipe.tempId);
    void save(recipe, {
      sourceIngredients: confirmedIngredients,
      preferences,
      aiModel: meta?.model ?? "unknown",
    }).finally(() => {
      setSavingTempId((cur) => (cur === recipe.tempId ? null : cur));
    });
  }

  // 안정적인 참조 — 상세 모달의 keydown 리스너가 렌더마다 재부착되지 않게 한다
  const closeDetail = useCallback(() => setSelectedRecipe(null), []);

  function scrollToFilters() {
    filterSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function relaxFilters() {
    setPreferences((prev) => ({
      ...prev,
      maxTimeMinutes: null,
      difficulty: "any",
      cuisine: "any",
      extraInstructions: [],
    }));
    setError(null);
    scrollToFilters();
  }

  const canGenerate = hydrated && confirmedIngredients.length > 0 && !loading && cooldownSec === 0;

  return (
    <div className="space-y-6">
      {hydrated ? (
        <IngredientSummaryPanel
          ingredients={confirmedIngredients}
          onChange={setConfirmedIngredients}
        />
      ) : (
        // 세션에 저장된 재료를 읽어오는 동안 "재료 없음" 안내가 깜빡이지 않도록 자리만 잡아 둔다
        <section
          className="card space-y-4 p-5"
          aria-busy="true"
          aria-label="보유 재료 불러오는 중"
          data-testid="summary-skeleton"
        >
          <div className="space-y-2">
            <div className="skeleton h-5 w-32 rounded" />
            <div className="skeleton h-3 w-56 rounded" />
          </div>
          <div className="flex flex-wrap gap-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-8 w-20 rounded-full" />
            ))}
          </div>
          <div className="skeleton h-11 w-full rounded-lg" />
        </section>
      )}

      {scanHistories.length > 0 && (
        <section className="card space-y-2.5 p-4" aria-label="최근 스캔한 재료 불러오기">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
            <History className="h-4 w-4 text-herb" aria-hidden />
            지난번 재료로 다시 추천받기
          </p>
          <div className="flex flex-wrap gap-2">
            {scanHistories.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => setConfirmedIngredients(h.ingredients)}
                className="min-h-[36px] rounded-full border border-line bg-cream px-3 text-xs font-medium text-ink hover:border-herb"
              >
                {h.ingredients
                  .slice(0, 3)
                  .map((i) => i.name)
                  .join(", ")}
                {h.ingredients.length > 3 ? ` 외 ${h.ingredients.length - 3}개` : ""}
              </button>
            ))}
          </div>
        </section>
      )}

      <div ref={filterSectionRef}>
        <RecipeFilterBar
          preferences={preferences}
          onChange={setPreferences}
          lockedAllergens={effectiveLockedAllergens}
          onResetToProfile={
            profileMapped
              ? () => setPreferences(mergeInitialPreferences(profileMapped.preferences))
              : undefined
          }
          disabled={loading}
        />
      </div>

      {/* 주 CTA */}
      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-ink-muted">
          {!hydrated
            ? "재료 정보를 불러오는 중이에요..."
            : confirmedIngredients.length === 0
            ? "재료를 1개 이상 입력하면 레시피를 추천받을 수 있어요."
            : cooldownSec > 0
              ? `${cooldownSec}초 후 다시 요청할 수 있어요.`
              : `선택한 재료 ${confirmedIngredients.length}개로 맞춤 레시피 3종을 추천해 드려요.`}
        </p>
        <button
          type="button"
          className="btn-primary sm:min-w-[260px]"
          disabled={!canGenerate}
          onClick={handlePrimaryGenerate}
        >
          <Sparkles className="h-5 w-5" aria-hidden />
          {loading
            ? "레시피 생성 중..."
            : cooldownSec > 0
              ? `${cooldownSec}초 대기 중`
              : "레시피 추천받기"}
        </button>
      </div>

      {error && (
        <RecipeErrorBanner
          error={error}
          cooldownSec={cooldownSec}
          onRetry={() => void generate(lastAttemptExcludeRef.current)}
          onRelaxFilters={relaxFilters}
          onEditFilters={scrollToFilters}
          showProfileLink={Boolean(user)}
        />
      )}

      {saveNotice && !selectedRecipe && (
        <div
          role="status"
          data-testid="save-notice"
          className="flex items-start justify-between gap-3 rounded-xl border border-herb/30 bg-herb-soft p-4 text-sm text-herb-dark"
        >
          <span className="flex items-start gap-2">
            <Info className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
            <span>{saveNotice}</span>
          </span>
          <button
            type="button"
            onClick={clearNotice}
            className="text-xs font-semibold underline hover:text-herb"
          >
            닫기
          </button>
        </div>
      )}

      {loading && (
        <RecipeGenerationProgress stage={stage} onCancel={() => abortRef.current?.abort()} />
      )}

      {!loading && recipes && recipes.length > 0 && (
        <section className="space-y-4" aria-labelledby="recipe-results-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="recipe-results-heading" className="text-lg font-bold">
                추천 레시피 <span className="text-herb">{recipes.length}종</span>
              </h2>
              {meta && (
                <p className="text-xs text-ink-muted">
                  모델: {meta.model}
                  {meta.cached ? " · 캐시 응답" : ` · ${(meta.latencyMs / 1000).toFixed(1)}초`}
                </p>
              )}
            </div>
            <button
              type="button"
              className="btn-secondary"
              disabled={loading || cooldownSec > 0}
              onClick={handleRecommendAnother}
            >
              <RefreshCw className="h-4 w-4" aria-hidden />
              다른 레시피 추천
            </button>
          </div>

          {partial && (
            <div className="flex items-start gap-2 rounded-lg border border-amberwarn/40 bg-amberwarn-soft p-3 text-xs text-ink sm:text-sm">
              <Info className="mt-0.5 h-4 w-4 flex-none text-amberwarn" aria-hidden />
              <span>
                제외 재료와 조건을 모두 만족하는 레시피 {recipes.length}가지를 먼저 보여드려요.
                조건을 조금 넓히면 더 다양한 메뉴를 추천받을 수 있어요.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {recipes.map((recipe) => (
              <RecipeCard
                key={recipe.tempId}
                recipe={recipe}
                maxTimeMinutes={preferences.maxTimeMinutes}
                saved={isSaved(recipe.tempId)}
                saving={savingTempId === recipe.tempId}
                onSelect={(r) => {
                  clearNotice();
                  setSelectedRecipe(r);
                }}
                onSave={handleSave}
              />
            ))}
          </div>

          {/* 상시 AI 면책 고지 */}
          <div className="flex items-start gap-2 rounded-xl border border-line bg-white p-3.5 text-xs leading-relaxed text-ink-muted">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-amberwarn" aria-hidden />
            <p>
              칼로리와 영양 정보는 AI 추정치이며 정확하지 않을 수 있습니다. 알레르기가 있는 경우
              재료 성분을 반드시 직접 확인하세요. (AI 정보는 의료 조언이 아닙니다.)
            </p>
          </div>

          {/* 하단 액션 */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              className="btn-primary"
              disabled={loading || cooldownSec > 0}
              onClick={handleRecommendAnother}
            >
              <RefreshCw className="h-4 w-4" aria-hidden />
              다른 레시피 추천
            </button>
            <button type="button" className="btn-secondary" onClick={scrollToFilters}>
              <SlidersHorizontal className="h-4 w-4" aria-hidden />
              조건 변경
            </button>
            <Link href="/" className="btn-secondary">
              <ArrowLeft className="h-4 w-4" aria-hidden />
              재료 수정
            </Link>
          </div>
        </section>
      )}

      {selectedRecipe && (
        <RecipeDetailModal
          recipe={selectedRecipe}
          saved={isSaved(selectedRecipe.tempId)}
          saving={savingTempId === selectedRecipe.tempId}
          saveNotice={saveNotice}
          cooldownSec={cooldownSec}
          onClose={closeDetail}
          onSave={handleSave}
          onRecommendAnother={handleRecommendAnother}
          onChangeFilters={scrollToFilters}
        />
      )}
    </div>
  );
}
