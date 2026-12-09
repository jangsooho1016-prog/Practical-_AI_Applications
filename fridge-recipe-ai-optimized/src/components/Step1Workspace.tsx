"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnalysisProgress, type AnalysisStage } from "@/components/AnalysisProgress";
import { ErrorBanner, type DisplayError } from "@/components/ErrorBanner";
import { ImagePreviewCard } from "@/components/ImagePreviewCard";
import { ImageUploadZone } from "@/components/ImageUploadZone";
import { IngredientListPanel } from "@/components/IngredientListPanel";
import { StickyConfirmBar } from "@/components/StickyConfirmBar";
import { useAuth } from "@/context/AuthContext";
import { useFridge } from "@/context/FridgeContext";
import { useModalA11y } from "@/hooks/useModalA11y";
import {
  getRetryAfterSec,
  NETWORK_ERROR_MESSAGE,
  readJsonSafe,
  SERVER_ERROR_MESSAGE,
} from "@/lib/client-errors";
import {
  ImageValidationError,
  preprocessImageFile,
  type PreprocessedImage,
} from "@/lib/image-preprocess";
import { toConfirmedIngredients, toEditable } from "@/lib/ingredient-utils";
import type {
  ApiErrorResponse,
  EditableIngredient,
  RecognizeIngredientsResponse,
} from "@/types/ingredients";

type PendingAction = { type: "file"; file: File } | { type: "reanalyze" } | { type: "remove" } | null;

