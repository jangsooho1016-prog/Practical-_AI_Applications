// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { IngredientListPanel } from "@/components/IngredientListPanel";
import { StickyConfirmBar } from "@/components/StickyConfirmBar";
import { toConfirmedIngredients } from "@/lib/ingredient-utils";
import { ImageValidationError, validateImageFile } from "@/lib/image-preprocess";
import type { ConfirmedIngredient, EditableIngredient } from "@/types/ingredients";

afterEach(cleanup);

const INITIAL: EditableIngredient[] = [
  { id: "1", name: "계란", category: "dairy_egg", quantity: "6개", confidence: "high", source: "ai" },
  { id: "2", name: "김치", category: "processed", quantity: "1통", confidence: "medium", source: "ai" },
  { id: "3", name: "두부", category: "processed", quantity: null, confidence: "low", source: "ai" },
];

let lastConfirmed: ConfirmedIngredient[] | null = null;

function Harness({ initial = INITIAL }: { initial?: EditableIngredient[] }) {
  const [items, setItems] = useState(initial);
  return (
    <>
      <IngredientListPanel ingredients={items} notes={null} onChange={setItems} />
      <StickyConfirmBar
        count={toConfirmedIngredients(items).length}
        onConfirm={() => {
          lastConfirmed = toConfirmedIngredients(items);
        }}
      />
    </>
  );
}

describe("재료 검수·편집 UI", () => {
  it("low 신뢰도 항목에 '확인 필요' 라벨을 표시하고 상단에 정렬한다", () => {
    render(<Harness />);
    expect(screen.getAllByText("확인 필요").length).toBeGreaterThan(0);
    const cards = screen.getAllByTestId("ingredient-card");
    expect(cards[0]).toHaveAttribute("data-confidence", "low");
    expect(within(cards[0]).getByText("두부")).toBeInTheDocument();
  });

  it("T1-08: 삭제 후 실행 취소로 복구한다", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "김치 삭제" }));
    expect(screen.queryByText("김치")).not.toBeInTheDocument();
    expect(screen.getByText(/삭제됨/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /실행 취소/ }));
    expect(screen.getByText("김치")).toBeInTheDocument();
    expect(screen.getAllByTestId("ingredient-card")).toHaveLength(3);
  });

  it('T1-09: 수동 추가한 "참기름"이 source: manual 로 확정 목록에 포함된다', async () => {
    const user = userEvent.setup();
    lastConfirmed = null;
    render(<Harness />);
    await user.type(screen.getByLabelText("재료 직접 추가"), "참기름{Enter}");
    expect(screen.getByText("참기름")).toBeInTheDocument();
    expect(screen.getByText("직접 추가")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /이 재료로 레시피 추천받기 \(4개\)/ }));
    expect(lastConfirmed).not.toBeNull();
    const sesame = lastConfirmed!.find((i) => i.name === "참기름");
    expect(sesame).toMatchObject({ source: "manual", category: "seasoning" });
  });

  it("중복 이름을 추가하면 병합 안내를 보여주고 추가하지 않는다", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByLabelText("재료 직접 추가"), "달걀{Enter}");
    expect(screen.getAllByTestId("ingredient-card")).toHaveLength(3);
    expect(screen.getByRole("status")).toHaveTextContent("이미 목록에 있어요");
  });

  it("인라인 수정: 이름/수량을 바꾸고 저장하면 반영된다", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "두부 편집" }));
    const nameInput = screen.getByLabelText("재료 이름");
    await user.clear(nameInput);
    await user.type(nameInput, "순두부");
    await user.type(screen.getByLabelText("재료 수량"), "2봉");
    await user.click(screen.getByRole("button", { name: "저장" }));
    expect(screen.getByText("순두부")).toBeInTheDocument();
    expect(screen.getByText("2봉")).toBeInTheDocument();
  });

  it("T1-10: 재료가 0개이면 CTA 가 비활성이고 빈 상태 안내를 보여준다", () => {
    render(<Harness initial={[]} />);
    expect(screen.getByRole("button", { name: /이 재료로 레시피 추천받기 \(0개\)/ })).toBeDisabled();
    expect(screen.getByText("재료를 1개 이상 추가해 주세요")).toBeInTheDocument();
    expect(screen.getByTestId("empty-state")).toHaveTextContent("재료를 찾지 못했어요");
  });
});

describe("T1-03: 업로드 전 검증", () => {
  function codeOf(file: { type: string; size: number; name?: string }) {
    try {
      validateImageFile(file);
    } catch (e) {
      if (e instanceof ImageValidationError) return e.code;
      throw e;
    }
    return null;
  }

  it("15MB PNG 는 FILE_TOO_LARGE", () => {
    expect(codeOf({ type: "image/png", size: 15 * 1024 * 1024 })).toBe("FILE_TOO_LARGE");
  });

  it("허용 형식은 통과, 그 외(HEIC/GIF)는 INVALID_FILE_TYPE", () => {
    expect(codeOf({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(codeOf({ type: "image/webp", size: 1000 })).toBeNull();
    expect(codeOf({ type: "image/heic", size: 1000 })).toBe("INVALID_FILE_TYPE");
    expect(codeOf({ type: "image/gif", size: 1000 })).toBe("INVALID_FILE_TYPE");
  });
});
