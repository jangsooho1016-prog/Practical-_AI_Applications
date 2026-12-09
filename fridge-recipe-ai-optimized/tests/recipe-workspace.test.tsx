// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Step2Workspace } from "@/components/recipes/Step2Workspace";
import { FridgeProvider } from "@/context/FridgeContext";
import { SESSION_STORAGE_KEY } from "@/lib/constants";
import type { ConfirmedIngredient } from "@/types/ingredients";
import type { GenerateRecipesResponse, RecipePreferences } from "@/types/recipes";

const SAMPLE_INGREDIENTS: ConfirmedIngredient[] = [
  { name: "계란", category: "dairy_egg", quantity: "6개", source: "ai" },
  { name: "김치", category: "processed", quantity: "1통", source: "ai" },
  { name: "참치캔", category: "processed", quantity: "1개", source: "manual" },
  { name: "대파", category: "vegetable", quantity: "1단", source: "ai" },
];

const MOCK_API_RESPONSE: GenerateRecipesResponse = {
  recipes: [
    {
      schemaVersion: 1,
      tempId: "rec-1",
      title: "참치김치덮밥",
      summary: "15분 완성 든든한 덮밥",
      cuisine: "korean",
      difficulty: "easy",
      totalTimeMinutes: 15,
      servings: 2,
      estimatedCaloriesPerServing: 520,
      ingredients: [
        { name: "김치", amount: "1컵", type: "owned" },
        { name: "참치캔", amount: "1개", type: "owned" },
        { name: "간장", amount: "1큰술", type: "pantry" },
        { name: "깨소금", amount: "약간", type: "missing" },
      ],
      steps: [{ order: 1, instruction: "팬에 김치와 참치를 볶는다.", timerMinutes: 3 }],
      substitutions: [{ ingredient: "참치캔", alternative: "두부" }],
      tips: ["설탕을 반 작은술 넣으면 감칠맛이 살아나요."],
      matchRate: 67,
      missingCount: 1,
    },
    {
      schemaVersion: 1,
      tempId: "rec-2",
      title: "대파계란볶음밥",
      summary: "파기름으로 향을 낸 볶음밥",
      cuisine: "korean",
      difficulty: "easy",
      totalTimeMinutes: 12,
      servings: 2,
      estimatedCaloriesPerServing: 480,
      ingredients: [{ name: "계란", amount: "2개", type: "owned" }],
      steps: [{ order: 1, instruction: "대파를 볶아 파기름을 낸다.", timerMinutes: 2 }],
      substitutions: [],
      tips: [],
      matchRate: 100,
      missingCount: 0,
    },
    {
      schemaVersion: 1,
      tempId: "rec-3",
      title: "참치계란전",
      summary: "간단한 반찬 메뉴",
      cuisine: "korean",
      difficulty: "easy",
      totalTimeMinutes: 15,
      servings: 2,
      estimatedCaloriesPerServing: 360,
      ingredients: [{ name: "참치캔", amount: "1개", type: "owned" }],
      steps: [{ order: 1, instruction: "노릇하게 부친다.", timerMinutes: 4 }],
      substitutions: [],
      tips: [],
      matchRate: 100,
      missingCount: 0,
    },
  ],
  partial: false,
  meta: {
    model: "deepseek/deepseek-chat-v3.1:free",
    latencyMs: 1200,
    retried: false,
    jsonModeFallback: false,
    cached: false,
    generatedAt: "2026-12-09T20:30:00+09:00",
  },
};

