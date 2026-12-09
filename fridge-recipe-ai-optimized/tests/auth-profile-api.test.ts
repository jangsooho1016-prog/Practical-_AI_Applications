import { beforeEach, describe, expect, it } from "vitest";
import { DELETE as DELETE_ACCOUNT } from "@/app/api/account/route";
import { POST as LOGIN } from "@/app/api/auth/login/route";
import { POST as LOGOUT } from "@/app/api/auth/logout/route";
import { GET as ME } from "@/app/api/auth/me/route";
import { POST as RESET } from "@/app/api/auth/reset/route";
import { POST as SIGNUP } from "@/app/api/auth/signup/route";
import { GET as GET_PROFILE, PATCH as PATCH_PROFILE } from "@/app/api/profile/route";
import { POST as SAVE_RECIPE } from "@/app/api/saved-recipes/route";
import { loginThrottle, resetAuthRateLimitsForTests } from "@/lib/auth";
import { getDb, resetDbForTests } from "@/lib/db/sqlite";

function jsonReq(url: string, method: string, body?: unknown, cookie?: string) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  return new Request(url, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function extractCookie(res: Response): string {
  const setCookie = res.headers.get("set-cookie") ?? "";
  return setCookie.split(";")[0];
}

describe("Auth, Profile & Account API (Step 3)", () => {
  beforeEach(() => {
    resetDbForTests(":memory:");
    resetAuthRateLimitsForTests();
    // 개발용 재설정 토큰 노출은 명시 플래그가 있을 때만 허용된다
    process.env.ALLOW_DEV_RESET_TOKEN = "true";
  });

  it("회원가입 시 profiles 자동 생성, 쿠키 발급, 중복 이메일 409, 약한 비밀번호 400", async () => {
    const weak = await SIGNUP(
      jsonReq("http://localhost/api/auth/signup", "POST", {
        email: "a@example.com",
        password: "short",
      }),
    );
    expect(weak.status).toBe(400);

    const res = await SIGNUP(
      jsonReq("http://localhost/api/auth/signup", "POST", {
        email: "minji@example.com",
        password: "Password123",
      }),
    );
    expect(res.status).toBe(201);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    const data = await res.json();
    expect(data.profile.nickname).toBe("minji");
    expect(data.needsOnboarding).toBe(true);

    const dup = await SIGNUP(
      jsonReq("http://localhost/api/auth/signup", "POST", {
        email: "minji@example.com",
        password: "Password123",
      }),
    );
    expect(dup.status).toBe(409);
    expect((await dup.json()).error.code).toBe("EMAIL_ALREADY_EXISTS");
  });

  it("로그인 5회 실패 시 브루트포스 429 차단 및 정상 로그인/로그아웃", async () => {
    await SIGNUP(
      jsonReq("http://localhost/api/auth/signup", "POST", {
        email: "chef@example.com",
        password: "Password123",
      }),
    );

    for (let i = 0; i < 5; i++) {
      const fail = await LOGIN(
        jsonReq("http://localhost/api/auth/login", "POST", {
          email: "chef@example.com",
          password: "WrongPassword1",
        }),
      );
      expect(fail.status).toBe(401);
    }

    const throttled = await LOGIN(
      jsonReq("http://localhost/api/auth/login", "POST", {
        email: "chef@example.com",
        password: "Password123",
      }),
    );
    expect(throttled.status).toBe(429);
    expect(throttled.headers.get("retry-after")).toBeTruthy();

    loginThrottle.reset();
    const ok = await LOGIN(
      jsonReq("http://localhost/api/auth/login", "POST", {
        email: "chef@example.com",
        password: "Password123",
      }),
    );
    expect(ok.status).toBe(200);
    const cookie = extractCookie(ok);

    const meRes = await ME(jsonReq("http://localhost/api/auth/me", "GET", undefined, cookie));
    expect((await meRes.json()).user.email).toBe("chef@example.com");

    await LOGOUT(jsonReq("http://localhost/api/auth/logout", "POST", undefined, cookie));
    const afterLogout = await ME(jsonReq("http://localhost/api/auth/me", "GET", undefined, cookie));
    expect((await afterLogout.json()).user).toBeNull();
  });

  it("비밀번호 재설정 요청·확정 시 비밀번호가 변경되고 기존 세션이 무효화된다", async () => {
    const signup = await SIGNUP(
      jsonReq("http://localhost/api/auth/signup", "POST", {
        email: "reset@example.com",
        password: "OldPassword1",
      }),
    );
    const oldCookie = extractCookie(signup);

    const reqRes = await RESET(
      jsonReq("http://localhost/api/auth/reset", "POST", {
        action: "request",
        email: "reset@example.com",
      }),
    );
    const reqJson = await reqRes.json();
    expect(reqJson.devResetToken).toBeTruthy();

    const confirmRes = await RESET(
      jsonReq("http://localhost/api/auth/reset", "POST", {
        action: "confirm",
        token: reqJson.devResetToken,
        newPassword: "NewPassword9",
      }),
    );
    expect(confirmRes.status).toBe(200);

    // 기존 세션 무효화 확인
    const meOld = await ME(jsonReq("http://localhost/api/auth/me", "GET", undefined, oldCookie));
    expect((await meOld.json()).user).toBeNull();

    const loginNew = await LOGIN(
      jsonReq("http://localhost/api/auth/login", "POST", {
        email: "reset@example.com",
        password: "NewPassword9",
      }),
    );
    expect(loginNew.status).toBe(200);
  });

  it("GET/PATCH /api/profile 은 비인증 시 401, 인증 시 정상 조회·수정된다", async () => {
    const unauth = await GET_PROFILE(jsonReq("http://localhost/api/profile", "GET"));
    expect(unauth.status).toBe(401);

    const signup = await SIGNUP(
      jsonReq("http://localhost/api/auth/signup", "POST", {
        email: "profile@example.com",
        password: "Password123",
      }),
    );
    const cookie = extractCookie(signup);

    const patch = await PATCH_PROFILE(
      jsonReq(
        "http://localhost/api/profile",
        "PATCH",
        {
          nickname: "민지셰프",
          dietType: "pescatarian",
          allergies: ["땅콩", "새우"],
          dislikedIngredients: ["고수"],
          preferredCuisines: ["korean"],
          defaultServings: 3,
          cookingLevel: "intermediate",
          assumePantry: false,
          saveScanHistory: true,
        },
        cookie,
      ),
    );
    expect(patch.status).toBe(200);
    const updated = await patch.json();
    expect(updated).toMatchObject({
      nickname: "민지셰프",
      dietType: "pescatarian",
      allergies: ["땅콩", "새우"],
      dislikedIngredients: ["고수"],
      preferredCuisines: ["korean"],
      defaultServings: 3,
      cookingLevel: "intermediate",
      assumePantry: false,
      saveScanHistory: true,
    });
  });

  it("T3-12: 회원 탈퇴 시 users/profiles/saved_recipes/sessions가 CASCADE로 모두 삭제된다", async () => {
    const signup = await SIGNUP(
      jsonReq("http://localhost/api/auth/signup", "POST", {
        email: "delete@example.com",
        password: "Password123",
      }),
    );
    const cookie = extractCookie(signup);

    // 레시피 1건 저장
    await SAVE_RECIPE(
      jsonReq(
        "http://localhost/api/saved-recipes",
        "POST",
        {
          recipe: {
            schemaVersion: 1,
            title: "김치볶음밥",
            summary: "간단 볶음밥",
            cuisine: "korean",
            difficulty: "easy",
            totalTimeMinutes: 15,
            servings: 2,
            estimatedCaloriesPerServing: 500,
            ingredients: [{ name: "김치", amount: "1컵", type: "owned" }],
            steps: [{ order: 1, instruction: "볶는다", timerMinutes: 3 }],
            substitutions: [],
            tips: [],
          },
        },
        cookie,
      ),
    );

    // 비밀번호 오입력 차단
    const wrongPw = await DELETE_ACCOUNT(
      jsonReq("http://localhost/api/account", "DELETE", { password: "WrongPassword1" }, cookie),
    );
    expect(wrongPw.status).toBe(401);

    const del = await DELETE_ACCOUNT(
      jsonReq("http://localhost/api/account", "DELETE", { password: "Password123" }, cookie),
    );
    expect(del.status).toBe(200);

    const db = getDb();
    expect((db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number }).c).toBe(0);
    expect((db.prepare("SELECT COUNT(*) as c FROM profiles").get() as { c: number }).c).toBe(0);
    expect((db.prepare("SELECT COUNT(*) as c FROM saved_recipes").get() as { c: number }).c).toBe(0);
    expect((db.prepare("SELECT COUNT(*) as c FROM sessions").get() as { c: number }).c).toBe(0);

    // 재로그인 불가
    const relogin = await LOGIN(
      jsonReq("http://localhost/api/auth/login", "POST", {
        email: "delete@example.com",
        password: "Password123",
      }),
    );
    expect(relogin.status).toBe(401);
  });
});
