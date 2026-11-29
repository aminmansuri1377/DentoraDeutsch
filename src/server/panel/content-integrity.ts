import type { Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import {
  parseContent,
  safeContentUrl,
  validLetterBank,
} from "@/features/learning/content-tree";
export async function assertPublishable(
  tx: Prisma.TransactionClient,
  lessonId: string,
) {
  const lesson = await tx.lesson.findUniqueOrThrow({
    where: { id: lessonId },
    include: { blocks: true, questions: { include: { options: true } } },
  });
  if (
    !lesson.questions.length ||
    lesson.questions.some(
      (q) =>
        q.options.length < (q.kind === "LETTER_ORDER" ? 1 : 2) ||
        q.options.filter((o) => o.isCorrect).length !== 1,
    )
  )
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "Zum Veröffentlichen sind Fragen mit genau einer richtigen Antwort erforderlich; Auswahlfragen brauchen mindestens zwei Optionen.",
    });
  const positions = [...lesson.blocks, ...lesson.questions]
    .map((item) => item.stepPosition)
    .filter((position) => position != null);
  if (new Set(positions).size !== positions.length)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Die Ablaufpositionen der Lernschritte müssen eindeutig sein.",
    });
  for (const question of lesson.questions) {
    if (question.kind !== "LETTER_ORDER" || !question.letterBank) continue;
    let bank: unknown;
    try {
      bank = JSON.parse(question.letterBank);
    } catch {
      /* Report below. */
    }
    if (
      !Array.isArray(bank) ||
      !bank.every((tile) => typeof tile === "string") ||
      !validLetterBank(
        bank,
        question.options.find((option) => option.isCorrect)?.text ?? "",
      )
    )
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Die Buchstaben passen nicht zur richtigen Antwort.",
      });
  }
}
export function validateContentFields(
  model: string,
  values: Record<string, unknown>,
) {
  for (const field of ["content", "explanationContent"]) {
    if (
      ["Question", "AnswerOption"].includes(model) &&
      typeof values[field] === "string" &&
      values[field] &&
      !parseContent(values[field] as string)
    )
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Der formatierte Inhalt muss ein JSON-Array sein.",
      });
  }
  if (
    model === "LessonBlock" &&
    values.kind === "CONTENT_TREE" &&
    typeof values.text === "string" &&
    !parseContent(values.text)
  )
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Der Lerninhalt muss ein JSON-Array sein.",
    });
  if (
    model === "LessonReference" &&
    typeof values.url === "string" &&
    !safeContentUrl(values.url)?.startsWith("https://")
  )
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Bitte eine gültige HTTPS-Quellenadresse eingeben.",
    });
  if (
    ["LessonBlock", "Question"].includes(model) &&
    values.stepPosition != null &&
    (typeof values.stepPosition !== "number" || values.stepPosition < 1)
  )
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Die Ablaufposition muss mindestens 1 sein.",
    });
}
export async function relatedLesson(
  tx: Prisma.TransactionClient,
  model: string,
  row: Record<string, unknown>,
) {
  if (model === "Lesson") return String(row.id);
  if (
    model === "Question" ||
    model === "LessonBlock" ||
    model === "LessonReference"
  )
    return String(row.lessonId);
  if (model === "AnswerOption") {
    const question = await tx.question.findUnique({
      where: { id: String(row.questionId) },
      select: { lessonId: true },
    });
    return question?.lessonId;
  }
  return undefined;
}
export async function touchContent(
  tx: Prisma.TransactionClient,
  model: string,
  row: Record<string, unknown>,
  deleted = false,
) {
  if (model === "Lesson" && deleted) return;
  const lessonId = await relatedLesson(tx, model, row);
  if (!lessonId) return;
  const lesson = await tx.lesson.findUnique({ where: { id: lessonId } });
  if (!lesson) return;
  let status = lesson.status;
  if (status === "PUBLISHED") {
    try {
      await assertPublishable(tx, lessonId);
    } catch (error) {
      if (model === "Lesson" && !deleted) throw error;
      status = "REVIEW";
    }
  }
  await tx.lesson.update({
    where: { id: lessonId },
    data: { version: { increment: 1 }, status },
  });
}