function renderWorkspace(
  ingredients: ConfirmedIngredient[],
  initialPreferences?: Partial<RecipePreferences>,
) {
  window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(ingredients));
  return render(
    <FridgeProvider>
      <Step2Workspace initialPreferences={initialPreferences} />
    </FridgeProvider>,
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("Step2Workspace UI", () => {
  it("T2-07: 재료가 0개이면 레시피 추천받기 버튼이 비활성이다", () => {
    renderWorkspace([]);
    expect(screen.getByRole("button", { name: "레시피 추천받기" })).toBeDisabled();
  });

  it("T2-08: 재료가 1개이면 재료 추가 권유 배너를 표시한다", () => {
    renderWorkspace([{ name: "계란", category: "dairy_egg", quantity: "2개", source: "ai" }]);
    expect(screen.getByTestId("low-ingredient-banner")).toHaveTextContent(
      "재료를 더 추가하면 추천이 좋아져요",
    );
  });

  it("T2-10: '15분 컷' 프리셋 클릭 시 maxTimeMinutes=15, difficulty=easy 로 요청한다", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(MOCK_API_RESPONSE), { status: 200 }));

    renderWorkspace(SAMPLE_INGREDIENTS);
    await user.click(screen.getByRole("button", { name: "15분 컷" }));
    await user.click(screen.getByRole("button", { name: "레시피 추천받기" }));

    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    const body = JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string);
    expect(body.preferences).toMatchObject({ maxTimeMinutes: 15, difficulty: "easy" });
  });

  it("T2-01 & T2-09: 레시피 3종과 매칭률을 표시하고 '다른 레시피 추천' 시 excludeTitles를 전달한다", async () => {
    const user = userEvent.setup();
    const nowSpy = vi.spyOn(Date, "now");
    nowSpy.mockReturnValue(10_000);

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify(MOCK_API_RESPONSE), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(MOCK_API_RESPONSE), { status: 200 }));

    renderWorkspace(SAMPLE_INGREDIENTS);
    await user.click(screen.getByRole("button", { name: "레시피 추천받기" }));

    const cards = await screen.findAllByTestId("recipe-card");
    expect(cards).toHaveLength(3);
    expect(within(cards[0]).getByTestId("match-rate")).toHaveTextContent("67%");

    // 3초 연타 방지 간격 경과 후 재추천 클릭
    nowSpy.mockReturnValue(20_000);
    const anotherButtons = screen.getAllByRole("button", { name: "다른 레시피 추천" });
    await user.click(anotherButtons[0]);

    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    const secondBody = JSON.parse((fetchSpy.mock.calls[1][1] as RequestInit).body as string);
    expect(secondBody.excludeTitles).toEqual(["참치김치덮밥", "대파계란볶음밥", "참치계란전"]);
  });

  it("T2-12: 429 응답 시 쿨다운 카운트다운을 표시하고 버튼을 차단한다", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: "RATE_LIMITED", message: "잠시 후 다시 시도해 주세요.", retryAfterSec: 20 },
        }),
        { status: 429 },
      ),
    );

    renderWorkspace(SAMPLE_INGREDIENTS);
    await user.click(screen.getByRole("button", { name: "레시피 추천받기" }));

    expect(await screen.findByTestId("recipe-cooldown")).toHaveTextContent("20초 후");
    expect(screen.getByRole("button", { name: /20초 대기 중/ })).toBeDisabled();
  });

  it("T2-13 & T2-14: 상세 모달에서 3그룹 체크리스트가 세션 유지되고 저장 클릭 시 3단계 안내가 표시된다", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(MOCK_API_RESPONSE), { status: 200 }),
    );

    renderWorkspace(SAMPLE_INGREDIENTS);
    await user.click(screen.getByRole("button", { name: "레시피 추천받기" }));
    const cards = await screen.findAllByTestId("recipe-card");
    await user.click(within(cards[0]).getByRole("button", { name: "자세히 보기" }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByTestId("safety-disclaimer")).toHaveTextContent("AI 추정치");

    // 보유(김치)는 기본 체크, 추가 필요(깨소금)는 기본 미체크
    const missingCheckbox = within(dialog).getByRole("checkbox", { name: /깨소금/ });
    expect(missingCheckbox).not.toBeChecked();
    await user.click(missingCheckbox);
    expect(missingCheckbox).toBeChecked();

    // 저장 버튼 클릭 → 3단계 로그인 안내 (T2-14)
    await user.click(within(dialog).getByRole("button", { name: "저장하기" }));
    expect(within(dialog).getByTestId("save-notice")).toHaveTextContent("3단계 로그인 연동");

    // 모달을 닫았다 다시 열어도 체크 상태 유지 (T2-13)
    await user.click(within(dialog).getByRole("button", { name: "상세 닫기" }));
    await user.click(within(cards[0]).getByRole("button", { name: "자세히 보기" }));
    const reopenedDialog = screen.getByRole("dialog");
    expect(within(reopenedDialog).getByRole("checkbox", { name: /깨소금/ })).toBeChecked();
  });

  it("3단계 연동 준비: initialPreferences prop이 조건 폼에 자동 프리필된다", () => {
    renderWorkspace(SAMPLE_INGREDIENTS, {
      servings: 4,
      excludedIngredients: ["새우", "땅콩"],
      cuisine: "japanese",
    });

    expect(screen.getByTestId("servings-value")).toHaveTextContent("4인분");
    expect(screen.getByTestId("excluded-list")).toHaveTextContent("새우");
    expect(screen.getByTestId("excluded-list")).toHaveTextContent("땅콩");
    expect(screen.getByRole("button", { name: "일식" })).toHaveAttribute("aria-pressed", "true");
  });
});