export function Step1Workspace() {
  const router = useRouter();
  const { setConfirmedIngredients } = useFridge();
  const { user, profile } = useAuth();

  const [image, setImage] = useState<PreprocessedImage | null>(null);
  const [ingredients, setIngredients] = useState<EditableIngredient[] | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<DisplayError | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [stage, setStage] = useState<AnalysisStage>("optimizing");
  const [cooldownSec, setCooldownSec] = useState(0);
  const [pending, setPending] = useState<PendingAction>(null);
  const [processing, setProcessing] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const confirmDialogRef = useRef<HTMLDivElement>(null);
  const confirmCancelRef = useRef<HTMLButtonElement>(null);

  // "편집 내용 폐기" 확인 모달: 포커스 트랩·Esc 취소·스크롤 잠금 (실수 방지를 위해 '취소'에 초기 포커스)
  useModalA11y({
    open: pending !== null,
    containerRef: confirmDialogRef,
    onClose: () => setPending(null),
    initialFocusRef: confirmCancelRef,
  });

  // 쿨다운 카운트다운
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = setTimeout(() => setCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldownSec]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const loadFile = useCallback(async (file: File) => {
    setError(null);
    setProcessing(true);
    try {
      const processed = await preprocessImageFile(file);
      setImage(processed);
      setIngredients(null);
      setNotes(null);
      setDirty(false);
    } catch (e) {
      if (e instanceof ImageValidationError) {
        setError({ code: e.code, message: e.message });
      } else {
        setError({
          code: "INVALID_FILE_TYPE",
          message: e instanceof Error ? e.message : "이미지를 처리하지 못했어요.",
        });
      }
    } finally {
      setProcessing(false);
    }
  }, []);

  const handleFileSelected = useCallback(
    (file: File) => {
      if (image && ingredients && dirty) {
        setPending({ type: "file", file });
        return;
      }
      void loadFile(file);
    },
    [image, ingredients, dirty, loadFile],
  );

  const handleUploadError = useCallback((message: string) => {
    setError({ code: "UPSTREAM_MODEL_ERROR", message, title: "샘플 사진을 불러오지 못했어요" });
  }, []);

  const runAnalysis = useCallback(
    async (force: boolean) => {
      if (!image || analyzing || cooldownSec > 0) return;
      setError(null);
      setAnalyzing(true);
      setStage("optimizing");
      const controller = new AbortController();
      abortRef.current = controller;
      const stageTimer = setTimeout(() => setStage("analyzing"), 400);
      try {
        const res = await fetch("/api/ingredients/recognize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image: image.dataUrl, imageHash: image.imageHash, forceRefresh: force }),
          signal: controller.signal,
        });
        setStage("organizing");
        if (!res.ok) {
          const payload = await readJsonSafe<ApiErrorResponse>(res);
          // JSON 이 아닌 오류 응답(게이트웨이 시간 초과·HTML 오류 페이지 등)은 상태 코드로 안내
          const err: DisplayError = payload?.error ??
            (res.status === 429
              ? { code: "RATE_LIMITED", message: "" }
              : res.status === 413
                ? { code: "FILE_TOO_LARGE", message: "" }
                : res.status === 504
                  ? {
                      code: "UPSTREAM_MODEL_ERROR",
                      message: "분석 시간이 너무 오래 걸렸어요. AI 서버가 붐비는 중일 수 있어요.",
                    }
                  : { code: "UPSTREAM_MODEL_ERROR", message: SERVER_ERROR_MESSAGE });
          setError(err);
          if (err.code === "RATE_LIMITED") {
            setCooldownSec(err.retryAfterSec ?? getRetryAfterSec(res, payload) ?? 30);
          }
          return;
        }
        const data = (await res.json()) as RecognizeIngredientsResponse;
        setIngredients(toEditable(data.ingredients));
        setNotes(data.notes);
        setDirty(false);
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setError({ code: "UPSTREAM_MODEL_ERROR", message: NETWORK_ERROR_MESSAGE });
      } finally {
        clearTimeout(stageTimer);
        setAnalyzing(false);
        abortRef.current = null;
      }
    },
    [image, analyzing, cooldownSec],
  );

  function requestAnalyze() {
    if (ingredients && dirty) {
      setPending({ type: "reanalyze" });
      return;
    }
    void runAnalysis(ingredients !== null);
  }

  function requestRemove() {
    if (ingredients && dirty) {
      setPending({ type: "remove" });
      return;
    }
    resetAll();
  }

  function resetAll() {
    setImage(null);
    setIngredients(null);
    setNotes(null);
    setDirty(false);
    setError(null);
  }

  function confirmPending() {
    const action = pending;
    setPending(null);
    if (!action) return;
    if (action.type === "file") void loadFile(action.file);
    else if (action.type === "reanalyze") void runAnalysis(true);
    else resetAll();
  }

  function handleConfirm() {
    if (!ingredients) return;
    const confirmed = toConfirmedIngredients(ingredients);
    setConfirmedIngredients(confirmed);
    // FR-3.4 옵트인: 로그인 + 스캔 히스토리 허용 시 재료 텍스트만 저장 (이미지 미저장)
    if (user && profile?.saveScanHistory && confirmed.length > 0) {
      void fetch("/api/scan-histories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ingredients: confirmed }),
      }).catch(() => undefined);
    }
    router.push("/recipes");
  }

  function handleIngredientsChange(next: EditableIngredient[]) {
    setIngredients(next);
    setDirty(true);
  }

  const showResults = ingredients !== null;
  // 렌더마다 병합 변환을 반복하지 않도록 재료 목록이 바뀔 때만 계산
  const confirmedCount = useMemo(
    () => (ingredients ? toConfirmedIngredients(ingredients).length : 0),
    [ingredients],
  );

  if (!image) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        {error && (
          <ErrorBanner
            error={error}
            cooldownSec={0}
            canRetry={false}
            onRetry={() => undefined}
            onPickAnother={() => setError(null)}
          />
        )}
        <ImageUploadZone
          onFileSelected={handleFileSelected}
          onError={handleUploadError}
          disabled={processing}
        />
        {processing && <p className="text-center text-sm text-ink-muted">사진을 최적화하고 있어요...</p>}
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <ImagePreviewCard
            image={image}
            analyzing={analyzing}
            analyzed={showResults}
            cooldownSec={cooldownSec}
            onAnalyze={requestAnalyze}
            onReplace={() => replaceInputRef.current?.click()}
            onRemove={requestRemove}
          />
          <input
            ref={replaceInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            aria-label="사진 교체 파일 선택"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileSelected(f);
              e.target.value = "";
            }}
          />
        </div>

        <div className="space-y-4 lg:col-span-7">
          {error && (
            <ErrorBanner
              error={error}
              cooldownSec={cooldownSec}
              canRetry={error.code !== "FILE_TOO_LARGE" && error.code !== "INVALID_FILE_TYPE"}
              onRetry={() => void runAnalysis(true)}
              onPickAnother={() => {
                setError(null);
                replaceInputRef.current?.click();
              }}
            />
          )}

          {analyzing ? (
            <AnalysisProgress stage={stage} onCancel={() => abortRef.current?.abort()} />
          ) : showResults ? (
            <IngredientListPanel ingredients={ingredients} notes={notes} onChange={handleIngredientsChange} />
          ) : (
            !error && (
              <div className="card p-6 text-center text-sm text-ink-muted">
                왼쪽 사진을 확인한 뒤 <strong className="text-ink">재료 분석하기</strong>를 눌러 주세요.
              </div>
            )
          )}
        </div>
      </div>

      {showResults && <StickyConfirmBar count={confirmedCount} onConfirm={handleConfirm} />}

      {pending && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
        >
          <div ref={confirmDialogRef} className="card w-full max-w-sm space-y-4 p-5 outline-none">
            <h2 id="confirm-title" className="text-base font-bold">
              편집한 내용이 사라져요
            </h2>
            <p className="text-sm text-ink-muted">
              지금까지 수정·추가·삭제한 재료 목록이 폐기됩니다. 계속할까요?
            </p>
            <div className="flex justify-end gap-2">
              <button
                ref={confirmCancelRef}
                type="button"
                className="btn-secondary"
                onClick={() => setPending(null)}
              >
                취소
              </button>
              <button type="button" className="btn-primary" onClick={confirmPending}>
                계속하기
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
