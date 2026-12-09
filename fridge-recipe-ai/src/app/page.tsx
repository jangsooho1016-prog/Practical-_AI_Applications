import { Step1Workspace } from "@/components/Step1Workspace";

export default function HomePage() {
  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          냉장고 사진으로 재료를 찾아드려요
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-ink-muted sm:text-base">
          사진 한 장을 올리면 AI가 식재료를 인식합니다. 결과를 확인하고 고친 뒤 레시피 추천으로
          넘어가세요.
        </p>
      </section>
      <Step1Workspace />
    </div>
  );
}
