import { Step2Workspace } from "@/components/recipes/Step2Workspace";

export default function RecipesPage() {
  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          가진 재료로 맞춤 레시피를 추천해 드려요
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-ink-muted sm:text-base">
          1단계에서 확정한 재료와 원하는 요리 조건을 고르면 DeepSeek AI가 지금 만들 수 있는 레시피
          3가지를 제안합니다.
        </p>
      </section>
      <Step2Workspace />
    </div>
  );
}
