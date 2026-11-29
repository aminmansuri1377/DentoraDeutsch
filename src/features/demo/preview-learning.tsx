"use client";
import { useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/provider";
import { Empty, ErrorNotice, Loading } from "@/components/ui/feedback";
import { LearningDashboard } from "@/features/learning/components/learning-dashboard";
import { LessonPlayer } from "@/features/learning/components/lesson-player";

export function PreviewLearning() {
  const api = useTRPC();
  const catalog = useQuery(api.preview.catalog.queryOptions());
  if (catalog.isPending) return <Loading />;
  if (catalog.error) return <ErrorNotice message={catalog.error.message} />;
  if (!catalog.data.length)
    return (
      <Empty
        title="Noch keine Vorschau verfügbar"
        description="Freigegebene Probelektionen erscheinen hier."
      />
    );
  return <LearningDashboard courses={catalog.data} demo />;
}

export function PreviewLesson({ id }: { id?: string }) {
  const api = useTRPC();
  const cache = useQueryClient();
  const lesson = useQuery(api.preview.lesson.queryOptions({ id }));
  const answers = useRef(new Map<string, boolean>());
  if (lesson.isPending) return <Loading />;
  if (lesson.error) return <ErrorNotice message={lesson.error.message} />;
  const content = lesson.data;
  return (
    <LessonPlayer
      key={content.id}
      demo
      lesson={content}
      onStart={async () => {
        answers.current.clear();
        return content.id;
      }}
      onAnswer={async (_attemptId, questionId, optionId, submittedText) => {
        const response = await cache.fetchQuery(
          api.preview.answer.queryOptions({
            lessonId: content.id,
            questionId,
            optionId,
            submittedText,
          }),
        );
        answers.current.set(questionId, response.correct);
        return response;
      }}
      onFinish={async () => ({
        score: content.questions.length
          ? Math.round(
              (100 * [...answers.current.values()].filter(Boolean).length) /
                content.questions.length,
            )
          : 0,
        xp: 0,
      })}
      onBookmark={async () => {}}
    />
  );
}
