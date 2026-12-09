import { OPENROUTER_API_URL } from "@/lib/constants";
import {
  hasExcludedIngredientViolation,
  parseAndNormalizeRecipes,
  RecipeParseError,
} from "@/lib/parse-recipes";
import {
  DEFAULT_RECIPE_MODEL,
  RECIPE_MAX_TOKENS,
  RECIPE_TARGET_COUNT,
  RECIPE_TEMPERATURE,
  RECIPE_TIMEOUT_MS,
} from "@/lib/recipe-constants";
import { buildRecipeSystemPrompt, buildRecipeUserPrompt } from "@/lib/recipe-prompt";
import type { ConfirmedIngredient } from "@/types/ingredients";
import {
  RecipeApiError,
  type GeneratedRecipe,
  type RecipePreferences,
} from "@/types/recipes";

if (typeof window !== "undefined") {
  throw new Error("openrouter-recipe는 서버에서만 사용할 수 있습니다.");
}

const PLACEHOLDER_KEY = "sk-or-v1-your-api-key-here";

export interface GenerateRecipesOptions {
  ingredients: ConfirmedIngredient[];
  preferences: RecipePreferences;
  excludeTitles?: string[];
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  /** 테스트 주입용 환경변수 오버라이드 */
  env?: Record<string, string | undefined>;
}

export interface GenerateRecipesServiceResult {
  recipes: GeneratedRecipe[];
  partial: boolean;
  model: string;
  retried: boolean;
  jsonModeFallback: boolean;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.ceil(n) : undefined;
}

class UpstreamHttpError extends Error {
  constructor(
    public status: number,
    public retryAfterSec?: number,
    public bodySnippet?: string,
  ) {
    super(`upstream ${status}`);
  }
}

function normalizeTitleKey(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, "");
}

