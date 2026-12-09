import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        cream: "#FAF8F5",
        line: "#E7E2DA",
        herb: { DEFAULT: "#2D6A4F", dark: "#1F4D38", soft: "#E6F0EA" },
        amberwarn: { DEFAULT: "#D97706", soft: "#FFFBEB" },
        ink: { DEFAULT: "#1F2A24", muted: "#5F6B64" },
      },
      fontFamily: {
        sans: [
          "Pretendard",
          "Apple SD Gothic Neo",
          "Malgun Gothic",
          "Noto Sans KR",
          "system-ui",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
