"use client";

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

/** 열려 있는 모달 스택 — Esc·Tab 은 가장 위(마지막에 열린) 모달만 처리한다. */
const modalStack: symbol[] = [];
let scrollLockCount = 0;
let savedBodyOverflow = "";

function lockBodyScroll() {
  if (typeof document === "undefined") return;
  if (scrollLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  scrollLockCount += 1;
}

function unlockBodyScroll() {
  if (typeof document === "undefined") return;
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount === 0) document.body.style.overflow = savedBodyOverflow;
}

function getFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true",
  );
}

interface Options {
  /** 모달이 열려 있는지 */
  open: boolean;
  /** 포커스를 가둘 모달 본문(카드) 요소 */
  containerRef: RefObject<HTMLElement | null>;
  /** Esc 로 닫을 때 호출. 생략하면 Esc 로 닫히지 않는다. */
  onClose?: () => void;
  /** 처음 포커스할 요소. 생략 시 initialFocusSelector → 모달 본문 순으로 포커스한다. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** 처음 포커스할 요소 선택자 (예: "input") */
  initialFocusSelector?: string;
}

/**
 * 모달 공통 접근성 처리
 * - 열릴 때: 초기 포커스 이동, 배경 스크롤 잠금
 * - 열려 있는 동안: Tab/Shift+Tab 포커스 트랩, Esc 로 닫기 (가장 위 모달만)
 * - 닫힐 때: 모달을 열기 전 포커스 위치로 복귀
 */
export function useModalA11y({
  open,
  containerRef,
  onClose,
  initialFocusRef,
  initialFocusSelector,
}: Options) {
  // onClose 가 렌더마다 바뀌어도 리스너를 다시 붙이지 않도록 최신 값만 참조한다.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const initialFocusSelectorRef = useRef(initialFocusSelector);
  initialFocusSelectorRef.current = initialFocusSelector;

  useEffect(() => {
    if (!open) return;
    const id = Symbol("modal");
    modalStack.push(id);
    const previouslyFocused =
      typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
    lockBodyScroll();

    const container = containerRef.current;
    if (container) {
      const selector = initialFocusSelectorRef.current;
      const target =
        initialFocusRef?.current ??
        (selector ? container.querySelector<HTMLElement>(selector) : null) ??
        container;
      if (target === container && !container.hasAttribute("tabindex")) {
        container.setAttribute("tabindex", "-1");
      }
      target.focus({ preventScroll: true });
    }

    function onKeyDown(e: KeyboardEvent) {
      if (modalStack[modalStack.length - 1] !== id) return;
      if (e.key === "Escape") {
        if (e.isComposing || !onCloseRef.current) return;
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const root = containerRef.current;
      if (!root) return;
      const focusable = getFocusable(root);
      if (focusable.length === 0) {
        e.preventDefault();
        root.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = active ? root.contains(active) : false;
      if (e.shiftKey && (active === first || active === root || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const idx = modalStack.indexOf(id);
      if (idx >= 0) modalStack.splice(idx, 1);
      unlockBodyScroll();
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
    // containerRef / initialFocusRef 는 안정 참조(useRef)라 열림 여부만 의존성으로 둔다.
  }, [open, containerRef, initialFocusRef]);
}
