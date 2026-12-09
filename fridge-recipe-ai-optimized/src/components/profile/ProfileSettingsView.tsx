"use client";

import {
  AlertTriangle,
  Check,
  History,
  Loader2,
  LogIn,
  Minus,
  Plus,
  Save,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  describeHttpError,
  NETWORK_ERROR_MESSAGE,
  readJsonSafe,
  type ApiErrorBody,
} from "@/lib/client-errors";
import {
  COOKING_LEVEL_OPTIONS,
  DIET_TYPE_OPTIONS,
  PREFERRED_CUISINE_OPTIONS,
  PROFILE_MAX_TAG_ITEMS,
  PROFILE_MAX_TAG_LENGTH,
} from "@/lib/profile-constants";
import { COMMON_ALLERGENS } from "@/lib/recipe-constants";
import type {
  CookingLevel,
  DietType,
  PreferredCuisine,
  ScanHistoryItem,
  UserProfile,
} from "@/types/profile";

export function ProfileSettingsView() {
  const router = useRouter();
  const { user, profile, loading, openAuthModal, updateLocalProfile, clearLocalSession, showToast } =
    useAuth();

  const [nickname, setNickname] = useState("");
  const [dietType, setDietType] = useState<DietType>("general");
  const [allergies, setAllergies] = useState<string[]>([]);
  const [allergyInput, setAllergyInput] = useState("");
  const [disliked, setDisliked] = useState<string[]>([]);
  const [dislikedInput, setDislikedInput] = useState("");
  // 알레르기·비선호 입력 상한 안내 (서버 상한: 최대 30개, 각 30자)
  const [allergyFeedback, setAllergyFeedback] = useState<string | null>(null);
  const [dislikedFeedback, setDislikedFeedback] = useState<string | null>(null);
  const [preferredCuisines, setPreferredCuisines] = useState<PreferredCuisine[]>([]);
  const [defaultServings, setDefaultServings] = useState<1 | 2 | 3 | 4>(2);
  const [cookingLevel, setCookingLevel] = useState<CookingLevel>("beginner");
  const [assumePantry, setAssumePantry] = useState(true);
  const [saveScanHistory, setSaveScanHistory] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [histories, setHistories] = useState<ScanHistoryItem[]>([]);

  // 위험 영역: 계정 삭제
  const [deletePassword, setDeletePassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setNickname(profile.nickname);
    setDietType(profile.dietType);
    setAllergies(profile.allergies);
    setDisliked(profile.dislikedIngredients);
    setPreferredCuisines(profile.preferredCuisines);
    setDefaultServings(profile.defaultServings);
    setCookingLevel(profile.cookingLevel);
    setAssumePantry(profile.assumePantry);
    setSaveScanHistory(profile.saveScanHistory);
  }, [profile]);

  useEffect(() => {
    if (!user) return;
    void fetch("/api/scan-histories")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { items?: ScanHistoryItem[] } | null) => {
        if (data?.items) setHistories(data.items);
      })
      .catch(() => undefined);
  }, [user]);

  if (loading) {
    return <div className="skeleton h-64 rounded-2xl" aria-label="프로필 불러오는 중" />;
  }

  if (!user) {
    return (
      <div className="card mx-auto max-w-md space-y-4 p-8 text-center">
        <User className="mx-auto h-10 w-10 text-herb" aria-hidden />
        <h1 className="text-xl font-bold">로그인이 필요해요</h1>
        <p className="text-sm text-ink-muted">
          프로필에 알레르기와 선호 요리를 등록해 두면 레시피 추천에 자동으로 적용됩니다.
        </p>
        <button
          type="button"
          className="btn-primary w-full"
          onClick={() => openAuthModal({ mode: "login", reason: "프로필을 설정하려면 로그인해 주세요." })}
        >
          <LogIn className="h-4 w-4" aria-hidden />
          로그인 / 회원가입
        </button>
      </div>
    );
  }

  function addTag(
    raw: string,
    list: string[],
    setter: (v: string[]) => void,
    clear: () => void,
    setFeedback: (msg: string | null) => void,
  ) {
    const cleaned = raw.trim();
    if (!cleaned) return;
    if (cleaned.length > PROFILE_MAX_TAG_LENGTH) {
      setFeedback(`한 항목은 ${PROFILE_MAX_TAG_LENGTH}자까지 입력할 수 있어요.`);
      return;
    }
    if (list.includes(cleaned)) {
      setFeedback(`"${cleaned}"은(는) 이미 목록에 있어요.`);
      clear();
      return;
    }
    if (list.length >= PROFILE_MAX_TAG_ITEMS) {
      setFeedback(
        `최대 ${PROFILE_MAX_TAG_ITEMS}개까지 등록할 수 있어요. 필요 없는 항목을 지운 뒤 추가해 주세요.`,
      );
      return;
    }
    setter([...list, cleaned]);
    setFeedback(null);
    clear();
  }

  function toggleAllergy(item: string) {
    if (allergies.includes(item)) {
      setAllergies(allergies.filter((x) => x !== item));
      setAllergyFeedback(null);
    } else if (allergies.length >= PROFILE_MAX_TAG_ITEMS) {
      setAllergyFeedback(
        `최대 ${PROFILE_MAX_TAG_ITEMS}개까지 등록할 수 있어요. 필요 없는 항목을 지운 뒤 추가해 주세요.`,
      );
    } else {
      setAllergies([...allergies, item]);
    }
  }

  function toggleCuisine(c: PreferredCuisine) {
    if (preferredCuisines.includes(c)) setPreferredCuisines(preferredCuisines.filter((x) => x !== c));
    else setPreferredCuisines([...preferredCuisines, c]);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname,
          dietType,
          allergies,
          dislikedIngredients: disliked,
          preferredCuisines,
          defaultServings,
          cookingLevel,
          assumePantry,
          saveScanHistory,
          onboardingCompleted: true,
        }),
      });
      const data = await readJsonSafe<UserProfile & ApiErrorBody>(res);
      if (!res.ok || !data) {
        if (res.status === 401) {
          openAuthModal({ mode: "login", reason: "세션이 만료되었어요. 다시 로그인한 뒤 저장해 주세요." });
        }
        setError(
          `프로필을 저장하지 못했어요. ${describeHttpError(
            res,
            data,
            "입력한 내용을 확인한 뒤 다시 저장해 주세요.",
          )}`,
        );
        return;
      }
      updateLocalProfile(data);
      showToast({ message: "프로필 설정이 저장되었어요." });
    } catch {
      setError(`프로필을 저장하지 못했어요. ${NETWORK_ERROR_MESSAGE}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleClearHistory() {
    try {
      const res = await fetch("/api/scan-histories", { method: "DELETE" });
      if (res.ok) {
        setHistories([]);
        showToast({ message: "스캔 히스토리를 모두 삭제했어요." });
      } else {
        const body = await readJsonSafe<ApiErrorBody>(res);
        showToast({
          message: `스캔 히스토리를 삭제하지 못했어요. ${describeHttpError(
            res,
            body,
            "잠시 후 다시 시도해 주세요.",
          )}`,
        });
      }
    } catch {
      showToast({ message: `스캔 히스토리를 삭제하지 못했어요. ${NETWORK_ERROR_MESSAGE}` });
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setDeleteError(null);
    setDeleting(true);
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: deletePassword }),
      });
      const data = await readJsonSafe<ApiErrorBody>(res);
      if (!res.ok) {
        setDeleteError(
          describeHttpError(res, data, "계정을 삭제하지 못했어요. 비밀번호를 확인해 주세요."),
        );
        return;
      }
      // 서버 세션은 이미 삭제됨 → 로컬 상태(재료·저장 대기 등)까지 로그아웃과 동일하게 정리
      clearLocalSession();
      showToast({ message: "계정과 모든 데이터가 완전히 삭제되었어요." });
      router.push("/");
    } catch {
      setDeleteError(`계정을 삭제하지 못했어요. ${NETWORK_ERROR_MESSAGE}`);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">프로필 설정</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {user.email} · 여기에서 설정한 알레르기와 선호 조건은 2단계 레시피 추천에 자동으로 반영돼요.
        </p>
      </section>

      <form onSubmit={handleSave} className="card space-y-6 p-6">
        {/* 닉네임 */}
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">닉네임 (2~20자)</span>
          <input
            required
            minLength={2}
            maxLength={20}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            className="min-h-[44px] w-full max-w-sm rounded-lg border border-line bg-white px-3 text-sm"
          />
        </label>

        {/* 식단 유형 */}
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">식단 유형</legend>
          <div className="flex flex-wrap gap-2">
            {DIET_TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={dietType === opt.value}
                onClick={() => setDietType(opt.value)}
                className={`min-h-[40px] rounded-full border px-4 text-sm font-medium ${
                  dietType === opt.value
                    ? "border-herb bg-herb text-white"
                    : "border-line bg-cream text-ink hover:border-herb"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </fieldset>

        {/* 알레르기 */}
        <div className="space-y-2.5">
          <div>
            <p className="flex flex-wrap items-baseline justify-between gap-2 text-sm font-semibold">
              <span>알레르기 목록 (2단계 필수 제외 · 잠금 적용)</span>
              <span
                className={`text-xs font-medium ${
                  allergies.length >= PROFILE_MAX_TAG_ITEMS ? "text-amberwarn" : "text-ink-muted"
                }`}
                data-testid="allergy-count"
              >
                {allergies.length}/{PROFILE_MAX_TAG_ITEMS}개
              </span>
            </p>
            <p className="text-xs text-ink-muted">
              안전을 위해 등록된 알레르기는 레시피 생성 화면에서 임의로 해제할 수 없어요. 항목당 최대{" "}
              {PROFILE_MAX_TAG_LENGTH}자까지 입력할 수 있어요.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {COMMON_ALLERGENS.map((item) => {
              const active = allergies.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleAllergy(item)}
                  className={`min-h-[36px] rounded-full border px-3 text-xs font-medium ${
                    active
                      ? "border-amberwarn bg-amberwarn text-white"
                      : "border-line bg-white text-ink-muted hover:border-amberwarn"
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
          <div className="flex gap-2">
            <input
              value={allergyInput}
              onChange={(e) => setAllergyInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  addTag(allergyInput, allergies, setAllergies, () => setAllergyInput(""), setAllergyFeedback);
                }
              }}
              maxLength={PROFILE_MAX_TAG_LENGTH}
              aria-label="알레르기 직접 입력"
              placeholder="직접 알레르기 입력 후 Enter"
              className="min-h-[44px] flex-1 rounded-lg border border-line px-3 text-sm"
            />
            <button
              type="button"
              className="btn-secondary"
              disabled={allergies.length >= PROFILE_MAX_TAG_ITEMS}
              onClick={() =>
                addTag(allergyInput, allergies, setAllergies, () => setAllergyInput(""), setAllergyFeedback)
              }
            >
              추가
            </button>
          </div>
          {allergyFeedback && (
            <p role="status" className="text-xs font-medium text-amberwarn" data-testid="allergy-feedback">
              {allergyFeedback}
            </p>
          )}
          {allergies.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" data-testid="profile-allergies">
              {allergies.map((a) => (
                <li
                  key={a}
                  className="inline-flex items-center gap-1 rounded-full bg-amberwarn-soft px-3 py-1 text-xs font-semibold text-amberwarn"
                >
                  {a}
                  <button
                    type="button"
                    onClick={() => {
                      setAllergies(allergies.filter((x) => x !== a));
                      setAllergyFeedback(null);
                    }}
                    aria-label={`${a} 알레르기 삭제`}
                  >
                    <X className="h-3 w-3" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* 비선호 재료 */}
        <div className="space-y-2.5">
          <div>
            <p className="flex flex-wrap items-baseline justify-between gap-2 text-sm font-semibold">
              <span>비선호 재료</span>
              <span
                className={`text-xs font-medium ${
                  disliked.length >= PROFILE_MAX_TAG_ITEMS ? "text-amberwarn" : "text-ink-muted"
                }`}
                data-testid="disliked-count"
              >
                {disliked.length}/{PROFILE_MAX_TAG_ITEMS}개
              </span>
            </p>
            <p className="text-xs text-ink-muted">
              기본 제외 재료로 적용되며, 레시피 생성 시 1회성으로 해제할 수 있어요. 항목당 최대{" "}
              {PROFILE_MAX_TAG_LENGTH}자까지 입력할 수 있어요.
            </p>
          </div>
          <div className="flex gap-2">
            <input
              value={dislikedInput}
              onChange={(e) => setDislikedInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  addTag(dislikedInput, disliked, setDisliked, () => setDislikedInput(""), setDislikedFeedback);
                }
              }}
              maxLength={PROFILE_MAX_TAG_LENGTH}
              aria-label="비선호 재료 입력"
              placeholder="예: 고수, 오이, 가지"
              className="min-h-[44px] flex-1 rounded-lg border border-line px-3 text-sm"
            />
            <button
              type="button"
              className="btn-secondary"
              disabled={disliked.length >= PROFILE_MAX_TAG_ITEMS}
              onClick={() =>
                addTag(dislikedInput, disliked, setDisliked, () => setDislikedInput(""), setDislikedFeedback)
              }
            >
              추가
            </button>
          </div>
          {dislikedFeedback && (
            <p role="status" className="text-xs font-medium text-amberwarn" data-testid="disliked-feedback">
              {dislikedFeedback}
            </p>
          )}
          {disliked.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {disliked.map((item) => (
                <li
                  key={item}
                  className="inline-flex items-center gap-1 rounded-full bg-cream px-3 py-1 text-xs font-medium text-ink"
                >
                  {item}
                  <button
                    type="button"
                    onClick={() => {
                      setDisliked(disliked.filter((x) => x !== item));
                      setDislikedFeedback(null);
                    }}
                    aria-label={`${item} 비선호 삭제`}
                  >
                    <X className="h-3 w-3" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* 선호 요리 */}
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">선호 요리 종류</legend>
          <div className="flex flex-wrap gap-2">
            {PREFERRED_CUISINE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={preferredCuisines.includes(opt.value)}
                onClick={() => toggleCuisine(opt.value)}
                className={`min-h-[40px] rounded-full border px-4 text-sm font-medium ${
                  preferredCuisines.includes(opt.value)
                    ? "border-herb bg-herb text-white"
                    : "border-line bg-cream text-ink"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </fieldset>

        {/* 기본 인분 & 요리 숙련도 */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-xl border border-line bg-cream/60 p-4">
            <div>
              <p className="text-sm font-semibold">기본 인분</p>
              <p className="text-xs text-ink-muted">1~4인분</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={defaultServings <= 1}
                onClick={() => setDefaultServings(Math.max(1, defaultServings - 1) as 1 | 2 | 3 | 4)}
                aria-label="기본 인분 줄이기"
                className="btn-secondary h-10 w-10 min-h-0 px-0"
              >
                <Minus className="h-4 w-4" aria-hidden />
              </button>
              <span className="min-w-[3rem] text-center text-sm font-bold">{defaultServings}인분</span>
              <button
                type="button"
                disabled={defaultServings >= 4}
                onClick={() => setDefaultServings(Math.min(4, defaultServings + 1) as 1 | 2 | 3 | 4)}
                aria-label="기본 인분 늘리기"
                className="btn-secondary h-10 w-10 min-h-0 px-0"
              >
                <Plus className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>

          <fieldset className="space-y-1.5">
            <legend className="text-sm font-semibold">요리 숙련도</legend>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-line bg-cream p-1">
              {COOKING_LEVEL_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={cookingLevel === opt.value}
                  onClick={() => setCookingLevel(opt.value)}
                  className={`min-h-[40px] rounded-md text-xs font-semibold ${
                    cookingLevel === opt.value ? "bg-herb text-white" : "text-ink-muted hover:bg-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        {/* 토글 2종 */}
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl border border-line bg-cream/60 p-4">
            <div className="pr-4">
              <p className="text-sm font-semibold">기본 양념 보유 가정</p>
              <p className="text-xs text-ink-muted">소금, 설탕, 간장, 식용유, 후추, 마늘 등</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={assumePantry}
              onClick={() => setAssumePantry((v) => !v)}
              className={`relative inline-flex h-7 w-12 flex-none items-center rounded-full ${
                assumePantry ? "bg-herb" : "bg-stone-300"
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                  assumePantry ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-line bg-cream/60 p-4">
            <div className="pr-4">
              <p className="text-sm font-semibold">최근 재료 스캔 히스토리 저장 (옵트인)</p>
              <p className="text-xs text-ink-muted">
                원본 사진은 저장하지 않고, 확정된 재료 텍스트만 최근 20건까지 보관해요.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={saveScanHistory}
              onClick={() => setSaveScanHistory((v) => !v)}
              className={`relative inline-flex h-7 w-12 flex-none items-center rounded-full ${
                saveScanHistory ? "bg-herb" : "bg-stone-300"
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                  saveScanHistory ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <button type="submit" disabled={saving} className="btn-primary w-full sm:w-auto sm:min-w-[200px]">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
          {saving ? "저장 중…" : "프로필 저장"}
        </button>
      </form>

      {/* 스캔 히스토리 관리 */}
      {histories.length > 0 && (
        <section className="card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold">
              <History className="h-4 w-4 text-herb" aria-hidden />
              저장된 재료 스캔 히스토리 ({histories.length}건)
            </h2>
            <button type="button" onClick={handleClearHistory} className="btn-ghost text-xs">
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
              전체 삭제
            </button>
          </div>
          <ul className="space-y-2 text-xs text-ink-muted">
            {histories.map((h) => (
              <li key={h.id} className="flex items-center justify-between rounded-lg bg-cream p-2.5">
                <span className="truncate font-medium text-ink">
                  {h.ingredients.map((i) => i.name).join(", ")}
                </span>
                <span className="ml-3 flex-none">
                  {new Date(h.createdAt).toLocaleDateString("ko-KR")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 위험 영역: 회원 탈퇴 */}
      <section className="card space-y-4 border-red-200 bg-red-50/40 p-6">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-5 w-5 flex-none text-red-600" aria-hidden />
          <div>
            <h2 className="text-base font-bold text-red-900">계정 삭제 (위험 영역)</h2>
            <p className="mt-0.5 text-xs text-red-800/80">
              탈퇴하면 계정, 프로필, 저장된 레시피, 스캔 히스토리가 모두 영구 삭제되며 복구할 수
              없어요.
            </p>
          </div>
        </div>
        <form onSubmit={handleDeleteAccount} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="password"
            required
            value={deletePassword}
            onChange={(e) => setDeletePassword(e.target.value)}
            placeholder="현재 비밀번호를 입력해 확인하세요"
            aria-label="계정 삭제 확인용 비밀번호"
            className="min-h-[44px] flex-1 rounded-lg border border-red-200 bg-white px-3 text-sm"
          />
          <button
            type="submit"
            disabled={deleting}
            className="btn bg-red-600 text-white hover:bg-red-700"
          >
            {deleting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
            계정 영구 삭제
          </button>
        </form>
        {deleteError && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {deleteError}
          </p>
        )}
      </section>
    </div>
  );
}
