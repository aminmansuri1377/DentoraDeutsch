import { LessonPage } from "@/features/learning/components/lesson-page";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ schritt?: string | string[] }>;
}) {
  const { id } = await params;
  const schritt = Number((await searchParams).schritt);
  return (
    <LessonPage
      id={id}
      startPosition={Number.isInteger(schritt) && schritt > 0 ? schritt : undefined}
    />
  );
}
