import type { Prisma } from "@prisma/client";
import { validLetterBank } from "../../src/features/learning/content-tree";

/** Checks the database alone; the original data directory is never accessed. */
export async function verifyGermanCurriculum(
  db: Prisma.TransactionClient,
  expectedLessons?: number,
) {
  const lessons = await db.lesson.findMany({
    where: {
      sourceKey: { not: null },
      chapter: { course: { slug: { startsWith: "german-" } } },
    },
    select: {
      id: true,
      chapter: { select: { id: true, courseId: true } },
      _count: { select: { blocks: true, questions: true, references: true } },
      questions: {
        select: {
          id: true,
          kind: true,
          letterBank: true,
          options: { select: { text: true, isCorrect: true } },
        },
      },
    },
  });
  const counts = {
    courses: new Set(lessons.map((lesson) => lesson.chapter.courseId)).size,
    chapters: new Set(lessons.map((lesson) => lesson.chapter.id)).size,
    lessons: lessons.length,
    blocks: 0,
    questions: 0,
    options: 0,
    references: 0,
  };
  const invalidQuestions: string[] = [];
  const emptyLessons: string[] = [];
  for (const lesson of lessons) {
    counts.blocks += lesson._count.blocks;
    counts.references += lesson._count.references;
    if (!lesson._count.questions) emptyLessons.push(lesson.id);
    for (const question of lesson.questions) {
      counts.questions++;
      counts.options += question.options.length;
      const answers = question.options.filter((option) => option.isCorrect);
      let valid = answers.length === 1;
      if (question.kind === "LETTER_ORDER") {
        try {
          const bank: unknown = JSON.parse(question.letterBank ?? "null");
          valid =
            valid &&
            Array.isArray(bank) &&
            bank.every((tile) => typeof tile === "string") &&
            validLetterBank(bank, answers[0]?.text ?? "");
        } catch {
          valid = false;
        }
      } else valid = valid && question.options.length >= 2;
      if (!valid) invalidQuestions.push(question.id);
    }
  }
  return {
    ok:
      lessons.length > 0 &&
      (expectedLessons === undefined || lessons.length === expectedLessons) &&
      !invalidQuestions.length &&
      !emptyLessons.length,
    counts,
    ...(expectedLessons === undefined ? {} : { expectedLessons }),
    emptyLessons,
    invalidQuestions,
  };
}
