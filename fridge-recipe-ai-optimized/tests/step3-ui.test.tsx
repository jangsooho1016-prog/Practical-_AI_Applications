// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GlobalAuthShell } from "@/components/auth/GlobalAuthShell";
import { Step2Workspace } from "@/components/recipes/Step2Workspace";
import { AuthProvider } from "@/context/AuthContext";
import { FridgeProvider } from "@/context/FridgeContext";
import { SESSION_STORAGE_KEY } from "@/lib/constants";
import type { ConfirmedIngredient } from "@/types/ingredients";
import type { UserProfile } from "@/types/profile";
import type { GenerateRecipesResponse } from "@/types/recipes";

const INGREDIENTS: ConfirmedIngredient[] = [
  { name: "계란", category: "dairy_egg", quantity: "6개", source: "ai" },
  { name: "김치", category: "processed", quantity: "1통", source: "ai" },
];

const MOCK_RECIPES: GenerateRecipesResponse = {
  recipes: [
    {
      schemaVersion: 1,
      tempId: "temp-1",
      title: "김치계란볶음밥",
      summary: "간단 볶음밥",
      cuisine: "korean",
      difficulty: "easy",
      totalTimeMinutes: 15,
      servings: 2,
      estimatedCaloriesPerServing: 500,
      ingredients: [{ name: "김치", amount: "1컵", type: "owned" }],
      steps: [{ order: 1, instruction: "볶는다.", timerMinutes: 3 }],
      substitutions: [],
      tips: [],
      matchRate: 100,
      missingCount: 0,
    },
  ],
  partial: false,
  meta: {
    model: "deepseek/deepseek-chat-v3.1:free",
    latencyMs: 500,
    retried: false,
    jsonModeFallback: false,
    cached: false,
    generatedAt: "2026-12-09T21:00:00+09:00",
  },
};

const LOGGED_IN_PROFILE: UserProfile = {
  id: "u1",
  nickname: "민지",
  dietType: "general",
  allergies: ["새우"],
  dislikedIngredients: ["고수"],
  preferredCuisines: ["korean"],
  defaultServings: 3,
  cookingLevel: "beginner",
  assumePantry: true,
  saveScanHistory: false,
  onboardingCompleted: true,
  createdAt: "2026-12-09T20:00:00+09:00",
  updatedAt: "2026-12-09T20:00:00+09:00",
};

