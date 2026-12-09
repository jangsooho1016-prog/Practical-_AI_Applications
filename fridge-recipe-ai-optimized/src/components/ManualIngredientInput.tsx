"use client";

import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { COMMON_KOREAN_INGREDIENTS } from "@/lib/constants";
import { cleanName, isValidName } from "@/lib/ingredient-utils";
import type { IngredientCategory } from "@/types/ingredients";

interface Props {
  existingNames: string[];
  onAdd: (name: string, category: IngredientCategory) => void;
}

export function ManualIngredientInput({ existingNames, onAdd }: Props) {
  const [value, setValue] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);

  const suggestions = useMemo(() => {
    const q = value.trim();
    if (!q) return [];
    return COMMON_KOREAN_INGREDIENTS.filter((c) => c.name.includes(q)).slice(0, 6);
  }, [value]);

  function submit(rawName: string, categoryHint?: IngredientCategory) {
    const name = cleanName(rawName);
    if (!isValidName(name)) {
      setMessage("재료 이름은 공백 제외 1~30자로 입력해 주세요.");
      return;
    }
    const key = name.replace(/\s+/g, "");
    if (existingNames.some((n) => n.replace(/\s+/g, "") === key)) {
      setMessage(`"${name}"은(는) 이미 목록에 있어요. 중복은 하나로 합쳐집니다.`);
      setValue("");
      return;
    }
    const category =
      categoryHint ?? COMMON_KOREAN_INGREDIENTS.find((c) => c.name === name)?.category ?? "other";
    onAdd(name, category);
    setMessage(null);
    setValue("");
  }

  return (
    <div className="relative">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(value);
        }}
        className="flex gap-2"
      >
        <input
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setMessage(null);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 120)}
          placeholder="빠진 재료를 직접 추가하세요 (예: 참기름)"
          aria-label="재료 직접 추가"
          className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-line bg-white px-3 text-sm"
          autoComplete="off"
        />
        <button type="submit" className="btn-secondary" aria-label="재료 추가">
          <Plus className="h-4 w-4" aria-hidden />
          추가
        </button>
      </form>
      {focused && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 z-10 mt-1 overflow-hidden rounded-lg border border-line bg-white shadow-md"
        >
          {suggestions.map((s) => (
            <li key={s.name} role="option" aria-selected={false}>
              <button
                type="button"
                className="flex min-h-[44px] w-full items-center justify-between px-3 text-left text-sm hover:bg-herb-soft"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => submit(s.name, s.category)}
              >
                {s.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {message && (
        <p className="mt-1 text-xs text-amberwarn" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
