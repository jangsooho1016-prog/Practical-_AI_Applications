import { beforeEach, describe, expect, it } from "vitest";
import { POST as SIGNUP } from "@/app/api/auth/signup/route";
import { PATCH as PATCH_PROFILE } from "@/app/api/profile/route";
import {
  DELETE as DELETE_SAVED,
  GET as GET_SAVED_DETAIL,
  PATCH as PATCH_SAVED,
} from "@/app/api/saved-recipes/[id]/route";
import { GET as LIST_SAVED, POST as CREATE_SAVED } from "@/app/api/saved-recipes/route";
import {
  DELETE as CLEAR_SCAN,
  GET as LIST_SCAN,
  POST as ADD_SCAN,
} from "@/app/api/scan-histories/route";
import { resetAuthRateLimitsForTests } from "@/lib/auth";
import { resetDbForTests } from "@/lib/db/sqlite";
import { createSavedRecipe } from "@/lib/saved-recipes-repo";
import { Step3ApiError } from "@/types/profile";

function req(url: string, method: string, body?: unknown, cookie?: string) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  return new Request(url, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function signupAndGetCookie(email: string) {
  const res = await SIGNUP(
    req("http://localhost/api/auth/signup", "POST", { email, password: "Password123" }),
  );
  const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
  const json = await res.json();
  return { cookie, userId: json.user.id as string };
}

function makeRecipePayload(title: string, extraIng = "김치") {
  return {
    recipe: {
      schemaVersion: 1 as const,
      tempId: `tmp-${title}`,
      title,
      summary: `${title} 요약`,
      cuisine: "korean" as const,
      difficulty: "easy" as const,
      totalTimeMinutes: 20,
      servings: 2,
      estimatedCaloriesPerServing: 480,
      ingredients: [
        { name: extraIng, amount: "1컵", type: "owned" as const },
        { name: "계란", amount: "2개", type: "owned" as const },
        { name: "간장", amount: "1큰술", type: "pantry" as const },
        { name: "깨소금", amount: "약간", type: "missing" as const },
      ],
      steps: [{ order: 1, instruction: "중불에서 볶는다.", timerMinutes: 3 }],
      substitutions: [],
      tips: ["맛있게 드세요."],
      // 클라이언트 변조 값 테스트: 서버는 owned 2 / (2+1) = 67 로 재계산해야 함
      matchRate: 999,
      missingCount: 0,
    },
    context: {
      sourceIngredients: [{ name: extraIng, category: "processed", quantity: "1통", source: "ai" }],
      aiModel: "deepseek/deepseek-chat-v3.1:free",
    },
  };
}

describe("Saved Recipes & Scan Histories API (Step 3)", () => {
  beforeEach(() => {
    resetDbForTests(":memory:");
    resetAuthRateLimitsForTests();
  });

  it("T3-05: 레시피 저장 시 matchRate를 서버 재계산하고 동일 레시피 중복 저장은 409", async () => {
    const { cookie } = await signupAndGetCookie("save@example.com");

    const first = await CREATE_SAVED(
      req("http://localhost/api/saved-recipes", "POST", makeRecipePayload("참치김치덮밥"), cookie),
    );
    expect(first.status).toBe(201);
    const created = await first.json();
    expect(created.schemaVersion).toBe(1);
    expect(created.matchRate).toBe(67);
    expect(created.missingCount).toBe(1);

    const dup = await CREATE_SAVED(
      req("http://localhost/api/saved-recipes", "POST", makeRecipePayload("참치김치덮밥"), cookie),
    );
    expect(dup.status).toBe(409);
    expect((await dup.json()).error.code).toBe("ALREADY_SAVED");
  });

  it("T3-06: 30개 저장 상태에서 '김치' 검색 + 즐겨찾기 필터 + 페이지네이션이 300ms 이내 응답한다", async () => {
    const { cookie } = await signupAndGetCookie("search@example.com");

    for (let i = 0; i < 30; i++) {
      const title = i % 3 === 0 ? `김치요리_${i}` : `두부요리_${i}`;
      const res = await CREATE_SAVED(
        req("http://localhost/api/saved-recipes", "POST", makeRecipePayload(title, `재료${i}`), cookie),
      );
      const saved = await res.json();
      if (i % 6 === 0) {
        await PATCH_SAVED(
          req(`http://localhost/api/saved-recipes/${saved.id}`, "PATCH", { isFavorite: true }, cookie),
          { params: Promise.resolve({ id: saved.id }) },
        );
      }
    }

    const t0 = Date.now();
    const listRes = await LIST_SAVED(
      req("http://localhost/api/saved-recipes?q=김치&favorite=true&limit=12", "GET", undefined, cookie),
    );
    const elapsed = Date.now() - t0;

    expect(listRes.status).toBe(200);
    expect(elapsed).toBeLessThan(300);
    const data = await listRes.json();
    expect(data.total).toBe(5); // i = 0, 6, 12, 18, 24
    expect(data.items).toHaveLength(5);
    // 목록 응답에는 recipeData 미포함 (PRD 5.2)
    expect(data.items[0]).not.toHaveProperty("recipeData");

    // 페이지네이션 확인 (전체 30개, limit=12 -> 12 + nextCursor)
    const page1 = await (
      await LIST_SAVED(req("http://localhost/api/saved-recipes?limit=12", "GET", undefined, cookie))
    ).json();
    expect(page1.items).toHaveLength(12);
    expect(page1.nextCursor).toBeTruthy();
    const page2 = await (
      await LIST_SAVED(
        req(`http://localhost/api/saved-recipes?limit=12&cursor=${page1.nextCursor}`, "GET", undefined, cookie),
      )
    ).json();
    expect(page2.items).toHaveLength(12);
  });

  it("T3-07 & T3-08: 별점·메모·태그·요리완료 2회 및 삭제 후 Undo 복구가 동작한다", async () => {
    const { cookie } = await signupAndGetCookie("meta@example.com");
    const created = await (
      await CREATE_SAVED(
        req("http://localhost/api/saved-recipes", "POST", makeRecipePayload("계란말이"), cookie),
      )
    ).json();

    const patched = await (
      await PATCH_SAVED(
        req(
          `http://localhost/api/saved-recipes/${created.id}`,
          "PATCH",
          { isFavorite: true, rating: 5, memo: "대파를 더 넣으면 좋음", tags: ["자취", "간단"] },
          cookie,
        ),
        { params: Promise.resolve({ id: created.id }) },
      )
    ).json();
    expect(patched).toMatchObject({
      isFavorite: true,
      rating: 5,
      memo: "대파를 더 넣으면 좋음",
      tags: ["자취", "간단"],
    });

    await PATCH_SAVED(
      req(`http://localhost/api/saved-recipes/${created.id}`, "PATCH", { markCooked: true }, cookie),
      { params: Promise.resolve({ id: created.id }) },
    );
    const cooked2 = await (
      await PATCH_SAVED(
        req(`http://localhost/api/saved-recipes/${created.id}`, "PATCH", { markCooked: true }, cookie),
        { params: Promise.resolve({ id: created.id }) },
      )
    ).json();
    expect(cooked2.cookCount).toBe(2);
    expect(cooked2.lastCookedAt).toBeTruthy();

    // 삭제 후 조회 시 404
    const delRes = await DELETE_SAVED(
      req(`http://localhost/api/saved-recipes/${created.id}`, "DELETE", undefined, cookie),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(delRes.status).toBe(200);
    const afterDel = await GET_SAVED_DETAIL(
      req(`http://localhost/api/saved-recipes/${created.id}`, "GET", undefined, cookie),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(afterDel.status).toBe(404);

    // Undo 복구 (T3-08)
    const restored = await PATCH_SAVED(
      req(`http://localhost/api/saved-recipes/${created.id}`, "PATCH", { restore: true }, cookie),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(restored.status).toBe(200);
    const detailAfterRestore = await GET_SAVED_DETAIL(
      req(`http://localhost/api/saved-recipes/${created.id}`, "GET", undefined, cookie),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(detailAfterRestore.status).toBe(200);
  });

  it("T3-09 & T3-10: 타 사용자의 저장 레시피에는 조회·수정·삭제·목록 모두 접근 불가하다", async () => {
    const userA = await signupAndGetCookie("userA@example.com");
    const userB = await signupAndGetCookie("userB@example.com");

    const bRecipe = await (
      await CREATE_SAVED(
        req("http://localhost/api/saved-recipes", "POST", makeRecipePayload("B의 비밀 레시피"), userB.cookie),
      )
    ).json();

    expect(
      (
        await GET_SAVED_DETAIL(
          req(`http://localhost/api/saved-recipes/${bRecipe.id}`, "GET", undefined, userA.cookie),
          { params: Promise.resolve({ id: bRecipe.id }) },
        )
      ).status,
    ).toBe(404);

    expect(
      (
        await PATCH_SAVED(
          req(`http://localhost/api/saved-recipes/${bRecipe.id}`, "PATCH", { rating: 1 }, userA.cookie),
          { params: Promise.resolve({ id: bRecipe.id }) },
        )
      ).status,
    ).toBe(404);

    expect(
      (
        await DELETE_SAVED(
          req(`http://localhost/api/saved-recipes/${bRecipe.id}`, "DELETE", undefined, userA.cookie),
          { params: Promise.resolve({ id: bRecipe.id }) },
        )
      ).status,
    ).toBe(404);

    const aList = await (
      await LIST_SAVED(req("http://localhost/api/saved-recipes", "GET", undefined, userA.cookie))
    ).json();
    expect(aList.items).toHaveLength(0);
  });

  it("T3-13: 저장 개수 상한 초과 시 403 SAVE_LIMIT_EXCEEDED를 반환한다", async () => {
    const { userId } = await signupAndGetCookie("limit@example.com");
    createSavedRecipe(userId, makeRecipePayload("요리1"), 2);
    createSavedRecipe(userId, makeRecipePayload("요리2"), 2);

    let caught: Step3ApiError | null = null;
    try {
      createSavedRecipe(userId, makeRecipePayload("요리3"), 2);
    } catch (e) {
      caught = e as Step3ApiError;
    }
    expect(caught?.code).toBe("SAVE_LIMIT_EXCEEDED");
    expect(caught?.status).toBe(403);
  });

  it("T3-14: 스캔 히스토리 옵트인 시 재료 텍스트만 저장하며 21번째 저장 시 가장 오래된 항목 제거", async () => {
    const { cookie } = await signupAndGetCookie("scan@example.com");

    // 기본 OFF 상태에서는 403
    const denied = await ADD_SCAN(
      req(
        "http://localhost/api/scan-histories",
        "POST",
        { ingredients: [{ name: "계란", category: "dairy_egg", quantity: "6개", source: "ai" }] },
        cookie,
      ),
    );
    expect(denied.status).toBe(403);

    await PATCH_PROFILE(
      req("http://localhost/api/profile", "PATCH", { saveScanHistory: true }, cookie),
    );

    for (let i = 1; i <= 21; i++) {
      const res = await ADD_SCAN(
        req(
          "http://localhost/api/scan-histories",
          "POST",
          {
            ingredients: [{ name: `재료${i}`, category: "other", quantity: null, source: "ai" }],
            image: "data:image/jpeg;base64,SHOULD_NOT_BE_SAVED",
          },
          cookie,
        ),
      );
      expect(res.status).toBe(201);
    }

    const listed = await (
      await LIST_SCAN(req("http://localhost/api/scan-histories", "GET", undefined, cookie))
    ).json();
    expect(listed.items).toHaveLength(20);
    // 가장 오래된 재료1 제거, 최신 재료21 존재, 이미지 미저장
    const serialized = JSON.stringify(listed.items);
    expect(serialized).not.toContain("SHOULD_NOT_BE_SAVED");
    expect(listed.items.some((h: { ingredients: { name: string }[] }) => h.ingredients[0].name === "재료1")).toBe(false);
    expect(listed.items[0].ingredients[0].name).toBe("재료21");

    await CLEAR_SCAN(req("http://localhost/api/scan-histories", "DELETE", undefined, cookie));
    const afterClear = await (
      await LIST_SCAN(req("http://localhost/api/scan-histories", "GET", undefined, cookie))
    ).json();
    expect(afterClear.items).toHaveLength(0);
  });
});
