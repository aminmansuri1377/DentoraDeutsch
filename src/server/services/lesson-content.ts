import "server-only";
import { TRPCError } from "@trpc/server";
import type { Prisma } from "@prisma/client";
import { letterTiles, validLetterBank } from "@/features/learning/content-tree";

/** Shared database reader. Answer keys never enter the lesson response. */
export async function readLessonContent(
  db: Prisma.TransactionClient,
  where: Prisma.LessonWhereInput,
) {
  const lesson = await db.lesson.findFirst({
    where,
    orderBy: { id: "asc" },
    select: {
      id: true,
      title: true,
      blocks: { orderBy: { position: "asc" } },
      references: { orderBy: { position: "asc" } },
      questions: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          position: true,
          stepPosition: true,
          prompt: true,
          content: true,
          letterBank: true,
          kind: true,
          hint: true,
          options: {
            orderBy: { position: "asc" },
            select: { id: true, text: true, content: true, isCorrect: true },
          },
        },
      },
    },
  });
  if (!lesson)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Lektion nicht verfügbar.",
    });
  return {
    ...lesson,
    questions: lesson.questions.map(({ letterBank, ...question }) => {
      const answer =
        question.options.find((option) => option.isCorrect)?.text ?? "";
      let tiles: string[] = [];
      try {
        const parsed: unknown = JSON.parse(letterBank ?? "null");
        if (
          Array.isArray(parsed) &&
          parsed.every((tile) => typeof tile === "string") &&
          validLetterBank(parsed, answer)
        )
          tiles = parsed;
      } catch {
        /* Legacy letter questions derive their bank from the stored answer. */
      }
      return question.kind === "LETTER_ORDER"
        ? {
            ...question,
            options: [],
            letters: tiles.length
              ? tiles
              : letterTiles(answer).sort((a, b) => a.localeCompare(b, "de")),
          }
        : {
            ...question,
            options: question.options.map(({ id, text, content }) => ({
              id,
              text,
              content,
            })),
            letters: undefined,
          };
    }),
  };
}
