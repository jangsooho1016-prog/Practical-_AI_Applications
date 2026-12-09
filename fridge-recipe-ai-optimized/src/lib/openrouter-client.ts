import { OPENROUTER_API_URL } from "@/lib/constants";

/**
 * OpenRouter Chat Completions 공통 저수준 클라이언트 (서버 전용).
 * openrouter-vision / openrouter-recipe 가 공유한다.
 */

if (typeof window !== "undefined") {
  throw new Error("openrouter-client는 서버에서만 사용할 수 있습니다.");
}

export const OPENROUTER_PLACEHOLDER_KEY = "sk-or-v1-your-api-key-here";

export const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.ceil(n) : undefined;
}

export class UpstreamHttpError extends Error {
  constructor(
    public status: number,
    public retryAfterSec?: number,
    public bodySnippet?: string,
  ) {
    super(`upstream ${status}`);
  }
}

/** 요청 전체 데드라인 초과 (재시도·폴백을 더 이상 시도할 시간이 없음) */
export class DeadlineExceededError extends Error {
  constructor() {
    super("request deadline exceeded");
    this.name = "DeadlineExceededError";
  }
}

export function isTimeoutError(err: unknown): boolean {
  return (
    err instanceof DeadlineExceededError ||
    (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError"))
  );
}

/**
 * 요청 전체 시간 예산. 각 호출의 타임아웃을 min(perCall, 남은 시간)으로 잘라
 * 재시도/폴백이 직렬로 겹쳐도 라우트 maxDuration 을 넘지 않게 한다.
 */
export class RequestBudget {
  private readonly deadline: number;
  constructor(
    totalMs: number,
    private readonly now: () => number = Date.now,
  ) {
    this.deadline = now() + totalMs;
  }

  remainingMs(): number {
    return Math.max(0, this.deadline - this.now());
  }

  /** 최소 minMs 이상 남아 있는가 */
  canAfford(minMs: number): boolean {
    return this.remainingMs() >= minMs;
  }

  /** 이번 호출에 쓸 타임아웃. 남은 시간이 없으면 DeadlineExceededError */
  callTimeout(perCallMs: number): number {
    const remaining = this.remainingMs();
    if (remaining <= 0) throw new DeadlineExceededError();
    return Math.min(perCallMs, remaining);
  }
}

/**
 * 400 응답이 특정 요청 파라미터(reasoning / response_format 등) 미지원 때문인지 추정.
 * 본문이 비어 있으면 원인을 알 수 없으므로 기존 동작과 같이 폴백을 허용한다.
 */
export function isUnsupportedParam400(
  err: unknown,
  keywords: RegExp,
  otherParamKeywords?: RegExp,
): boolean {
  if (!(err instanceof UpstreamHttpError) || err.status !== 400) return false;
  const snippet = err.bodySnippet?.trim();
  if (!snippet) return true;
  if (keywords.test(snippet)) return true;
  // 다른 파라미터를 명시적으로 지목하면 이 파라미터 문제는 아님
  if (otherParamKeywords?.test(snippet)) return false;
  return /not supported|unsupported|unrecognized|invalid param/i.test(snippet);
}

export const REASONING_PARAM_RE = /reasoning|thinking/i;
export const RESPONSE_FORMAT_PARAM_RE = /response_format|json_object|json mode|structured/i;

export function buildOpenRouterHeaders(
  apiKey: string,
  env: Record<string, string | undefined>,
): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": env.OPENROUTER_SITE_URL || "http://localhost:3000",
    "X-Title": env.OPENROUTER_APP_TITLE || "FridgeChef AI",
  };
}

function extractMessageText(rawContent: unknown): string {
  if (typeof rawContent === "string") return rawContent;
  if (Array.isArray(rawContent)) {
    return rawContent
      .map((part: { text?: unknown }) => (typeof part?.text === "string" ? part.text : ""))
      .join("");
  }
  return "";
}

export interface ChatCompletionCall {
  fetchImpl: typeof fetch;
  headers: Record<string, string>;
  body: Record<string, unknown> & { model: string };
  timeoutMs: number;
  /** 로그 식별자 */
  service: string;
}

/** 단일 호출 → 모델 응답 텍스트와 실제 모델명 반환. 비 2xx 는 UpstreamHttpError. */
export async function postChatCompletion({
  fetchImpl,
  headers,
  body,
  timeoutMs,
  service,
}: ChatCompletionCall): Promise<{ text: string; model: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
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
        JSON.stringify({ service, model: body.model, status: res.status, errorSnippet: snippet }),
      );
      throw new UpstreamHttpError(res.status, parseRetryAfter(res.headers.get("retry-after")), snippet);
    }

    const data = (await res.json()) as {
      model?: string;
      choices?: { message?: { content?: unknown } }[];
    };
    return {
      text: extractMessageText(data.choices?.[0]?.message?.content),
      model: data.model || body.model,
    };
  } finally {
    clearTimeout(timer);
  }
}
