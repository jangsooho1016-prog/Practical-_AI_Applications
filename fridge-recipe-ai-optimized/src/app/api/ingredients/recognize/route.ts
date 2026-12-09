import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_CONTENT_LENGTH_BYTES } from "@/lib/constants";
import {
  BodyTooLargeError,
  codedErrorResponse,
  getClientIp,
  readJsonBodyWithLimit,
} from "@/lib/http";
import { recognizeIngredientsWithOpenRouter } from "@/lib/openrouter-vision";
import { ipRateLimiter, recognitionCache, validateImageDataUrl } from "@/lib/server-guards";
import {
  ApiError,
  type RecognizeIngredientsResponse,
} from "@/types/ingredients";

export const runtime = "nodejs";
export const maxDuration = 60;

const NOT_FOOD_MESSAGE =
  "냉장고나 식재료 사진이 아닌 것 같아요. 냉장고 내부나 식재료가 잘 보이는 사진을 올려주세요.";

const bodySchema = z.object({
  image: z.string().min(1),
  imageHash: z.string().optional(),
  forceRefresh: z.boolean().optional(),
});

export async function POST(req: Request) {
  try {
    const contentLength = Number(req.headers.get("content-length") ?? 0);
    if (contentLength > MAX_CONTENT_LENGTH_BYTES) {
      throw new ApiError("FILE_TOO_LARGE", 413, "이미지 용량이 너무 커요. 더 작은 사진을 사용해 주세요.");
    }

    const rate = ipRateLimiter.check(getClientIp(req));
    if (!rate.allowed) {
      throw new ApiError("RATE_LIMITED", 429, "요청이 너무 잦아요. 잠시 후 다시 시도해주세요.", rate.retryAfterSec);
    }

    let json: unknown;
    try {
      // Content-Length 없는 chunked 요청도 실제 바이트 수로 상한 검사
      json = await readJsonBodyWithLimit(req, MAX_CONTENT_LENGTH_BYTES);
    } catch (err) {
      if (err instanceof BodyTooLargeError) {
        throw new ApiError("FILE_TOO_LARGE", 413, "이미지 용량이 너무 커요. 더 작은 사진을 사용해 주세요.");
      }
      throw new ApiError("INVALID_REQUEST", 400, "요청 형식이 올바르지 않아요.");
    }
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      throw new ApiError("INVALID_FILE_TYPE", 400, "이미지 데이터가 올바르지 않아요.");
    }
    const { image, forceRefresh } = parsed.data;

    const validated = validateImageDataUrl(image);
    const hash = validated.hash;
    const started = Date.now();

    if (!forceRefresh) {
      const cached = recognitionCache.get(hash);
      if (cached) {
        console.info(
          JSON.stringify({ imageHash: hash, imageBytes: validated.bytes, model: cached.model, latencyMs: Date.now() - started, retried: false, cached: true }),
        );
        if (!cached.isFoodImage) {
          throw new ApiError("NOT_FOOD_IMAGE", 422, NOT_FOOD_MESSAGE);
        }
        const body: RecognizeIngredientsResponse = {
          isFoodImage: true,
          ingredients: cached.ingredients.map((i) => ({ id: crypto.randomUUID(), ...i })),
          notes: cached.notes,
          meta: { model: cached.model, latencyMs: Date.now() - started, retried: false, cached: true },
        };
        return NextResponse.json(body);
      }
    }

    const result = await recognizeIngredientsWithOpenRouter({ imageDataUrl: validated.dataUrl });
    const latencyMs = Date.now() - started;
    // 로그에는 이미지 해시/크기/지연만 기록 (원본 이미지 제외)
    console.info(
      JSON.stringify({ imageHash: hash, imageBytes: validated.bytes, model: result.model, latencyMs, retried: result.retried, cached: false }),
    );

    recognitionCache.set(hash, {
      isFoodImage: result.isFoodImage,
      ingredients: result.ingredients.map(({ id: _id, ...rest }) => rest),
      notes: result.notes,
      model: result.model,
    });

    if (!result.isFoodImage) {
      throw new ApiError("NOT_FOOD_IMAGE", 422, NOT_FOOD_MESSAGE);
    }

    const body: RecognizeIngredientsResponse = {
      isFoodImage: true,
      ingredients: result.ingredients,
      notes: result.notes,
      meta: { model: result.model, latencyMs, retried: result.retried, cached: false },
    };
    return NextResponse.json(body);
  } catch (err) {
    if (err instanceof ApiError) return codedErrorResponse(err);
    console.error("[recognize] unexpected error", err instanceof Error ? err.message : "unknown");
    return codedErrorResponse(new ApiError("UPSTREAM_MODEL_ERROR", 502, "알 수 없는 오류가 발생했어요. 다시 시도해 주세요."));
  }
}
