import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: { unoptimized: true },
  experimental: {
    // 전처리된 이미지(Base64) 요청 본문을 허용하기 위한 여유값
  },
};

export default nextConfig;
