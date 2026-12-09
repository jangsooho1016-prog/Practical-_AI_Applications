import {
  DEFAULT_VISION_MODEL,
  VISION_DEADLINE_MS,
  VISION_MIN_CALL_BUDGET_MS,
  VISION_TIMEOUT_MS,
} from "@/lib/constants";
import {
  buildOpenRouterHeaders,
  defaultSleep,
  isTimeoutError,
  isUnsupportedParam400,
  OPENROUTER_PLACEHOLDER_KEY,
  postChatCompletion,
  REASONING_PARAM_RE,
  RequestBudget,
  UpstreamHttpError,
} from "@/lib/openrouter-client";
import { parseAndNormalizeRecognition, type ParsedRecognition } from "@/lib/parse-recognition";
import { buildVisionPrompt } from "@/lib/vision-prompt";
import { ApiError } from "@/types/ingredients";

if (typeof window !== "undefined") {
  throw new Error("openrouter-vision은 서버에서만 사용할 수 있습니다.");
}

export interface RecognizeOptions {
  imageDataUrl: string;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  /** 호출 1회 타임아웃 상한 */
  timeoutMs?: number;
  /** 요청 전체(재시도·폴백 포함) 시간 예산 */
  deadlineMs?: number;
  /** 테스트 주입용 환경변수 오버라이드 */
  env?: Record<string, string | undefined>;
}

export interface RecognizeResult extends ParsedRecognition {
  model: string;
  retried: boolean;
}

export async function recognizeIngredientsWithOpenRouter(
  options: RecognizeOptions,
): Promise<RecognizeResult> {
  const env = options.env ?? process.env;
  const apiKey = env.OPENROUTER_API_KEY;
  if (!apiKey || apiKey === OPENROUTER_PLACEHOLDER_KEY) {
    throw new ApiError(
      "UPSTREAM_MODEL_ERROR",
      502,
      "서버에 OpenRouter API 키가 설정되지 않았어요. .env.local을 확인해 주세요.",
    );
  }
  const primaryModel = env.OPENROUTER_VISION_MODEL || DEFAULT_VISION_MODEL;
  const fallbackModel = env.OPENROUTER_VISION_FALLBACK_MODEL || "";
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleepImpl ?? defaultSleep;
  const timeoutMs = options.timeoutMs ?? VISION_TIMEOUT_MS;

  const budget = new RequestBudget(options.deadlineMs ?? VISION_DEADLINE_MS);
  const headers = buildOpenRouterHeaders(apiKey, env);

  let useReasoningOff = true;

  /** 단일 호출 → 모델 응답 텍스트와 실제 모델명 반환 */
  async function callOnce(model: string, prompt: string, includeReasoningOff = useReasoningOff) {
    // system 역할 및 response_format 은 사용하지 않는다 (Gemma 3 free 호환성)
    const body: Record<string, unknown> & { model: string } = {
      model,
      temperature: 0.2,
      max_tokens: 4096,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: options.imageDataUrl } },
          ],
        },
      ],
    };
    if (includeReasoningOff) body.reasoning = { enabled: false };
    return postChatCompletion({
      fetchImpl,
      headers,
      body,
      timeoutMs: budget.callTimeout(timeoutMs),
      service: "openrouter-vision",
    });
  }

  /** 추가 호출(재시도/폴백) 전에 남은 예산 확인. 부족하면 원래 오류를 그대로 던진다. */
  function ensureBudget(original: unknown, extraWaitMs = 0): void {
    if (!budget.canAfford(VISION_MIN_CALL_BUDGET_MS + extraWaitMs)) throw original;
  }

  /** 400(reasoning 미지원) / 404 / 429 / 503 처리 */
  async function callWithResilience(prompt: string) {
    const invoke = async (targetModel: string) => {
      try {
        return await callOnce(targetModel, prompt, useReasoningOff);
      } catch (err) {
        if (useReasoningOff && isUnsupportedParam400(err, REASONING_PARAM_RE)) {
          ensureBudget(err);
          useReasoningOff = false;
          return await callOnce(targetModel, prompt, false);
        }
        throw err;
      }
    };

    let model = primaryModel;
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
        ensureBudget(err);
        model = fallbackModel;
        return await invoke(model);
      }
      if (err.status !== 404 && (retryAfter === undefined || retryAfter <= 3)) {
        ensureBudget(err, 1500);
        await sleep(1500);
        return await invoke(model);
      }
      throw err;
    }
  }

  function mapError(err: unknown): never {
    if (err instanceof ApiError) throw err;
    if (err instanceof UpstreamHttpError) {
      if (err.status === 429) {
        throw new ApiError(
          "RATE_LIMITED",
          429,
          "요청이 많아 잠시 후 다시 시도해주세요.",
          err.retryAfterSec ?? 30,
        );
      }
      if (err.status === 401) {
        throw new ApiError(
          "UPSTREAM_MODEL_ERROR",
          502,
          "OpenRouter API 키가 유효하지 않아요. .env.local의 OPENROUTER_API_KEY를 확인해 주세요.",
        );
      }
      if (err.status === 404) {
        throw new ApiError(
          "UPSTREAM_MODEL_ERROR",
          502,
          "설정된 OpenRouter 모델을 사용할 수 없어요(.env.local의 OPENROUTER_VISION_MODEL을 확인해 주세요).",
        );
      }
      throw new ApiError("UPSTREAM_MODEL_ERROR", 502, "AI 모델에서 일시적인 오류가 발생했어요. 다시 시도해 주세요.");
    }
    if (isTimeoutError(err)) {
      throw new ApiError("UPSTREAM_MODEL_ERROR", 502, "AI 분석 시간이 초과되었어요. 다시 시도해 주세요.");
    }
    throw new ApiError("UPSTREAM_MODEL_ERROR", 502, "AI 모델 호출 중 오류가 발생했어요. 다시 시도해 주세요.");
  }

  let retried = false;
  let usedModel = primaryModel;
  try {
    const first = await callWithResilience(buildVisionPrompt(false));
    usedModel = first.model;
    try {
      const parsed = parseAndNormalizeRecognition(first.text);
      return { ...parsed, model: usedModel, retried };
    } catch {
      // 파싱 실패 → 1회 자동 재시도 (요청 전체 데드라인 내에서만)
      if (!budget.canAfford(VISION_MIN_CALL_BUDGET_MS)) {
        throw new ApiError("PARSE_ERROR", 502, "분석 결과를 해석하지 못했어요. 다시 분석해 주세요.");
      }
      retried = true;
    }
    const second = await callWithResilience(buildVisionPrompt(true));
    usedModel = second.model;
    try {
      const parsed = parseAndNormalizeRecognition(second.text);
      return { ...parsed, model: usedModel, retried };
    } catch {
      throw new ApiError("PARSE_ERROR", 502, "분석 결과를 해석하지 못했어요. 다시 분석해 주세요.");
    }
  } catch (err) {
    return mapError(err);
  }
}
