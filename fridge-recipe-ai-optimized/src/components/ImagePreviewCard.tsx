"use client";

import { RefreshCw, ScanSearch, Trash2, Replace } from "lucide-react";
import { formatBytes, type PreprocessedImage } from "@/lib/image-preprocess";

interface Props {
  image: PreprocessedImage;
  analyzing: boolean;
  analyzed: boolean;
  cooldownSec: number;
  onAnalyze: () => void;
  onReplace: () => void;
  onRemove: () => void;
}

export function ImagePreviewCard({
  image,
  analyzing,
  analyzed,
  cooldownSec,
  onAnalyze,
  onReplace,
  onRemove,
}: Props) {
  const blocked = analyzing || cooldownSec > 0;
  return (
    <div className="card overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image.dataUrl}
        alt="업로드한 냉장고 사진 미리보기"
        className="aspect-[4/3] w-full bg-cream object-contain"
      />
      <div className="space-y-3 p-4">
        <p className="text-xs text-ink-muted">
          <span className="rounded-full bg-cream px-2 py-1 font-medium">
            {image.width}×{image.height} · {formatBytes(image.processedSizeBytes)}
          </span>
          <span className="ml-2">(원본 {formatBytes(image.originalSizeBytes)})</span>
        </p>
        <button type="button" className="btn-primary w-full" disabled={blocked} onClick={onAnalyze}>
          {analyzed ? <RefreshCw className="h-5 w-5" aria-hidden /> : <ScanSearch className="h-5 w-5" aria-hidden />}
          {analyzing
            ? "분석 중..."
            : cooldownSec > 0
              ? `${cooldownSec}초 후 다시 시도할 수 있어요`
              : analyzed
                ? "다시 분석하기"
                : "재료 분석하기"}
        </button>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary flex-1" disabled={analyzing} onClick={onReplace}>
            <Replace className="h-4 w-4" aria-hidden />
            사진 교체
          </button>
          <button type="button" className="btn-secondary flex-1" disabled={analyzing} onClick={onRemove}>
            <Trash2 className="h-4 w-4" aria-hidden />
            삭제
          </button>
        </div>
      </div>
    </div>
  );
}
