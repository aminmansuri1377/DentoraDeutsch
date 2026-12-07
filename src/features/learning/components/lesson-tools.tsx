"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Highlighter, Share2, TriangleAlert } from "lucide-react";
import { useTRPC } from "@/trpc/provider";
import { useAction } from "@/hooks/use-action";
import { Button } from "@/components/ui/button";
import { ContentReportDialog } from "./content-report-dialog";
export function LessonTools({
  questionId,
  blockId,
  text,
  lessonId,
  lessonTitle,
  position,
  questionPrompt,
}: {
  questionId?: string;
  blockId?: string;
  text?: string;
  lessonId: string;
  lessonTitle: string;
  position?: number;
  questionPrompt?: string;
}) {
  const api = useTRPC(),
    cache = useQueryClient(),
    action = useAction();
  const [problem, setProblem] = useState(false),
    [confirmation, setConfirmation] = useState("");
  const questionBookmarks = useQuery(api.learning.questionBookmarks.queryOptions());
  const highlights = useQuery(api.learning.highlights.queryOptions());
  const bookmarkedQuestion = !!questionId &&
    (questionBookmarks.data?.some((item) => item.questionId === questionId) ?? false);
  const blockHighlights = highlights.data?.filter((item) => item.blockId === blockId) ?? [];
  const save = useMutation(api.learning.saveQuestion.mutationOptions()),
    highlight = useMutation(api.learning.highlight.mutationOptions()),
    removeHighlight = useMutation(api.learning.removeHighlight.mutationOptions());
  return (
    <div className="lesson-tools">
      <div>
        {questionId && (
          <Button
            variant="ghost"
            disabled={action.pending || questionBookmarks.isPending}
            aria-pressed={bookmarkedQuestion}
            onClick={() =>
              action.run(async () => {
                await save.mutateAsync({ questionId, saved: !bookmarkedQuestion });
                await cache.invalidateQueries({ queryKey: api.learning.questionBookmarks.queryKey() });
              }, bookmarkedQuestion ? "Frage entfernt." : "Frage gespeichert.")
            }
          >
            <Bookmark size={16} fill={bookmarkedQuestion ? "currentColor" : "none"} />
            {bookmarkedQuestion ? "Frage entfernen" : "Frage merken"}
          </Button>
        )}
        {blockId && text && (
          <Button
            variant="ghost"
            disabled={action.pending || highlights.isPending}
            aria-pressed={blockHighlights.length > 0}
            onClick={() =>
              action.run(async () => {
                if (blockHighlights.length) {
                  await Promise.all(blockHighlights.map((item) =>
                    removeHighlight.mutateAsync({ id: item.id })
                  ));
                } else {
                  const selected = window.getSelection()?.toString().trim();
                  const quote = (
                    selected && text.includes(selected) ? selected : text
                  ).slice(0, 1000);
                  await highlight.mutateAsync({ blockId, quote, note: "" });
                }
                await cache.invalidateQueries({ queryKey: api.learning.highlights.queryKey() });
              }, blockHighlights.length ? "Markierung entfernt." : "Markierung gespeichert.")
            }
          >
            <Highlighter size={16} fill={blockHighlights.length ? "currentColor" : "none"} />
            {blockHighlights.length ? "Markierung entfernen" : "Markieren"}
          </Button>
        )}
        <Button
          variant="ghost"
          onClick={() =>
            action.run(async () => {
              await navigator.clipboard.writeText(window.location.href);
            }, "Link kopiert.")
          }
        >
          <Share2 size={16} />
          Teilen
        </Button>
        {(questionId || blockId) && (
          <Button variant="ghost" onClick={() => setProblem(true)}>
            <TriangleAlert size={16} />
            Problem melden
          </Button>
        )}
      </div>
      {action.message && (
        <p role="status" className="notice">
          {action.message}
        </p>
      )}
      {confirmation && (
        <p role="status" className="notice success">
          {confirmation}
        </p>
      )}
      {problem && (
        <ContentReportDialog
          lessonId={lessonId}
          lessonTitle={lessonTitle}
          targetType={questionId ? "QUESTION" : "LESSON_BLOCK"}
          lessonBlockId={blockId}
          questionId={questionId}
          stepPosition={position}
          summary={
            questionId
              ? `Frage: ${(questionPrompt ?? "").slice(0, 180)}`
              : `Lernschritt ${position ?? "?"}`
          }
          onSent={() => {
            setProblem(false);
            setConfirmation("Danke! Dein Hinweis wurde gesendet.");
          }}
          onClose={() => setProblem(false)}
        />
      )}
    </div>
  );
}
