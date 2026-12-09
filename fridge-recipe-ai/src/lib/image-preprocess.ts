import {
  ALLOWED_MIME_TYPES,
  IMAGE_JPEG_QUALITY,
  IMAGE_MAX_DIMENSION,
  MAX_ORIGINAL_FILE_BYTES,
} from "@/lib/constants";

export type ClientErrorCode = "INVALID_FILE_TYPE" | "FILE_TOO_LARGE";

export class ImageValidationError extends Error {
  constructor(
    public code: ClientErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ImageValidationError";
  }
}

/** FR-1.1 검증: 형식(JPEG/PNG/WebP), 원본 10MB 이하 */
export function validateImageFile(file: { type: string; size: number; name?: string }): void {
  const type = file.type.toLowerCase();
  const name = (file.name ?? "").toLowerCase();
  if (type === "image/heic" || type === "image/heif" || /\.(heic|heif)$/.test(name)) {
    throw new ImageValidationError(
      "INVALID_FILE_TYPE",
      "HEIC 형식은 지원하지 않아요. JPG, PNG, WebP로 변환해 주세요.",
    );
  }
  if (!(ALLOWED_MIME_TYPES as readonly string[]).includes(type)) {
    throw new ImageValidationError("INVALID_FILE_TYPE", "JPG, PNG, WebP 형식의 사진만 올릴 수 있어요.");
  }
  if (file.size > MAX_ORIGINAL_FILE_BYTES) {
    throw new ImageValidationError("FILE_TOO_LARGE", "10MB 이하의 사진을 사용해 주세요.");
  }
}

export interface PreprocessedImage {
  dataUrl: string;
  imageHash: string;
  width: number;
  height: number;
  originalSizeBytes: number;
  processedSizeBytes: number;
}

export function fitWithin(width: number, height: number, max = IMAGE_MAX_DIMENSION) {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height };
  const scale = max / longest;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

async function loadBitmap(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // 폴백으로 진행
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("이미지를 불러오지 못했어요."));
      el.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const digest = await crypto.subtle.digest("SHA-256", data);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  // 비보안 컨텍스트 폴백 (캐시 키 용도의 간이 해시)
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

/** FR-1.1 전처리: 긴 변 1024px, JPEG 0.8, EXIF 방향 보정, Base64 Data URL */
export async function preprocessImageFile(file: File): Promise<PreprocessedImage> {
  validateImageFile(file);
  const bitmap = await loadBitmap(file);
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("이미지를 처리할 수 없는 브라우저예요.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap.source, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", IMAGE_JPEG_QUALITY);
    const base64 = dataUrl.split(",")[1] ?? "";
    const processedSizeBytes = Math.floor((base64.length * 3) / 4);
    const hash = await sha256Hex(dataUrl);
    return {
      dataUrl,
      imageHash: `sha256:${hash}`,
      width,
      height,
      originalSizeBytes: file.size,
      processedSizeBytes,
    };
  } finally {
    bitmap.close();
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}
