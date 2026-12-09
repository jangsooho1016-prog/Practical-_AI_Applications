"use client";

import { Camera, ClipboardPaste, ImagePlus, Lock, UploadCloud } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { SAMPLE_FRIDGE_IMAGES } from "@/lib/constants";

interface Props {
  onFileSelected: (file: File) => void;
  /** 샘플 이미지 로드 실패 등 업로드 영역 내부 오류 알림 */
  onError?: (message: string) => void;
  disabled?: boolean;
}

export function ImageUploadZone({ onFileSelected, onError, disabled }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  // 자식 요소 위를 지날 때 dragenter/dragleave 가 번갈아 발생해 강조가 깜빡이지 않도록 깊이를 센다
  const dragDepthRef = useRef(0);
  const [sampleLoading, setSampleLoading] = useState<string | null>(null);

  const handleFiles = useCallback(
    (files: FileList | File[] | null) => {
      if (!files || disabled) return;
      const file = files[0];
      if (file) onFileSelected(file);
    },
    [disabled, onFileSelected],
  );

  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      if (disabled) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            onFileSelected(file);
            return;
          }
        }
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [disabled, onFileSelected]);

  async function loadSample(sample: (typeof SAMPLE_FRIDGE_IMAGES)[number]) {
    if (disabled) return;
    setSampleLoading(sample.id);
    try {
      const res = await fetch(sample.src);
      if (!res.ok) throw new Error(`sample fetch failed: ${res.status}`);
      const blob = await res.blob();
      const ext = blob.type.includes("png") ? "png" : "jpg";
      onFileSelected(new File([blob], `${sample.id}.${ext}`, { type: blob.type || "image/jpeg" }));
    } catch {
      onError?.("샘플 사진을 불러오지 못했어요. 잠시 후 다시 시도하거나 직접 사진을 올려 주세요.");
    } finally {
      setSampleLoading(null);
    }
  }

  return (
    <div className="space-y-5">
      <div
        role="button"
        tabIndex={0}
        aria-label="냉장고 사진을 끌어놓거나 눌러서 선택하세요"
        onClick={() => !disabled && fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !disabled) {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragEnter={(e) => {
          e.preventDefault();
          dragDepthRef.current += 1;
          setDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!dragging) setDragging(true);
        }}
        onDragLeave={() => {
          dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
          if (dragDepthRef.current === 0) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          dragDepthRef.current = 0;
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-herb ${
          dragging ? "border-herb bg-herb-soft" : "border-line bg-white hover:border-herb"
        } ${disabled ? "pointer-events-none opacity-60" : ""}`}
      >
        <UploadCloud className="h-10 w-10 text-herb" aria-hidden />
        <p className="text-base font-semibold">
          {dragging ? "여기에 놓으면 사진이 올라가요" : "냉장고 사진을 여기에 끌어다 놓으세요"}
        </p>
        <p className="text-sm text-ink-muted">JPG · PNG · WebP, 최대 10MB</p>
        <p className="flex items-center gap-1.5 text-xs text-ink-muted">
          <ClipboardPaste className="h-4 w-4" aria-hidden />
          Ctrl+V 로 클립보드 이미지를 붙여넣을 수도 있어요
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" className="btn-primary flex-1" disabled={disabled} onClick={() => fileInputRef.current?.click()}>
          <ImagePlus className="h-5 w-5" aria-hidden />
          사진 선택
        </button>
        <button type="button" className="btn-secondary flex-1" disabled={disabled} onClick={() => cameraInputRef.current?.click()}>
          <Camera className="h-5 w-5" aria-hidden />
          카메라 촬영
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        data-testid="file-input"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        data-testid="camera-input"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />

      <section aria-labelledby="sample-heading">
        <h2 id="sample-heading" className="mb-2 text-sm font-semibold">
          샘플 사진으로 체험하기
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {SAMPLE_FRIDGE_IMAGES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              disabled={disabled || sampleLoading !== null}
              onClick={() => void loadSample(sample)}
              className="card group flex items-center gap-3 p-2 text-left transition-colors hover:border-herb disabled:opacity-60"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={sample.src} alt="" className="h-16 w-20 flex-none rounded-lg object-cover" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{sample.title}</span>
                <span className="block truncate text-xs text-ink-muted">
                  {sampleLoading === sample.id ? "불러오는 중..." : sample.description}
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <p className="flex items-start gap-2 rounded-lg bg-herb-soft p-3 text-xs leading-relaxed text-herb-dark">
        <Lock className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
        업로드한 사진은 분석 직후 폐기되며 서버에 저장되지 않습니다. 무료 AI 모델(OpenRouter) 특성상
        분석 요청이 모델 제공자의 데이터 정책에 따라 처리될 수 있습니다.
      </p>
    </div>
  );
}
