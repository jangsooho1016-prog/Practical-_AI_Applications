"use client";

import { ArrowLeft, ArrowRight, Check, Loader2, Sparkles, X } from "lucide-react";
import { useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useModalA11y } from "@/hooks/useModalA11y";
import {
  PREFERRED_CUISINE_OPTIONS,
  PROFILE_MAX_TAG_ITEMS,
  PROFILE_MAX_TAG_LENGTH,
} from "@/lib/profile-constants";
import { COMMON_ALLERGENS } from "@/lib/recipe-constants";
import type { PreferredCuisine, UserProfile } from "@/types/profile";

export function OnboardingModal() {
  const { onboardingOpen, profile, finishOnboarding, showToast } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [allergies, setAllergies] = useState<string[]>([]);
  const [allergyDraft, setAllergyDraft] = useState("");
  const [disliked, setDisliked] = useState<string[]>([]);
  const [dislikedDraft, setDislikedDraft] = useState("");
  const [servings, setServings] = useState<1 | 2 | 3 | 4>(2);
  const [cuisines, setCuisines] = useState<PreferredCuisine[]>([]);
  const [saving, setSaving] = useState(false);
  const [tagFeedback, setTagFeedback] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  // Esc = "건너뛰기"와 동일 (저장 중에는 무시)
  useModalA11y({
    open: onboardingOpen,
    containerRef: dialogRef,
    onClose: () => {
      if (!saving) void saveAndFinish(true);
    },
  });

  if (!onboardingOpen) return null;

  function toggleItem<T>(list: T[], value: T, setter: (next: T[]) => void) {
    if (list.includes(value)) setter(list.filter((x) => x !== value));
    else setter([...list, value]);
  }

  function addTag(raw: string, list: string[], setter: (next: string[]) => void, clear: () => void) {
    const v = raw.trim();
    if (!v) return;
    if (!list.includes(v)) {
      if (list.length >= PROFILE_MAX_TAG_ITEMS) {
        setTagFeedback(`최대 ${PROFILE_MAX_TAG_ITEMS}개까지 등록할 수 있어요.`);
        return;
      }
      setter([...list, v]);
    }
    setTagFeedback(null);
    clear();
  }

  function notifySaveFailed() {
    showToast({
      message: "입력한 맞춤 설정을 저장하지 못했어요. 프로필 설정에서 다시 저장해 주세요.",
      href: "/profile",
      linkLabel: "프로필 설정 열기",
    });
  }

  async function saveAndFinish(skip: boolean) {
    setSaving(true);
    try {
      const payload = skip
        ? { onboardingCompleted: true }
        : {
            allergies,
            dislikedIngredients: disliked,
            defaultServings: servings,
            preferredCuisines: cuisines,
            onboardingCompleted: true,
          };
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const updated = (await res.json()) as UserProfile;
        await finishOnboarding(updated);
      } else {
        await finishOnboarding(profile);
        if (!skip) notifySaveFailed();
      }
    } catch {
      await finishOnboarding(profile);
      if (!skip) notifySaveFailed();
    } finally {
      setSaving(false);
      setStep(1);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div
        ref={dialogRef}
        className="card w-full max-w-lg overflow-hidden bg-white shadow-2xl outline-none"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-herb" aria-hidden />
            <h2 id="onboarding-title" className="text-base font-bold text-ink">
              맞춤 추천 프로필 설정 ({step}/3)
            </h2>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveAndFinish(true)}
            className="text-xs font-semibold text-ink-muted hover:text-ink"
          >
            건너뛰기
          </button>
        </div>

        <div className="space-y-4 p-5">
          {tagFeedback && step < 3 && (
            <p role="status" className="rounded-lg bg-amberwarn-soft p-2.5 text-xs font-medium text-amberwarn">
              {tagFeedback}
            </p>
          )}
          {step === 1 && (
            <div className="space-y-3">
              <div>
                <p className="font-semibold text-ink">알레르기가 있는 식재료가 있나요?</p>
                <p className="text-xs text-ink-muted">
                  등록한 알레르기는 레시피 추천 시 자동으로 제외되며 안전을 위해 잠금 적용돼요.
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
                      onClick={() => toggleItem(allergies, item, setAllergies)}
                      className={`min-h-[36px] rounded-full border px-3 text-xs font-medium ${
                        active
                          ? "border-amberwarn bg-amberwarn text-white"
                          : "border-line bg-cream text-ink"
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <input
                  value={allergyDraft}
                  onChange={(e) => setAllergyDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      addTag(allergyDraft, allergies, setAllergies, () => setAllergyDraft(""));
                    }
                  }}
                  maxLength={PROFILE_MAX_TAG_LENGTH}
                  aria-label="알레르기 직접 입력"
                  placeholder="직접 입력 후 Enter"
                  className="min-h-[44px] flex-1 rounded-lg border border-line px-3 text-sm"
                />
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() =>
                    addTag(allergyDraft, allergies, setAllergies, () => setAllergyDraft(""))
                  }
                >
                  추가
                </button>
              </div>
              {allergies.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {allergies.map((a) => (
                    <li
                      key={a}
                      className="inline-flex items-center gap-1 rounded-full bg-amberwarn-soft px-3 py-1 text-xs font-semibold text-amberwarn"
                    >
                      {a}
                      <button
                        type="button"
                        onClick={() => setAllergies(allergies.filter((x) => x !== a))}
                        aria-label={`${a} 제거`}
                      >
                        <X className="h-3 w-3" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div>
                <p className="font-semibold text-ink">먹지 않는 비선호 재료가 있나요?</p>
                <p className="text-xs text-ink-muted">
                  기본 제외 재료로 자동 반영되지만, 원할 때 한 번씩 해제할 수 있어요.
                </p>
              </div>
              <div className="flex gap-2">
                <input
                  value={dislikedDraft}
                  onChange={(e) => setDislikedDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      addTag(dislikedDraft, disliked, setDisliked, () => setDislikedDraft(""));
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
                  onClick={() =>
                    addTag(dislikedDraft, disliked, setDisliked, () => setDislikedDraft(""))
                  }
                >
                  추가
                </button>
              </div>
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
                        onClick={() => setDisliked(disliked.filter((x) => x !== item))}
                        aria-label={`${item} 제거`}
                      >
                        <X className="h-3 w-3" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="font-semibold text-ink">평소 몇 인분으로 요리하시나요?</p>
                <div className="grid grid-cols-4 gap-2">
                  {([1, 2, 3, 4] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={servings === n}
                      onClick={() => setServings(n)}
                      className={`min-h-[44px] rounded-lg border text-sm font-semibold ${
                        servings === n
                          ? "border-herb bg-herb text-white"
                          : "border-line bg-cream text-ink"
                      }`}
                    >
                      {n}인분
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-ink">선호하는 요리 종류 (복수 선택 가능)</p>
                <div className="flex flex-wrap gap-2">
                  {PREFERRED_CUISINE_OPTIONS.map((opt) => {
                    const active = cuisines.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleItem(cuisines, opt.value, setCuisines)}
                        className={`min-h-[40px] rounded-full border px-4 text-sm font-medium ${
                          active
                            ? "border-herb bg-herb text-white"
                            : "border-line bg-cream text-ink"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line bg-cream/60 px-5 py-3">
          {step > 1 ? (
            <button
              type="button"
              className="btn-secondary"
              disabled={saving}
              onClick={() => {
                setTagFeedback(null);
                setStep((s) => (s === 3 ? 2 : 1));
              }}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
              이전
            </button>
          ) : (
            <button
              type="button"
              className="btn-ghost"
              disabled={saving}
              onClick={() => void saveAndFinish(true)}
            >
              나중에 설정하기
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setTagFeedback(null);
                setStep((s) => (s === 1 ? 2 : 3));
              }}
            >
              다음
              <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary"
              disabled={saving}
              onClick={() => void saveAndFinish(false)}
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Check className="h-4 w-4" aria-hidden />
              )}
              설정 완료
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
