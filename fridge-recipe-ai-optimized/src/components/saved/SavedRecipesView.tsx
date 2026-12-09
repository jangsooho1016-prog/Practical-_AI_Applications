"use client";

import {
  Bookmark,
  ChefHat,
  Clock,
  Heart,
  Loader2,
  LogIn,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Undo2,
  Utensils,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { describeHttpError, NETWORK_ERROR_MESSAGE, readJsonSafe, type ApiErrorBody } from "@/lib/client-errors";
import { UNDO_TIMEOUT_MS } from "@/lib/constants";
import { SAVED_SORT_OPTIONS } from "@/lib/profile-constants";
import { CUISINE_LABELS, CUISINE_OPTIONS, DIFFICULTY_LABELS } from "@/lib/recipe-constants";
import type {
  SavedRecipeSort,
  SavedRecipesListResponse,
  SavedRecipeSummary,
} from "@/types/profile";

export function SavedRecipesView() {
  const { user, loading: authLoading, openAuthModal, showToast } = useAuth();

  const [items, setItems] = useState<SavedRecipeSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 삭제 요청 중인 카드 (중복 클릭 방지·진행 표시)
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // 검색/필터/정렬
  const [q, setQ] = useState("");
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [cuisine, setCuisine] = useState("all");
  const [difficulty, setDifficulty] = useState("all");
  const [maxTime, setMaxTime] = useState<string>("");
  const [tag, setTag] = useState("");
  const [minRating, setMinRating] = useState<string>("");
  const [sort, setSort] = useState<SavedRecipeSort>("recent");

  // 5초 Undo 토스트
  const [deletedItem, setDeletedItem] = useState<SavedRecipeSummary | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 검색 요청 경쟁 상태 방지: 최신 요청만 반영하고 이전 요청은 취소
  const listAbortRef = useRef<AbortController | null>(null);
  const listRequestIdRef = useRef(0);

  useEffect(
    () => () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      listAbortRef.current?.abort();
    },
    [],
  );

  const buildParams = useCallback(
    (cursor?: string | null) => {
      const sp = new URLSearchParams();
      if (q.trim()) sp.set("q", q.trim());
      if (favoriteOnly) sp.set("favorite", "true");
      if (cuisine !== "all") sp.set("cuisine", cuisine);
      if (difficulty !== "all") sp.set("difficulty", difficulty);
      if (maxTime) sp.set("maxTime", maxTime);
      if (tag.trim()) sp.set("tag", tag.trim());
      if (minRating) sp.set("minRating", minRating);
      sp.set("sort", sort);
      if (cursor) sp.set("cursor", cursor);
      return sp.toString();
    },
    [q, favoriteOnly, cuisine, difficulty, maxTime, tag, minRating, sort],
  );

  const fetchList = useCallback(
    async (cursor?: string | null) => {
      if (!user) return;
      const append = Boolean(cursor);
      // 새 목록 조회(검색/필터 변경)는 진행 중인 모든 조회를 취소하고 세대를 올린다.
      if (!append) {
        listAbortRef.current?.abort();
        listRequestIdRef.current += 1;
      }
      const requestId = listRequestIdRef.current;
      const controller = new AbortController();
      if (!append) listAbortRef.current = controller;
      const isStale = () => requestId !== listRequestIdRef.current;

      if (append) setLoadingMore(true);
      else setFetching(true);
      setError(null);

      try {
        const res = await fetch(`/api/saved-recipes?${buildParams(cursor)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (isStale()) return;
        if (res.status === 401) {
          openAuthModal({ mode: "login", reason: "세션이 만료되어 다시 로그인해 주세요." });
          return;
        }
        if (!res.ok) {
          const body = await readJsonSafe<ApiErrorBody>(res);
          setError(
            describeHttpError(res, body, "저장된 레시피를 불러오지 못했어요. 잠시 후 다시 시도해 주세요."),
          );
          return;
        }
        const data = (await res.json()) as SavedRecipesListResponse;
        if (isStale()) return;
        setItems((prev) => (append ? [...prev, ...data.items] : data.items));
        setNextCursor(data.nextCursor);
        setTotal(data.total);
      } catch (e) {
        if ((e as Error).name === "AbortError" || isStale()) return;
        setError(NETWORK_ERROR_MESSAGE);
      } finally {
        // 최신 세대 요청만 로딩 상태를 해제 (오래된 요청이 새 요청의 스피너를 끄지 않도록)
        if (append) setLoadingMore(false);
        else if (!isStale()) setFetching(false);
      }
    },
    [user, buildParams, openAuthModal],
  );

  useEffect(() => {
    if (!user) return;
    const t = setTimeout(() => {
      void fetchList(null);
    }, 300);
    return () => clearTimeout(t);
  }, [user, fetchList]);

  async function toggleFavorite(item: SavedRecipeSummary) {
    const nextFav = !item.isFavorite;
    // '즐겨찾기만 보기' 중에 해제하면 목록 조건에서 벗어나므로 카드에서 바로 뺀다
    const removeFromList = favoriteOnly && !nextFav;
    const originalIndex = items.findIndex((x) => x.id === item.id);
    if (removeFromList) {
      setItems((prev) => prev.filter((x) => x.id !== item.id));
      setTotal((t) => Math.max(0, t - 1));
    } else {
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, isFavorite: nextFav } : x)));
    }
    const rollback = () => {
      if (removeFromList) {
        setItems((prev) => {
          if (prev.some((x) => x.id === item.id)) return prev;
          const next = [...prev];
          next.splice(originalIndex < 0 ? next.length : Math.min(originalIndex, next.length), 0, item);
          return next;
        });
        setTotal((t) => t + 1);
      } else {
        setItems((prev) =>
          prev.map((x) => (x.id === item.id ? { ...x, isFavorite: item.isFavorite } : x)),
        );
      }
    };
    try {
      const res = await fetch(`/api/saved-recipes/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isFavorite: nextFav }),
      });
      if (!res.ok) {
        rollback();
        const body = await readJsonSafe<ApiErrorBody>(res);
        showToast({
          message: describeHttpError(
            res,
            body,
            "즐겨찾기를 바꾸지 못했어요. 잠시 후 다시 눌러 주세요.",
          ),
        });
      } else if (removeFromList) {
        showToast({ message: `"${item.title}"을(를) 즐겨찾기에서 뺐어요.` });
      }
    } catch {
      rollback();
      showToast({ message: `즐겨찾기를 바꾸지 못했어요. ${NETWORK_ERROR_MESSAGE}` });
    }
  }

  async function handleDelete(item: SavedRecipeSummary) {
    if (deletingId) return;
    setDeletingId(item.id);
    let res: Response;
    try {
      res = await fetch(`/api/saved-recipes/${item.id}`, { method: "DELETE" });
    } catch {
      setDeletingId(null);
      showToast({ message: `"${item.title}"을(를) 삭제하지 못했어요. ${NETWORK_ERROR_MESSAGE}` });
      return;
    }
    setDeletingId(null);
    if (!res.ok) {
      const body = await readJsonSafe<ApiErrorBody>(res);
      showToast({
        message: describeHttpError(
          res,
          body,
          `"${item.title}"을(를) 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.`,
        ),
      });
      return;
    }
    setItems((prev) => prev.filter((x) => x.id !== item.id));
    setTotal((t) => Math.max(0, t - 1));
    setDeletedItem(item);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoTimerRef.current = setTimeout(() => setDeletedItem(null), UNDO_TIMEOUT_MS);
  }

  async function handleUndo() {
    if (!deletedItem) return;
    const target = deletedItem;
    setDeletedItem(null);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);

    try {
      const res = await fetch(`/api/saved-recipes/${target.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restore: true }),
      });
      if (res.ok) {
        void fetchList(null);
        showToast({ message: `"${target.title}"을(를) 다시 되돌렸어요.` });
      } else {
        const body = await readJsonSafe<ApiErrorBody>(res);
        showToast({
          message: describeHttpError(
            res,
            body,
            "삭제를 되돌리지 못했어요. 휴지통 보관 기간이 지났을 수 있어요.",
          ),
        });
      }
    } catch {
      showToast({ message: `삭제를 되돌리지 못했어요. ${NETWORK_ERROR_MESSAGE}` });
    }
  }

  const filtersActive =
    Boolean(q.trim()) ||
    favoriteOnly ||
    cuisine !== "all" ||
    difficulty !== "all" ||
    Boolean(maxTime) ||
    Boolean(tag.trim()) ||
    Boolean(minRating);

  function resetFilters() {
    setQ("");
    setFavoriteOnly(false);
    setCuisine("all");
    setDifficulty("all");
    setMaxTime("");
    setTag("");
    setMinRating("");
  }

  if (authLoading) {
    return <div className="skeleton h-64 rounded-2xl" aria-label="불러오는 중" />;
  }

  if (!user) {
    return (
      <div className="card mx-auto max-w-md space-y-4 p-8 text-center">
        <Bookmark className="mx-auto h-10 w-10 text-herb" aria-hidden />
        <h1 className="text-xl font-bold">내 레시피 북을 열어보세요</h1>
        <p className="text-sm text-ink-muted">
          로그인하면 마음에 드는 AI 레시피를 저장하고 별점·메모·요리 기록을 관리할 수 있어요.
        </p>
        <button
          type="button"
          className="btn-primary w-full"
          onClick={() =>
            openAuthModal({ mode: "login", reason: "저장한 레시피를 보려면 로그인해 주세요." })
          }
        >
          <LogIn className="h-4 w-4" aria-hidden />
          로그인 / 회원가입
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            내 레시피 북 <span className="text-herb">{total}개</span>
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            저장해 둔 레시피를 검색하고 별점·메모·요리 기록을 남겨 보세요.
          </p>
        </div>
        <Link href="/recipes" className="btn-primary">
          <ChefHat className="h-4 w-4" aria-hidden />새 레시피 추천받기
        </Link>
      </section>

      {/* 검색 · 필터 · 정렬 바 */}
      <section className="card space-y-3 p-4" aria-label="레시피 검색 및 필터">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="제목, 재료, 태그, 메모로 검색..."
              aria-label="저장 레시피 검색"
              className="min-h-[44px] w-full rounded-lg border border-line bg-white pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SavedRecipeSort)}
            aria-label="정렬 기준"
            className="min-h-[44px] rounded-lg border border-line bg-white px-3 text-sm"
          >
            {SAVED_SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={favoriteOnly}
            onClick={() => setFavoriteOnly((v) => !v)}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${
              favoriteOnly
                ? "border-rose-500 bg-rose-500 text-white"
                : "border-line bg-cream text-ink"
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${favoriteOnly ? "fill-white" : ""}`} aria-hidden />
            즐겨찾기
          </button>

          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            aria-label="음식 종류 필터"
            className="min-h-[38px] rounded-full border border-line bg-cream px-3 text-xs font-medium"
          >
            <option value="all">모든 종류</option>
            {CUISINE_OPTIONS.filter((c) => c.value !== "any").map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>

          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            aria-label="난이도 필터"
            className="min-h-[38px] rounded-full border border-line bg-cream px-3 text-xs font-medium"
          >
            <option value="all">모든 난이도</option>
            <option value="easy">초보</option>
            <option value="medium">중급</option>
            <option value="hard">고급</option>
          </select>

          <select
            value={maxTime}
            onChange={(e) => setMaxTime(e.target.value)}
            aria-label="조리 시간 필터"
            className="min-h-[38px] rounded-full border border-line bg-cream px-3 text-xs font-medium"
          >
            <option value="">모든 시간</option>
            <option value="15">15분 이하</option>
            <option value="30">30분 이하</option>
            <option value="60">60분 이하</option>
          </select>

          <select
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
            aria-label="최소 별점 필터"
            className="min-h-[38px] rounded-full border border-line bg-cream px-3 text-xs font-medium"
          >
            <option value="">모든 별점</option>
            <option value="5">5점</option>
            <option value="4">4점 이상</option>
            <option value="3">3점 이상</option>
          </select>

          {tag && (
            <button
              type="button"
              onClick={() => setTag("")}
              className="rounded-full bg-herb-soft px-3 py-1.5 text-xs font-semibold text-herb-dark"
            >
              #{tag} ×
            </button>
          )}
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="card flex flex-wrap items-center justify-between gap-3 border-amberwarn bg-amberwarn-soft p-4 text-sm"
        >
          <span>{error}</span>
          <button type="button" className="btn-secondary" onClick={() => void fetchList(null)}>
            <RefreshCw className="h-4 w-4" aria-hidden />
            다시 불러오기
          </button>
        </div>
      )}

      {fetching ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-48 rounded-xl" />
          ))}
        </div>
      ) : items.length === 0 && filtersActive ? (
        <div className="card space-y-3 p-10 text-center" data-testid="saved-empty-filtered">
          <Search className="mx-auto h-8 w-8 text-ink-muted" aria-hidden />
          <p className="font-bold">조건에 맞는 레시피가 없어요</p>
          <p className="text-sm text-ink-muted">검색어나 필터를 바꾸거나 초기화해 보세요.</p>
          <button type="button" className="btn-secondary inline-flex" onClick={resetFilters}>
            필터 초기화
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="card space-y-3 p-10 text-center" data-testid="saved-empty">
          <Bookmark className="mx-auto h-8 w-8 text-ink-muted" aria-hidden />
          <p className="font-bold">저장된 레시피가 없어요</p>
          <p className="text-sm text-ink-muted">
            냉장고 사진을 찍고 마음에 드는 레시피를 저장해 보세요.
          </p>
          <Link href="/" className="btn-primary inline-flex">
            첫 레시피 만들러 가기
          </Link>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <article
                key={item.id}
                data-testid="saved-recipe-card"
                className="card flex flex-col justify-between gap-3 p-5 transition-colors hover:border-herb"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="rounded-full bg-herb-soft px-2.5 py-0.5 font-semibold text-herb-dark">
                        {CUISINE_LABELS[item.cuisine]}
                      </span>
                      <span className="rounded-full bg-cream px-2.5 py-0.5 font-medium text-ink-muted">
                        {DIFFICULTY_LABELS[item.difficulty]}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void toggleFavorite(item)}
                      aria-label={item.isFavorite ? "즐겨찾기 해제" : "즐겨찾기 추가"}
                      aria-pressed={item.isFavorite}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full hover:bg-cream"
                    >
                      <Heart
                        className={`h-4 w-4 ${
                          item.isFavorite ? "fill-rose-500 text-rose-500" : "text-ink-muted"
                        }`}
                        aria-hidden
                      />
                    </button>
                  </div>

                  <Link href={`/saved/${item.id}`} className="block space-y-1">
                    <h2 className="text-lg font-bold text-ink hover:text-herb">{item.title}</h2>
                    <p className="line-clamp-2 text-sm text-ink-muted">{item.summary}</p>
                  </Link>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-herb" aria-hidden />
                      {item.totalTimeMinutes}분
                    </span>
                    {item.rating !== null && (
                      <span className="inline-flex items-center gap-1 font-semibold text-amberwarn">
                        <Star className="h-3.5 w-3.5 fill-amberwarn" aria-hidden />
                        {item.rating}.0
                      </span>
                    )}
                    {item.cookCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-herb-dark">
                        <Utensils className="h-3.5 w-3.5" aria-hidden />
                        {item.cookCount}회 요리
                      </span>
                    )}
                  </div>

                  {item.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {item.tags.map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setTag(t)}
                          className="rounded-full bg-cream px-2.5 py-0.5 text-xs text-ink-muted hover:text-herb"
                        >
                          #{t}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <Link href={`/saved/${item.id}`} className="btn-primary flex-1">
                    자세히 보기
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleDelete(item)}
                    disabled={deletingId === item.id}
                    aria-busy={deletingId === item.id}
                    aria-label={`${item.title} 삭제`}
                    className="btn-ghost h-11 w-11 flex-none px-0"
                  >
                    {deletingId === item.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    ) : (
                      <Trash2 className="h-4 w-4" aria-hidden />
                    )}
                  </button>
                </div>
              </article>
            ))}
          </div>

          {nextCursor && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void fetchList(nextCursor)}
                className="btn-secondary min-w-[200px]"
              >
                {loadingMore && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                더 보기
              </button>
            </div>
          )}
        </>
      )}

      {deletedItem && (
        <div
          role="status"
          data-testid="undo-delete-toast"
          className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-xl bg-ink px-4 py-3 text-sm text-white shadow-xl"
        >
          <span>&ldquo;{deletedItem.title}&rdquo; 삭제됨</span>
          <button
            type="button"
            onClick={() => void handleUndo()}
            className="inline-flex items-center gap-1 font-semibold text-emerald-300 hover:text-emerald-200"
          >
            <Undo2 className="h-4 w-4" aria-hidden />
            실행 취소
          </button>
        </div>
      )}
    </div>
  );
}
