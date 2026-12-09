/**
 * 클라이언트 화면용 오류 문구 헬퍼.
 * - 서버가 JSON 이 아닌 응답(예: 500 HTML 페이지)을 돌려줘도 "네트워크 오류"로 오안내하지 않도록
 *   응답 본문 파싱 실패와 실제 연결 실패(fetch reject)를 구분한다.
 * - 서버 응답 형식은 그대로 두고, 화면에 보여줄 문구만 결정한다.
 */

export interface ApiErrorBody {
  error?: { code?: string; message?: string; retryAfterSec?: number };
}

/** fetch 자체가 실패했을 때(오프라인·서버 미응답) 보여줄 문구 */
export const NETWORK_ERROR_MESSAGE =
  "서버에 연결하지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.";

/** 서버가 5xx 이거나 해석할 수 없는 응답을 보냈을 때 보여줄 문구 */
export const SERVER_ERROR_MESSAGE =
  "서버에 일시적인 문제가 생겼어요. 잠시 후 다시 시도해 주세요.";

/** 응답 본문을 JSON 으로 읽되, 실패하면 예외 대신 null 을 돌려준다. */
export async function readJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** 429 응답의 대기 시간(초). 본문의 retryAfterSec → Retry-After 헤더 순으로 확인한다. */
export function getRetryAfterSec(res: Response, body: ApiErrorBody | null): number | null {
  const fromBody = body?.error?.retryAfterSec;
  if (typeof fromBody === "number" && Number.isFinite(fromBody) && fromBody > 0) {
    return Math.ceil(fromBody);
  }
  const header = res.headers?.get?.("Retry-After");
  const parsed = header ? Number(header) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? Math.ceil(parsed) : null;
}

/** 30 → "30초", 90 → "1분 30초", 120 → "2분" */
export function formatWait(sec: number): string {
  const s = Math.max(1, Math.ceil(sec));
  if (s < 60) return `${s}초`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return rest === 0 ? `${m}분` : `${m}분 ${rest}초`;
}

export function rateLimitMessage(sec: number | null): string {
  return sec
    ? `요청이 너무 잦아요. ${formatWait(sec)} 후에 다시 시도해 주세요.`
    : "요청이 너무 잦아요. 잠시 기다린 뒤 다시 시도해 주세요.";
}

/**
 * 실패 응답을 사용자 문구로 바꾼다.
 * 우선순위: 429 대기 안내 → 서버가 준 한국어 메시지 → 상태 코드별 기본 안내 → fallback
 */
export function describeHttpError(
  res: Response,
  body: ApiErrorBody | null,
  fallback: string,
): string {
  if (res.status === 429 || body?.error?.code === "RATE_LIMITED") {
    return rateLimitMessage(getRetryAfterSec(res, body));
  }
  const serverMessage = body?.error?.message?.trim();
  if (serverMessage) return serverMessage;
  if (res.status === 401) return "로그인이 만료되었어요. 다시 로그인해 주세요.";
  if (res.status === 404) return "요청한 정보를 찾을 수 없어요. 이미 삭제되었을 수 있어요.";
  if (res.status === 413) return "보낼 내용이 너무 많아요. 내용을 줄인 뒤 다시 시도해 주세요.";
  if (res.status >= 500 || !body) return SERVER_ERROR_MESSAGE;
  return fallback;
}
