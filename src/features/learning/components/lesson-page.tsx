"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/provider";
import { Loading, ErrorNotice } from "@/components/ui/feedback";
import { LessonTools } from "./lesson-tools";
import { LessonPlayer } from "./lesson-player";
export function LessonPage({
  id,
  startPosition,
}: {
  id: string;
  startPosition?: number;
}) {
  const api = useTRPC(),
    cache = useQueryClient();
  const lesson = useQuery(api.learning.lesson.queryOptions({ id }));
  const saved = useQuery(api.learning.saved.queryOptions());
  const start = useMutation(api.learning.start.mutationOptions()),
    answer = useMutation(api.learning.answer.mutationOptions()),
    finish = useMutation(api.learning.finish.mutationOptions()),
    bookmark = useMutation(api.learning.bookmark.mutationOptions());
  if (lesson.isPending) return <Loading />;
  if (lesson.error) return <ErrorNotice message={lesson.error.message} />;
  const l = lesson.data;
  return (
    <LessonPlayer
      key={id}
      startPosition={startPosition}
      renderTools={(context) => <LessonTools {...context} />}
      bookmarked={saved.data?.some((item) => item.lessonId === id) ?? false}
      bookmarkLoading={saved.isPending}
      lesson={{
        id: l.id,
        title: l.title,
        blocks: l.blocks,
        references: l.references,
        questions: l.questions.map((q) => ({
          ...q,
          options: q.options,
        })),
      }}
      onStart={async () => {
        const attempt = await start.mutateAsync({ lessonId: id });
        void cache.invalidateQueries({
          queryKey: api.profile.header.queryKey(),
        });
        return attempt;
      }}
      onAnswer={async (attemptId, questionId, optionId, submittedText) => {
        const response = await answer.mutateAsync({
          attemptId,
          questionId,
          optionId,
          submittedText,
        });
        void cache.invalidateQueries({ queryKey: api.profile.me.queryKey() });
        void cache.invalidateQueries({
          queryKey: api.profile.header.queryKey(),
        });
        return response;
      }}
      onFinish={async (attemptId) => {
        const result = await finish.mutateAsync({ attemptId });
        void cache.invalidateQueries();
        return result;
      }}
      onBookmark={async (shouldSave) => {
        await bookmark.mutateAsync({ lessonId: id, saved: shouldSave });
        await cache.invalidateQueries({
          queryKey: api.learning.saved.queryKey(),
        });
      }}
    />
  );
}