function renderWithAuth() {
  window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(INGREDIENTS));
  return render(
    <FridgeProvider>
      <AuthProvider>
        <Step2Workspace />
        <GlobalAuthShell />
      </AuthProvider>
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

describe("Step 3 통합 UI (Auth · Profile Prefill · Pending Save Intent)", () => {
  it("T3-01 & T3-11: 비로그인 저장 클릭 → 가입 + 온보딩 건너뛰기 → 레시피 자동 저장 완료", async () => {
    const user = userEvent.setup();
    const saveCalls: unknown[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/auth/me") {
        return new Response(JSON.stringify({ user: null, profile: null }), { status: 200 });
      }
      if (url === "/api/recipes/generate") {
        return new Response(JSON.stringify(MOCK_RECIPES), { status: 200 });
      }
      if (url === "/api/auth/signup") {
        return new Response(
          JSON.stringify({
            user: { id: "u1", email: "new@example.com" },
            profile: { ...LOGGED_IN_PROFILE, onboardingCompleted: false, allergies: [], dislikedIngredients: [] },
            needsOnboarding: true,
          }),
          { status: 201 },
        );
      }
      if (url === "/api/profile" && init?.method === "PATCH") {
        return new Response(JSON.stringify({ ...LOGGED_IN_PROFILE, onboardingCompleted: true }), {
          status: 200,
        });
      }
      if (url === "/api/saved-recipes" && init?.method === "POST") {
        saveCalls.push(JSON.parse(init.body as string));
        return new Response(
          JSON.stringify({ id: "saved-1", title: "김치계란볶음밥" }),
          { status: 201 },
        );
      }
      return new Response("{}", { status: 404 });
    });

    renderWithAuth();

    // 레시피 생성 후 저장 클릭 (비로그인)
    await user.click(screen.getByRole("button", { name: "레시피 추천받기" }));
    const card = await screen.findByTestId("recipe-card");
    await user.click(within(card).getByRole("button", { name: /김치계란볶음밥 저장하기/ }));

    // 로그인/가입 모달에 Pending Save 안내 표시
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByTestId("pending-save-banner")).toHaveTextContent("자동으로 저장돼요");

    // 회원가입 탭으로 전환 후 가입
    await user.click(within(dialog).getByRole("button", { name: "회원가입" }));
    await user.type(within(dialog).getByLabelText("이메일"), "new@example.com");
    await user.type(within(dialog).getByLabelText("비밀번호"), "Password123");
    await user.click(within(dialog).getByRole("button", { name: "가입하고 시작하기" }));

    // 온보딩 모달 → 건너뛰기 클릭 시 자동 저장 실행
    const onboarding = await screen.findByRole("dialog");
    await user.click(within(onboarding).getByRole("button", { name: "건너뛰기" }));

    await waitFor(() => expect(saveCalls).toHaveLength(1));
    expect(await screen.findByTestId("global-toast")).toHaveTextContent("자동으로 저장되었어요");
  });

  it("T3-02, T3-03, T3-04: 프로필 알레르기 '새우'는 잠금 적용(제거 불가)되고 비선호 '고수'는 1회성 해제 가능", async () => {
    const user = userEvent.setup();
    let lastGenerateBody: { preferences?: { excludedIngredients?: string[] } } | null = null;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/auth/me") {
        return new Response(
          JSON.stringify({
            user: { id: "u1", email: "minji@example.com" },
            profile: LOGGED_IN_PROFILE,
          }),
          { status: 200 },
        );
      }
      if (url === "/api/recipes/generate") {
        lastGenerateBody = JSON.parse(init?.body as string);
        return new Response(JSON.stringify(MOCK_RECIPES), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });

    renderWithAuth();

    // 프로필 알레르기 적용 배지 & 프리필 확인
    expect(await screen.findByTestId("profile-allergy-badge")).toHaveTextContent(
      "프로필 알레르기 적용",
    );
    expect(screen.getByTestId("servings-value")).toHaveTextContent("3인분");
    expect(screen.getByTestId("excluded-list")).toHaveTextContent("새우");
    expect(screen.getByTestId("excluded-list")).toHaveTextContent("고수");

    // T3-03: 알레르기 '새우' 제거 시도 → 불가 + 안내 표시
    await user.click(screen.getByRole("button", { name: "새우 프로필 알레르기 잠금" }));
    expect(screen.getByTestId("allergy-lock-notice")).toHaveTextContent("프로필 설정에서 수정");
    expect(screen.getByTestId("excluded-list")).toHaveTextContent("새우");

    // T3-04: 비선호 재료 '고수'는 1회성 해제 가능
    await user.click(screen.getByRole("button", { name: "고수 제외 해제" }));
    expect(screen.getByTestId("excluded-list")).not.toHaveTextContent("고수");

    // 생성 요청 시 '새우' 포함, '고수' 제외 확인
    await user.click(screen.getByRole("button", { name: "레시피 추천받기" }));
    await waitFor(() => expect(lastGenerateBody).not.toBeNull());
    expect(lastGenerateBody!.preferences?.excludedIngredients).toContain("새우");
    expect(lastGenerateBody!.preferences?.excludedIngredients).not.toContain("고수");
  });

  it("T3-15: Auth/DB 장애 상태에서도 2단계 Guest 레시피 생성은 정상 동작하고 저장 시 안내 표시", async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/auth/me") {
        return new Response("Internal Error", { status: 500 });
      }
      if (url === "/api/recipes/generate") {
        return new Response(JSON.stringify(MOCK_RECIPES), { status: 200 });
      }
      return new Response("{}", { status: 500 });
    });

    renderWithAuth();

    await user.click(screen.getByRole("button", { name: "레시피 추천받기" }));
    const card = await screen.findByTestId("recipe-card");
    expect(card).toHaveTextContent("김치계란볶음밥");

    await user.click(within(card).getByRole("button", { name: /김치계란볶음밥 저장하기/ }));
    expect(await screen.findByTestId("save-notice")).toHaveTextContent("일시적으로 저장 기능을 사용할 수 없어요");
  });
});