export async function generateRecipesWithOpenRouter(
  options: GenerateRecipesOptions,
): Promise<GenerateRecipesServiceResult> {
  const env = options.env ?? process.env;
  const apiKey = env.OPENROUTER_API_KEY;
  if (!apiKey || apiKey === PLACEHOLDER_KEY) {
    throw new RecipeApiError(
      "UPSTREAM_MODEL_ERROR",
      502,
      "서버에 OpenRouter API 키가 설정되지 않았어요. .env.local을 확인해 주세요.",
    );
  }

  const primaryModel = env.OPENROUTER_RECIPE_MODEL?.trim() || DEFAULT_RECIPE_MODEL;
  const fallbackModel = env.OPENROUTER_RECIPE_FALLBACK_MODEL?.trim() || "";
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleepImpl ?? defaultSleep;
  const timeoutMs = options.timeoutMs ?? RECIPE_TIMEOUT_MS;
  const baseExcludeTitles = options.excludeTitles ?? [];

  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": env.OPENROUTER_SITE_URL || "http://localhost:3000",
    "X-Title": env.OPENROUTER_APP_TITLE || "FridgeChef AI",
  };

  let jsonModeFallback = false;
  let useJsonMode = true;
  let useReasoningOff = true;
  let retried = false;
  let usedModel = primaryModel;

  async function callOnce(
    model: string,
    systemPrompt: string,
    userPrompt: string,
    includeJsonFormat: boolean,
    includeReasoningOff: boolean,
  ): Promise<{ text: string; model: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const body: Record<string, unknown> = {
        model,
        temperature: RECIPE_TEMPERATURE,
        max_tokens: RECIPE_MAX_TOKENS,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      };
      if (includeJsonFormat) {
        body.response_format = { type: "json_object" };
      }
      if (includeReasoningOff) {
        body.reasoning = { enabled: false };
      }

      const res = await fetchImpl(OPENROUTER_API_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        let snippet: string | undefined;
        try {
          snippet = (await res.text()).slice(0, 300);
        } catch {
          snippet = undefined;
        }
        console.error(
          JSON.stringify({
            service: "openrouter-recipe",
            model,
            status: res.status,
            errorSnippet: snippet,
          }),
        );
        throw new UpstreamHttpError(
          res.status,
          parseRetryAfter(res.headers.get("retry-after")),
          snippet,
        );
      }

      const data = (await res.json()) as {
        model?: string;
        choices?: { message?: { content?: unknown } }[];
      };
      const rawContent = data.choices?.[0]?.message?.content;
      const text =
        typeof rawContent === "string"
          ? rawContent
          : Array.isArray(rawContent)
            ? rawContent
                .map((part: { text?: string }) => (typeof part?.text === "string" ? part.text : ""))
                .join("")
            : "";

      return { text, model: data.model || model };
    } finally {
      clearTimeout(timer);
    }
  }

  async function callWithResilience(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<{ text: string; model: string }> {
    let model = primaryModel;

    const invoke = async (targetModel: string) => {
      try {
        return await callOnce(targetModel, systemPrompt, userPrompt, useJsonMode, useReasoningOff);
      } catch (err) {
        // FR-2.2 & T2-03: json_object 파라미터 거부(400) 시 response_format 제거 후 폴백
        if (useJsonMode && err instanceof UpstreamHttpError && err.status === 400) {
          useJsonMode = false;
          jsonModeFallback = true;
          try {
            return await callOnce(targetModel, systemPrompt, userPrompt, false, useReasoningOff);
          } catch (err2) {
            if (useReasoningOff && err2 instanceof UpstreamHttpError && err2.status === 400) {
              useReasoningOff = false;
              return await callOnce(targetModel, systemPrompt, userPrompt, false, false);
            }
            throw err2;
          }
        }
        if (useReasoningOff && err instanceof UpstreamHttpError && err.status === 400) {
          useReasoningOff = false;
          return await callOnce(targetModel, systemPrompt, userPrompt, useJsonMode, false);
        }
        throw err;
      }
    };

    try {
      return await invoke(model);
    } catch (err) {
      if (
        !(err instanceof UpstreamHttpError) ||
        (err.status !== 404 && err.status !== 429 && err.status !== 503)
      ) {
        throw err;
      }
      const retryAfter = err.retryAfterSec;
      if (fallbackModel && fallbackModel !== primaryModel) {
        model = fallbackModel;
        return await invoke(model);
      }
      if (err.status !== 404 && (retryAfter === undefined || retryAfter <= 3)) {
        await sleep(1500);
        return await invoke(model);
      }
      throw err;
    }
  }

  /** 호출 + 파싱(실패 시 오류 요약과 함께 1회 자동 재시도) */
  async function requestAndParse(
    targetCount: number,
    excludeTitles: string[],
    feedback?: string,
  ): Promise<GeneratedRecipe[]> {
    const systemPrompt = buildRecipeSystemPrompt(targetCount);
    const userPrompt = buildRecipeUserPrompt({
      ingredients: options.ingredients,
      preferences: options.preferences,
      excludeTitles,
      targetCount,
      validationFeedback: feedback,
    });

    const first = await callWithResilience(systemPrompt, userPrompt);
    usedModel = first.model;
    try {
      return parseAndNormalizeRecipes(first.text);
    } catch (firstParseErr) {
      retried = true;
      const reason =
        firstParseErr instanceof Error ? firstParseErr.message : "유효한 JSON 형식이 아닙니다.";
      const retryPrompt = buildRecipeUserPrompt({
        ingredients: options.ingredients,
        preferences: options.preferences,
        excludeTitles,
        targetCount,
        validationFeedback: `이전 응답이 스키마 검증에 실패했습니다(${reason}). 반드시 지정된 JSON 스키마에 맞는 JSON 객체 하나만 출력하세요.`,
      });
      const second = await callWithResilience(systemPrompt, retryPrompt);
      usedModel = second.model;
      try {
        return parseAndNormalizeRecipes(second.text);
      } catch {
        throw new RecipeApiError(
          "PARSE_ERROR",
          502,
          "레시피 결과를 해석하지 못했어요. 다시 추천받아 주세요.",
        );
      }
    }
  }

  function mapError(err: unknown): never {
    if (err instanceof RecipeApiError) throw err;
    if (err instanceof RecipeParseError) {
      throw new RecipeApiError(
        "PARSE_ERROR",
        502,
        "레시피 결과를 해석하지 못했어요. 다시 추천받아 주세요.",
      );
    }
    if (err instanceof UpstreamHttpError) {
      if (err.status === 429) {
        throw new RecipeApiError(
          "RATE_LIMITED",
          429,
          "요청이 많아 잠시 후 다시 시도해주세요.",
          err.retryAfterSec ?? 30,
        );
      }
      if (err.status === 401) {
        throw new RecipeApiError(
          "UPSTREAM_MODEL_ERROR",
          502,
          "OpenRouter API 키가 유효하지 않아요. .env.local의 OPENROUTER_API_KEY를 확인해 주세요.",
        );
      }
      if (err.status === 404) {
        throw new RecipeApiError(
          "UPSTREAM_MODEL_ERROR",
          502,
          "설정된 OpenRouter 모델을 사용할 수 없어요(.env.local의 OPENROUTER_RECIPE_MODEL을 확인해 주세요).",
        );
      }
      throw new RecipeApiError(
        "UPSTREAM_MODEL_ERROR",
        502,
        "AI 모델에서 일시적인 오류가 발생했어요. 다시 시도해 주세요.",
      );
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new RecipeApiError(
        "TIMEOUT",
        504,
        "레시피 생성 시간이 초과되었어요(50초). 다시 시도해 주세요.",
      );
    }
    throw new RecipeApiError(
      "UPSTREAM_MODEL_ERROR",
      502,
      "레시피 생성 중 오류가 발생했어요. 다시 시도해 주세요.",
    );
  }

  try {
    const safeRecipes: GeneratedRecipe[] = [];
    const seenTitles = new Set<string>(baseExcludeTitles.map(normalizeTitleKey));
    let hadAllergyViolation = false;

    const collectSafe = (candidates: GeneratedRecipe[]) => {
      for (const recipe of candidates) {
        if (hasExcludedIngredientViolation(recipe, options.preferences.excludedIngredients)) {
          hadAllergyViolation = true;
          continue;
        }
        const key = normalizeTitleKey(recipe.title);
        if (seenTitles.has(key)) continue;
        seenTitles.add(key);
        safeRecipes.push(recipe);
        if (safeRecipes.length >= RECIPE_TARGET_COUNT) break;
      }
    };

    const initialBatch = await requestAndParse(RECIPE_TARGET_COUNT, baseExcludeTitles);
    collectSafe(initialBatch);

    // 3개 미만(Safety Guard 폐기 또는 모델 부족 반환) 시 보충 1회 호출
    if (safeRecipes.length < RECIPE_TARGET_COUNT) {
      const remaining = RECIPE_TARGET_COUNT - safeRecipes.length;
      const mergedExclude = [...baseExcludeTitles, ...safeRecipes.map((r) => r.title)];
      const supplementFeedback = hadAllergyViolation
        ? `제외/알레르기 재료(${options.preferences.excludedIngredients.join(", ")})와 그 파생 재료는 제목·재료·조리단계·대체재료 어디에도 절대 포함하지 마세요.`
        : undefined;

      try {
        const extraBatch = await requestAndParse(remaining, mergedExclude, supplementFeedback);
        collectSafe(extraBatch);
      } catch (suppErr) {
        // 이미 1개 이상 안전 레시피가 있으면 부분 결과로 반환
        if (safeRecipes.length === 0) {
          throw suppErr;
        }
      }
    }

    if (safeRecipes.length === 0) {
      if (hadAllergyViolation) {
        throw new RecipeApiError(
          "ALLERGY_VIOLATION_RETRY_FAILED",
          422,
          "제외/알레르기 조건과 충돌하지 않는 레시피를 찾지 못했어요. 조건을 완화하거나 재료를 조정해 주세요.",
        );
      }
      throw new RecipeApiError(
        "PARSE_ERROR",
        502,
        "조건에 맞는 레시피를 생성하지 못했어요. 다시 시도해 주세요.",
      );
    }

    return {
      recipes: safeRecipes.slice(0, RECIPE_TARGET_COUNT),
      partial: safeRecipes.length < RECIPE_TARGET_COUNT,
      model: usedModel,
      retried,
      jsonModeFallback,
    };
  } catch (err) {
    return mapError(err);
  }
}
