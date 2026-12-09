import type { Metadata, Viewport } from "next";
import "./globals.css";
import { GlobalAuthShell } from "@/components/auth/GlobalAuthShell";
import { Header } from "@/components/Header";
import { AuthProvider } from "@/context/AuthContext";
import { FridgeProvider } from "@/context/FridgeContext";

export const metadata: Metadata = {
  title: "FridgeChef AI — 냉장고 사진으로 재료 인식 · 레시피 추천",
  description:
    "냉장고 사진 한 장으로 보유 식재료를 인식하고 맞춤 레시피를 추천·저장하는 웹 애플리케이션입니다.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="min-h-screen bg-cream text-ink">
        <FridgeProvider>
          <AuthProvider>
            <Header />
            <main className="mx-auto w-full max-w-6xl px-4 pb-32 pt-6 sm:px-6">{children}</main>
            <GlobalAuthShell />
          </AuthProvider>
        </FridgeProvider>
      </body>
    </html>
  );
}
