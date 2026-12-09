"use client";

import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  Flame,
  Heart,
  Lightbulb,
  Loader2,
  Plus,
  RefreshCw,
  Repeat,
  Save,
  Star,
  Timer,
  Trash2,
  Undo2,
  Users,
  Utensils,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useModalA11y } from "@/hooks/useModalA11y";
import { useRecipeChecklist } from "@/hooks/useRecipeChecklist";
import {
  describeHttpError,
  NETWORK_ERROR_MESSAGE,
  readJsonSafe,
  type ApiErrorBody,
} from "@/lib/client-errors";
import { CUISINE_LABELS, DIFFICULTY_LABELS } from "@/lib/recipe-constants";
import type { SavedRecipeDetail } from "@/types/profile";
import type { RecipeIngredientItem } from "@/types/recipes";

const GROUPS: {
  type: RecipeIngredientItem["type"];
  title: string;
  badgeClass: string;
}[] = [
  { type: "owned", title: "보유 재료", badgeClass: "bg-herb-soft text-herb-dark" },
  { type: "pantry", title: "기본 양념", badgeClass: "bg-stone-100 text-stone-700" },
  { type: "missing", title: "추가 필요 재료", badgeClass: "bg-amberwarn-soft text-amberwarn" },
];

export function SavedRecipeDetailView({ id }: { id: string }) {
  const router = useRouter();
  const { user, loading: authLoading, openAuthModal, showToast } = useAuth();
  const { isChecked, toggle } = useRecipeChecklist(`saved-${id}`);

  const [detail, setDetail] = useState<SavedRecipeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  // 404 가 아닌 불러오기 실패(서버 오류·연결 실패) — "찾을 수 없음"과 구분해 다시 시도를 안내한다
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [memo, setMemo] = useState("");
  const [tagDraft, setTagDraft] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletedUndo, setDeletedUndo] = useState(false);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  const deleteCancelRef = useRef<HTMLButtonElement>(null);

  // 삭제 확인 모달: 포커스 트랩·Esc 취소·스크롤 잠금 (실수 방지를 위해 '취소'에 초기 포커스)
  useModalA11y({
    open: confirmDelete,
    containerRef: deleteDialogRef,
    onClose: () => setConfirmDelete(false),
    initialFocusRef: deleteCancelRef,
  });

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setNotFound(false);
    setLoadError(null);
    void fetch(`/api/saved-recipes/${id}`, { cache: "no-store" })
      .then(async (res) => {
        if (!active) return;
        if (res.status === 404) {
          setNotFound(true);
          return;
        }
        if (res.status === 401) {
          setLoadError("로그인이 만료되었어요. 다시 로그인하면 레시피를 볼 수 있어요.");
          openAuthModal({ mode: "login", reason: "세션이 만료되어 다시 로그인해 주세요." });
          return;
        }
        const data = await readJsonSafe<SavedRecipeDetail & ApiErrorBody>(res);
        if (!active) return;
        if (res.ok && data) {
          setDetail(data);
          setMemo(data.memo ?? "");
          return;
        }
        setLoadError(
          describeHttpError(res, data, "레시피를 불러오지 못했어요. 잠시 후 다시 시도해 주세요."),
        );
      })
      .catch(() => {
        if (active) setLoadError(NETWORK_ERROR_MESSAGE);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, user, authLoading, reloadKey, openAuthModal]);

  /**
   * 별점·메모·태그·즐겨찾기·요리 기록 변경 저장.
   * 실패하면 무엇이 저장되지 않았는지와 다음 행동을 알려주고 false 를 돌려준다.
   */
  async function patchRecipe(
    payload: Record<string, unknown>,
    { what, success }: { what: string; success?: string },
  ): Promise<boolean> {
    setSavingMeta(true);
    try {
      const res = await fetch(`/api/saved-recipes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await readJsonSafe<SavedRecipeDetail & ApiErrorBody>(res);
      if (res.ok && data) {
        setDetail(data);
        // 메모를 저장한 경우에만 서버 값으로 맞춘다 (다른 변경 시 작성 중인 메모를 덮어쓰지 않도록)
        if ("memo" in payload) setMemo(data.memo ?? "");
        if (success) showToast({ message: success });
        return true;
      }
      if (res.status === 401) {
        openAuthModal({ mode: "login", reason: "세션이 만료되었어요. 다시 로그인한 뒤 저장해 주세요." });
      }
      showToast({
        message: `${what}을(를) 저장하지 못했어요. ${describeHttpError(
          res,
          data,
          "잠시 후 다시 시도해 주세요.",
        )}`,
      });
      return false;
    } catch {
      showToast({ message: `${what}을(를) 저장하지 못했어요. ${NETWORK_ERROR_MESSAGE}` });
      return false;
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleDelete() {
    setConfirmDelete(false);
    try {
      const res = await fetch(`/api/saved-recipes/${id}`, { method: "DELETE" });
      if (res.ok) {
        setDeletedUndo(true);
      } else {
        const body = await readJsonSafe<ApiErrorBody>(res);
        showToast({
          message: `레시피를 삭제하지 못했어요. ${describeHttpError(res, body, "잠시 후 다시 시도해 주세요.")}`,
        });
      }
    } catch {
      showToast({ message: `레시피를 삭제하지 못했어요. ${NETWORK_ERROR_MESSAGE}` });
    }
  }

  async function handleUndoDelete() {
    try {
      const res = await fetch(`/api/saved-recipes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restore: true }),
      });
      const restored = await readJsonSafe<SavedRecipeDetail & ApiErrorBody>(res);
      if (res.ok && restored) {
        setDetail(restored);
        setDeletedUndo(false);
        showToast({ message: "삭제된 레시피를 복구했어요." });
      } else {
        showToast({
          message: `삭제를 되돌리지 못했어요. ${describeHttpError(
            res,
            restored,
            "보관 기간이 지났을 수 있어요.",
          )}`,
        });
      }
    } catch {
      showToast({ message: `삭제를 되돌리지 못했어요. ${NETWORK_ERROR_MESSAGE}` });
    }
  }

  if (loading || authLoading) {
    return <div className="skeleton h-80 rounded-2xl" aria-label="레시피 불러오는 중" />;
  }

  if (!user) {
    return (
      <div className="card mx-auto max-w-md space-y-4 p-8 text-center">
        <h1 className="text-lg font-bold">로그인이 필요해요</h1>
        <button
          type="button"
          className="btn-primary w-full"
          onClick={() => openAuthModal({ mode: "login" })}
        >
          로그인하기
        </button>
      </div>
    );
  }

  if (deletedUndo) {
    return (
      <div className="card mx-auto max-w-md space-y-4 p-8 text-center">
        <p className="text-base font-bold">레시피가 삭제되었어요</p>
        <div className="flex justify-center gap-2">
          <button type="button" className="btn-primary" onClick={() => void handleUndoDelete()}>
            <Undo2 className="h-4 w-4" aria-hidden />
            실행 취소
          </button>
          <button type="button" className="btn-secondary" onClick={() => router.push("/saved")}>
            목록으로 이동
          </button>
        </div>
      </div>
    );
  }

  if (loadError && !notFound) {
    return (
      <div role="alert" className="card mx-auto max-w-md space-y-4 p-8 text-center">
        <AlertTriangle className="mx-auto h-8 w-8 text-amberwarn" aria-hidden />
        <h1 className="text-lg font-bold">레시피를 불러오지 못했어요</h1>
        <p className="text-sm text-ink-muted">{loadError}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" className="btn-primary" onClick={() => setReloadKey((k) => k + 1)}>
            <RefreshCw className="h-4 w-4" aria-hidden />
            다시 불러오기
          </button>
          <Link href="/saved" className="btn-secondary">
            <ArrowLeft className="h-4 w-4" aria-hidden />내 레시피 북
          </Link>
        </div>
      </div>
    );
  }

  if (notFound || !detail) {
    return (
      <div className="card mx-auto max-w-md space-y-4 p-8 text-center">
        <h1 className="text-lg font-bold">레시피를 찾을 수 없어요</h1>
        <p className="text-sm text-ink-muted">
          이미 삭제되었거나 다른 계정에 저장된 레시피일 수 있어요.
        </p>
        <Link href="/saved" className="btn-secondary inline-flex">
          <ArrowLeft className="h-4 w-4" aria-hidden />내 레시피 북으로 돌아가기
        </Link>
      </div>
    );
  }

  const recipe = detail.recipeData;
  const indexedIngredients = recipe.ingredients.map((item, idx) => ({ item, idx }));

  function addTag() {
    const cleaned = tagDraft.trim();
    if (!cleaned || !detail) return;
    if (detail.tags.includes(cleaned)) {
      showToast({ message: `#${cleaned} 태그는 이미 있어요.` });
      setTagDraft("");
      return;
    }
    if (detail.tags.length >= 10) {
      showToast({ message: "태그는 최대 10개까지 달 수 있어요. 기존 태그를 지운 뒤 추가해 주세요." });
      return;
    }
    setTagDraft("");
    void patchRecipe({ tags: [...detail.tags, cleaned] }, { what: "태그" }).then((ok) => {
      // 실패하면 입력한 태그를 되돌려 다시 시도할 수 있게 한다
      if (!ok) setTagDraft((cur) => cur || cleaned);
    });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-2">
        <Link href="/saved" className="btn-ghost px-2">
          <ArrowLeft className="h-4 w-4" aria-hidden />내 레시피 북
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={savingMeta}
            onClick={() =>
              void patchRecipe({ isFavorite: !detail.isFavorite }, { what: "즐겨찾기 변경" })
            }
            aria-pressed={detail.isFavorite}
            className="btn-secondary"
          >
            <Heart
              className={`h-4 w-4 ${detail.isFavorite ? "fill-rose-500 text-rose-500" : ""}`}
              aria-hidden
            />
            {detail.isFavorite ? "즐겨찾기됨" : "즐겨찾기"}
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="btn-ghost text-red-600 hover:bg-red-50 hover:text-red-700"
          >
            <Trash2 className="h-4 w-4" aria-hidden />
            삭제
          </button>
        </div>
      </div>

      {/* 헤더 */}
      <section className="card space-y-3 p-6">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="rounded-full bg-herb-soft px-2.5 py-0.5 font-semibold text-herb-dark">
            {CUISINE_LABELS[recipe.cuisine]}
          </span>
          <span className="rounded-full bg-cream px-2.5 py-0.5 font-medium text-ink-muted">
            {DIFFICULTY_LABELS[recipe.difficulty]}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2.5 py-0.5 text-ink-muted">
            <Clock className="h-3 w-3 text-herb" aria-hidden />
            {recipe.totalTimeMinutes}분
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2.5 py-0.5 text-ink-muted">
            <Users className="h-3 w-3 text-herb" aria-hidden />
            {recipe.servings}인분
          </span>
          {recipe.estimatedCaloriesPerServing !== null && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amberwarn-soft px-2.5 py-0.5 text-amberwarn">
              <Flame className="h-3 w-3" aria-hidden />약 {recipe.estimatedCaloriesPerServing}kcal
              (AI 추정)
            </span>
          )}
        </div>
        <h1 className="text-2xl font-bold text-ink sm:text-3xl">{recipe.title}</h1>
        <p className="text-sm text-ink-muted">{recipe.summary}</p>

        {/* 요리 완료 & 별점 */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-ink-muted">내 별점</span>
            <div className="flex items-center gap-1" role="group" aria-label="별점 선택">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  disabled={savingMeta}
                  onClick={() =>
                    void patchRecipe(
                      { rating: detail.rating === star ? null : star },
                      { what: "별점" },
                    )
                  }
                  aria-label={`${star}점`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full hover:bg-cream"
                >
                  <Star
                    className={`h-5 w-5 ${
                      detail.rating !== null && star <= detail.rating
                        ? "fill-amberwarn text-amberwarn"
                        : "text-stone-300"
                    }`}
                    aria-hidden
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right text-xs text-ink-muted">
              <p className="font-semibold text-ink">{detail.cookCount}회 요리함</p>
              {detail.lastCookedAt && (
                <p>최근: {new Date(detail.lastCookedAt).toLocaleDateString("ko-KR")}</p>
              )}
            </div>
            <button
              type="button"
              disabled={savingMeta}
              onClick={() =>
                void patchRecipe(
                  { markCooked: true },
                  { what: "요리 기록", success: "요리 완료 기록이 추가되었어요!" },
                )
              }
              className="btn-primary"
            >
              <Utensils className="h-4 w-4" aria-hidden />
              요리했어요
            </button>
          </div>
        </div>
      </section>

      {/* 개인 메모 & 태그 */}
      <section className="card space-y-4 p-6">
        <div className="space-y-2">
          <label htmlFor="recipe-memo" className="block text-sm font-bold">
            개인 메모 (최대 1,000자)
          </label>
          <textarea
            id="recipe-memo"
            rows={3}
            maxLength={1000}
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            placeholder="예: 간장 반 스푼 줄이니 딱 좋았음, 대파 듬뿍 추천!"
            className="w-full rounded-lg border border-line bg-white p-3 text-sm"
          />
          <div className="flex items-center justify-between">
            <span className="text-xs text-ink-muted">{memo.length} / 1,000</span>
            <button
              type="button"
              disabled={savingMeta}
              onClick={() =>
                void patchRecipe({ memo }, { what: "메모", success: "메모가 저장되었어요." })
              }
              className="btn-secondary"
            >
              {savingMeta ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
              메모 저장
            </button>
          </div>
        </div>

        <div className="space-y-2 border-t border-line pt-4">
          <p className="text-sm font-bold">내 태그 ({detail.tags.length}/10)</p>
          <div className="flex flex-wrap gap-1.5">
            {detail.tags.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 rounded-full bg-herb-soft px-3 py-1 text-xs font-semibold text-herb-dark"
              >
                #{t}
                <button
                  type="button"
                  disabled={savingMeta}
                  onClick={() =>
                    void patchRecipe({ tags: detail.tags.filter((x) => x !== t) }, { what: "태그 삭제" })
                  }
                  aria-label={`${t} 태그 제거`}
                >
                  <X className="h-3 w-3" aria-hidden />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addTag();
                }
              }}
              maxLength={20}
              placeholder="태그 추가 (예: 자취, 간단, 술안주)"
              className="min-h-[44px] flex-1 rounded-lg border border-line bg-white px-3 text-sm"
            />
            <button type="button" className="btn-secondary" onClick={addTag}>
              <Plus className="h-4 w-4" aria-hidden />
              추가
            </button>
          </div>
        </div>
      </section>

      {/* 재료 체크리스트 */}
      <section className="card space-y-4 p-6">
        <h2 className="text-base font-bold">재료 체크리스트</h2>
        {GROUPS.map((group) => {
          const groupItems = indexedIngredients.filter((x) => x.item.type === group.type);
          if (groupItems.length === 0) return null;
          return (
            <div key={group.type} className="rounded-xl border border-line bg-cream/40 p-4">
              <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${group.badgeClass}`}>
                {group.title} ({groupItems.length})
              </span>
              <ul className="mt-2.5 space-y-1.5">
                {groupItems.map(({ item, idx }) => {
                  const checked = isChecked(idx, item);
                  return (
                    <li key={`${idx}-${item.name}`}>
                      <label className="flex min-h-[38px] cursor-pointer items-center justify-between gap-2 rounded-lg px-2 hover:bg-white">
                        <span className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggle(idx, item)}
                            className="h-4 w-4 accent-herb"
                          />
                          <span className={`text-sm ${checked ? "text-ink-muted line-through" : "font-medium"}`}>
                            {item.name}
                          </span>
                        </span>
                        <span className="text-sm text-ink-muted">{item.amount}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </section>

      {/* 조리 순서 */}
      <section className="card space-y-3 p-6">
        <h2 className="text-base font-bold">조리 순서</h2>
        <ol className="space-y-3">
          {recipe.steps.map((step) => (
            <li key={step.order} className="flex items-start gap-3 rounded-xl border border-line p-3.5">
              <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-herb text-xs font-bold text-white">
                {step.order}
              </span>
              <div className="space-y-1">
                <p className="text-sm leading-relaxed">{step.instruction}</p>
                {step.timerMinutes !== null && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-herb-soft px-2.5 py-0.5 text-xs font-semibold text-herb-dark">
                    <Timer className="h-3.5 w-3.5" aria-hidden />약 {step.timerMinutes}분
                  </span>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* 대체재료 & 팁 */}
      {(recipe.substitutions.length > 0 || recipe.tips.length > 0) && (
        <section className="card space-y-4 p-6">
          {recipe.substitutions.length > 0 && (
            <div className="space-y-2">
              <h2 className="flex items-center gap-1.5 text-base font-bold">
                <Repeat className="h-4 w-4 text-herb" aria-hidden />
                대체 재료 제안
              </h2>
              <ul className="space-y-1.5 text-sm">
                {recipe.substitutions.map((s, i) => (
                  <li key={i} className="rounded-lg bg-cream px-3 py-2">
                    <strong>{s.ingredient}</strong> → {s.alternative}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {recipe.tips.length > 0 && (
            <div className="space-y-2">
              <h2 className="flex items-center gap-1.5 text-base font-bold">
                <Lightbulb className="h-4 w-4 text-amberwarn" aria-hidden />
                셰프 팁
              </h2>
              <ul className="space-y-1.5 text-sm">
                {recipe.tips.map((tip, i) => (
                  <li key={i} className="flex items-start gap-2 rounded-lg bg-cream px-3 py-2">
                    <Check className="mt-0.5 h-4 w-4 flex-none text-herb" aria-hidden />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* 생성 당시 재료·조건 요약 접이식 */}
      {(detail.sourceIngredients || detail.aiModel) && (
        <details className="card p-5 text-sm">
          <summary className="cursor-pointer font-semibold text-ink">
            생성 당시 재료 및 모델 정보 보기
          </summary>
          <div className="mt-3 space-y-2 text-xs text-ink-muted">
            {detail.aiModel && <p>사용 모델: {detail.aiModel}</p>}
            {detail.sourceIngredients && detail.sourceIngredients.length > 0 && (
              <p>
                당시 보유 재료: {detail.sourceIngredients.map((i) => i.name).join(", ")}
              </p>
            )}
          </div>
        </details>
      )}

      {/* AI 면책 고지 */}
      <div className="flex items-start gap-2 rounded-xl border border-line bg-white p-4 text-xs text-ink-muted">
        <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-amberwarn" aria-hidden />
        <p>
          칼로리와 영양 정보는 AI 추정치이며 정확하지 않을 수 있습니다. 알레르기가 있는 경우 재료
          성분을 반드시 직접 확인하세요.
        </p>
      </div>

      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-recipe-title"
          aria-describedby="delete-recipe-desc"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmDelete(false);
          }}
        >
          <div ref={deleteDialogRef} className="card w-full max-w-sm space-y-4 bg-white p-5 outline-none">
            <h2 id="delete-recipe-title" className="text-base font-bold">
              레시피를 삭제할까요?
            </h2>
            <p id="delete-recipe-desc" className="text-sm text-ink-muted">
              삭제 직후 실행 취소로 복구할 수 있어요.
            </p>
            <div className="flex justify-end gap-2">
              <button
                ref={deleteCancelRef}
                type="button"
                className="btn-secondary"
                onClick={() => setConfirmDelete(false)}
              >
                취소
              </button>
              <button
                type="button"
                className="btn bg-red-600 text-white hover:bg-red-700"
                onClick={() => void handleDelete()}
              >
                삭제
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
