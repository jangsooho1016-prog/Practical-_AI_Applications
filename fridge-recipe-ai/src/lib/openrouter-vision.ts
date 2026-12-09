import { DEFAULT_VISION_MODEL, OPENROUTER_API_URL, VISION_TIMEOUT_MS } from "@/lib/constants";
import { parseAndNormalizeRecognition, type ParsedRecognition } from "@/lib/parse-recognition";
import { buildVisionPrompt } from "@/lib/vision-prompt";
import { ApiError } from "@/types/ingredients";

if (typeof window !== "undefined") {
  throw new Error("openrouter-vision은 서버에서만 사용할 수 있습니다.");
}

const PLACEHOLDER_KEY = "sk-or-v1-your-api-key-here";

export interface RecognizeOptions {
  imageDataUrl: string;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  /** 테스트 주입용 환경변수 오버라이드 */
  env?: Record<string, string | undefined>;
}

export interface RecognizeResult extends ParsedRecognition {
  model: string;
  retried: boolean;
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

export async function recognizeIngredientsWithOpenRouter(
  options: RecognizeOptions,
): Promise<RecognizeResult> {
  const env = options.env ?? process.env;
  const apiKey = env.OPENROUTER_API_KEY;
  if (!apiKey || apiKey === PLACEHOLDER_KEY) {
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

  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": env.OPENROUTER_SITE_URL || "http://localhost:3000",
    "X-Title": env.OPENROUTER_APP_TITLE || "FridgeChef AI",
  };

  let useReasoningOff = true;

  /** 단일 호출 → 모델 응답 텍스트와 실제 모델명 반환 */
  async function callOnce(model: string, prompt: string, includeReasoningOff = useReasoningOff) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      // system 역할 및 response_format 은 사용하지 않는다 (Gemma 3 free 호환성)
      const body: Record<string, unknown> = {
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
            service: "openrouter-vision",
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

  /** 400(reasoning 미지원) / 404 / 429 / 503 처리 */
  async function callWithResilience(prompt: string) {
    const invoke = async (targetModel: string) => {
      try {
        return await callOnce(targetModel, prompt, useReasoningOff);
      } catch (err) {
        if (useReasoningOff && err instanceof UpstreamHttpError && err.status === 400) {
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
    if (err instanceof Error && err.name === "AbortError") {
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
      // 파싱 실패 → 1회 자동 재시도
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
