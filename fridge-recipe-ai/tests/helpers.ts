export function makeDataUrl(kind: "jpeg" | "png" | "webp" | "fake", extraBytes = 0): string {
  let head: number[];
  let mime = `image/${kind}`;
  if (kind === "jpeg") head = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1];
  else if (kind === "png") head = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];
  else if (kind === "webp") head = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
  else {
    head = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0, 0, 0, 0, 0]; // GIF 바이트를 JPEG 로 위장
    mime = "image/jpeg";
  }
  const buf = Buffer.concat([Buffer.from(head), Buffer.alloc(extraBytes, 1)]);
  return `data:${mime};base64,${buf.toString("base64")}`;
}
