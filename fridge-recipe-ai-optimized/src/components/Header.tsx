"use client";

import { Bookmark, Check, ChefHat, LogIn, LogOut, ShieldCheck, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";

export function Header() {
  const pathname = usePathname();
  const { user, profile, loading, openAuthModal, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // 사용자 메뉴: 바깥 클릭·Esc 로 닫기 (Esc 는 메뉴 버튼으로 포커스 복귀)
  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(e: Event) {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  // 페이지 이동 시 열린 메뉴 닫기
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const isRecipes = pathname?.startsWith("/recipes");
  const isSaved = pathname?.startsWith("/saved");
  const isProfile = pathname?.startsWith("/profile");
  const currentStep = isSaved || isProfile ? 3 : isRecipes ? 2 : 1;

  const steps = [
    { n: 1, label: "재료 인식", href: "/" },
    { n: 2, label: "레시피 추천", href: "/recipes" },
    { n: 3, label: "내 레시피 북", href: "/saved" },
  ];

  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-bold text-herb-dark">
          <ChefHat className="h-6 w-6" aria-hidden />
          <span className="text-lg">FridgeChef AI</span>
        </Link>

        <ol className="flex items-center gap-1 text-xs sm:gap-2 sm:text-sm" aria-label="진행 단계">
          {steps.map((step, i) => {
            const active = step.n === currentStep && !isProfile;
            const completed = step.n < currentStep;
            const badgeClass = active
              ? "bg-herb text-white"
              : completed
                ? "bg-herb-soft text-herb-dark hover:bg-herb/15"
                : "bg-cream text-ink-muted hover:text-ink";

            const content = (
              <span
                aria-current={active ? "step" : undefined}
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium transition-colors ${badgeClass}`}
              >
                {completed ? (
                  <Check className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <span className="font-bold">{step.n}</span>
                )}
                <span className="hidden sm:inline">{step.label}</span>
              </span>
            );

            return (
              <li key={step.n} className="flex items-center gap-1 sm:gap-2">
                {!active ? <Link href={step.href}>{content}</Link> : content}
                {i < steps.length - 1 && (
                  <span className="text-line" aria-hidden>
                    —
                  </span>
                )}
              </li>
            );
          })}
        </ol>

        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1 rounded-full bg-herb-soft px-2.5 py-1 text-xs font-medium text-herb-dark md:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            사진 미저장
          </span>

          {loading ? (
            <span className="h-9 w-20 rounded-lg bg-cream" aria-hidden />
          ) : user ? (
            <div className="relative" ref={menuWrapRef}>
              <button
                ref={menuButtonRef}
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="flex min-h-[40px] items-center gap-2 rounded-full border border-line bg-cream px-3 text-xs font-semibold text-ink hover:border-herb sm:text-sm"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-herb text-xs font-bold text-white">
                  {(profile?.nickname ?? user.email).slice(0, 1).toUpperCase()}
                </span>
                <span className="max-w-[100px] truncate">{profile?.nickname ?? user.email}</span>
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="card absolute right-0 z-40 mt-2 w-48 overflow-hidden bg-white py-1 shadow-lg"
                >
                  <Link
                    href="/saved"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-[40px] items-center gap-2 px-3.5 text-sm text-ink hover:bg-cream"
                  >
                    <Bookmark className="h-4 w-4 text-herb" aria-hidden />
                    내 레시피 북
                  </Link>
                  <Link
                    href="/profile"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-[40px] items-center gap-2 px-3.5 text-sm text-ink hover:bg-cream"
                  >
                    <User className="h-4 w-4 text-herb" aria-hidden />
                    프로필 설정
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      void logout();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-2 border-t border-line px-3.5 text-left text-sm text-ink-muted hover:bg-cream hover:text-ink"
                  >
                    <LogOut className="h-4 w-4" aria-hidden />
                    로그아웃
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal({ mode: "login" })}
              className="btn-secondary min-h-[40px] px-3 text-xs sm:text-sm"
            >
              <LogIn className="h-4 w-4" aria-hidden />
              로그인
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
