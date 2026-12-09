// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImageUploadZone } from "@/components/ImageUploadZone";
import { RecipeCard } from "@/components/recipes/RecipeCard";
import { RecipeErrorBanner } from "@/components/recipes/RecipeErrorBanner";
import { RecipeGenerationProgress } from "@/components/recipes/RecipeGenerationProgress";
import { useModalA11y } from "@/hooks/useModalA11y";
import {
  describeHttpError,
  formatWait,
  readJsonSafe,
  SERVER_ERROR_MESSAGE,
} from "@/lib/client-errors";
import type { GeneratedRecipe } from "@/types/recipes";

afterEach(() => {
  cleanup();
  document.body.style.overflow = "";
});

const RECIPE: GeneratedRecipe = {
  schemaVersion: 1,
  tempId: "rec-1",
  title: "참치김치덮밥",
  summary: "15분 완성",
  cuisine: "korean",
  difficulty: "easy",
  totalTimeMinutes: 15,
  servings: 2,
  estimatedCaloriesPerServing: null,
  ingredients: [],
  steps: [],
  substitutions: [],
  tips: [],
  matchRate: 100,
  missingCount: 0,
};

describe("client-errors", () => {
  it("JSON 이 아닌 500 응답은 네트워크 오류가 아니라 서버 오류로 안내한다", async () => {
    const res = new Response("<html>Internal Error</html>", { status: 500 });
    const body = await readJsonSafe(res);
    expect(body).toBeNull();
    expect(describeHttpError(res, null, "fallback")).toBe(SERVER_ERROR_MESSAGE);
  });

  it("429 는 Retry-After 대기 시간을 읽기 쉬운 형태로 안내한다", () => {
    const res = new Response("{}", { status: 429, headers: { "Retry-After": "90" } });
    expect(describeHttpError(res, {}, "fallback")).toContain("1분 30초 후에 다시 시도");
    expect(formatWait(45)).toBe("45초");
    expect(formatWait(120)).toBe("2분");
  });

  it("서버가 준 한국어 메시지를 우선 사용한다", () => {
    const res = new Response("{}", { status: 400 });
    expect(
      describeHttpError(res, { error: { code: "VALIDATION_ERROR", message: "닉네임은 2~20자" } }, "x"),
    ).toBe("닉네임은 2~20자");
  });
});

describe("RecipeErrorBanner", () => {
  it("VALIDATION_ERROR 는 원인과 함께 '조건 수정하기'·'다시 추천받기'를 제공한다", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    render(
      <RecipeErrorBanner
        error={{ code: "VALIDATION_ERROR", message: "제외/알레르기 재료는 최대 60개" }}
        cooldownSec={0}
        onRetry={() => undefined}
        onEditFilters={onEdit}
        showProfileLink
      />,
    );
    expect(screen.getByTestId("recipe-error-detail")).toHaveTextContent("최대 60개");
    expect(screen.getByRole("button", { name: /다시 추천받기/ })).toBeEnabled();
    expect(screen.getByRole("link", { name: /프로필 설정 열기/ })).toHaveAttribute("href", "/profile");
    await user.click(screen.getByRole("button", { name: /조건 수정하기/ }));
    expect(onEdit).toHaveBeenCalledOnce();
  });
});

describe("RecipeCard 저장 상태", () => {
  it("저장 중·저장됨 상태를 라벨로 구분한다", () => {
    const { rerender } = render(
      <RecipeCard recipe={RECIPE} maxTimeMinutes={null} saved={false} saving onSelect={vi.fn()} onSave={vi.fn()} />,
    );
    expect(screen.getByRole("button", { name: "참치김치덮밥 저장 중" })).toBeDisabled();

    rerender(
      <RecipeCard recipe={RECIPE} maxTimeMinutes={null} saved saving={false} onSelect={vi.fn()} onSave={vi.fn()} />,
    );
    const savedBtn = screen.getByRole("button", { name: "참치김치덮밥 저장됨" });
    expect(savedBtn).toBeDisabled();
    expect(savedBtn).toHaveTextContent("저장됨");
  });
});

describe("RecipeGenerationProgress", () => {
  it("실제 최대 대기 시간과 경과 시간을 안내한다", () => {
    render(<RecipeGenerationProgress stage="crafting" onCancel={() => undefined} />);
    expect(screen.getByTestId("recipe-progress-hint")).toHaveTextContent("최대 약 55초");
    expect(screen.getByTestId("recipe-progress-hint")).not.toHaveTextContent("10~30초");
    expect(screen.getByTestId("recipe-elapsed")).toHaveTextContent("0초 경과");
  });
});

function ModalHarness() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useModalA11y({ open, containerRef: ref, onClose: () => setOpen(false), initialFocusSelector: "input" });
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        열기
      </button>
      {open && (
        <div role="dialog" aria-modal="true">
          <div ref={ref}>
            <input aria-label="첫 입력" />
            <button type="button">마지막</button>
          </div>
        </div>
      )}
    </>
  );
}

describe("useModalA11y", () => {
  it("초기 포커스·포커스 트랩·스크롤 잠금·Esc 닫기·포커스 복귀", async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);
    const opener = screen.getByRole("button", { name: "열기" });
    await user.click(opener);

    expect(screen.getByLabelText("첫 입력")).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");

    await user.tab();
    expect(screen.getByRole("button", { name: "마지막" })).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText("첫 입력")).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(opener).toHaveFocus();
  });
});

describe("ImageUploadZone 드래그 강조", () => {
  it("자식 요소 위를 지나도 강조가 꺼지지 않고, 영역을 완전히 벗어나면 꺼진다", () => {
    render(<ImageUploadZone onFileSelected={vi.fn()} />);
    const zone = screen.getByRole("button", { name: /냉장고 사진을 끌어놓거나/ });
    const child = zone.querySelector("p")!;

    fireEvent.dragEnter(zone);
    fireEvent.dragEnter(child);
    fireEvent.dragLeave(zone); // 부모 → 자식 이동 시 부모에서 발생하는 dragleave
    expect(zone.className).toContain("bg-herb-soft");

    fireEvent.dragLeave(child);
    expect(zone.className).not.toContain("bg-herb-soft");
  });
});
