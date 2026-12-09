import { SavedRecipeDetailView } from "@/components/saved/SavedRecipeDetailView";

export default async function SavedRecipeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <SavedRecipeDetailView id={id} />;
}
