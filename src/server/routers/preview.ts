import { TRPCError } from "@trpc/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { publicProcedure, router } from "../trpc";
import { readLessonContent } from "../services/lesson-content";
import { normalizeLetterAnswer } from "@/features/learning/content-tree";
import {
  visibleLessonWhere,
  visibleSpecialtyWhere,
} from "../services/visibility";

// Only lessons explicitly marked as public previews may be read anonymously.
const previewWhere = {
  status: "PUBLISHED",
  freePreview: true,
  AND: [visibleLessonWhere, { chapter: { course: { status: "PUBLISHED" } } }],
} satisfies Prisma.LessonWhereInput;
const identifier = z.string().min(1).max(150);

async function requirePublicPreview(db: Prisma.TransactionClient, id?: string) {
  const candidate = await db.lesson.findFirst({
    where: {
      ...previewWhere,
      ...(id ? { OR: [{ id }, { slug: id }] } : {}),
    },
    orderBy: [
      { chapter: { course: { specialty: { position: "asc" } } } },
      { chapter: { position: "asc" } },
      { position: "asc" },
      { id: "asc" },
    ],
    select: { id: true, chapter: { select: { courseId: true } } },
  });
  if (!candidate) throw new TRPCError({ code: "NOT_FOUND" });
  const first = await db.lesson.findFirst({
    where: {
      ...previewWhere,
      chapter: { courseId: candidate.chapter.courseId },
    },
    orderBy: [
      { chapter: { position: "asc" } },
      { position: "asc" },
      { id: "asc" },
    ],
    select: { id: true },
  });
  // The public demo exposes one opted-in preview per course, never the full course.
  if (first?.id !== candidate.id) throw new TRPCError({ code: "NOT_FOUND" });
  return candidate.id;
}

export const previewRouter = router({
  catalog: publicProcedure.query(async ({ ctx }) => {
    const courses = await ctx.db.course.findMany({
      where: {
        status: "PUBLISHED",
        specialty: visibleSpecialtyWhere,
        chapters: { some: { lessons: { some: previewWhere } } },
      },
      orderBy: [{ specialty: { position: "asc" } }, { id: "asc" }],
      select: {
        id: true,
        title: true,
        description: true,
        access: true,
        specialty: { select: { id: true, title: true } },
        chapters: {
          where: { lessons: { some: previewWhere } },
          orderBy: { position: "asc" },
          take: 1,
          select: {
            id: true,
            title: true,
            guide: true,
            lessons: {
              where: previewWhere,
              orderBy: { position: "asc" },
              take: 1,
              select: { id: true, title: true, estimatedMinutes: true },
            },
          },
        },
      },
    });
    return courses.map(({ specialty, chapters, ...course }) => ({
      ...course,
      specialtyId: specialty.id,
      specialtyTitle: specialty.title,
      chapters: chapters.map(({ lessons, ...chapter }) => ({
        ...chapter,
        lessons: lessons.map(({ estimatedMinutes, ...lesson }) => ({
          ...lesson,
          minutes: estimatedMinutes,
          done: false,
          available: true,
        })),
      })),
    }));
  }),
  lesson: publicProcedure
    .input(z.object({ id: identifier.optional() }))
    .query(async ({ ctx, input }) => {
      const id = await requirePublicPreview(ctx.db, input.id);
      return readLessonContent(ctx.db, { ...previewWhere, id });
    }),
  // A read-only practice check. It never creates progress, attempts or rewards.
  answer: publicProcedure
    .input(
      z.object({
        lessonId: identifier,
        questionId: identifier,
        optionId: z.string().max(150).default(""),
        submittedText: z.string().min(1).max(200).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      await requirePublicPreview(ctx.db, input.lessonId);
      const question = await ctx.db.question.findFirst({
        where: {
          id: input.questionId,
          lessonId: input.lessonId,
          lesson: previewWhere,
        },
        select: {
          kind: true,
          explanation: true,
          explanationContent: true,
          options: { select: { id: true, text: true, isCorrect: true } },
        },
      });
      if (!question) throw new TRPCError({ code: "NOT_FOUND" });
      const letters = question.kind === "LETTER_ORDER";
      const option = letters
        ? question.options.find((entry) => entry.isCorrect)
        : question.options.find((entry) => entry.id === input.optionId);
      if (
        !option ||
        (letters ? !input.submittedText : input.submittedText !== undefined)
      )
        throw new TRPCError({ code: "BAD_REQUEST" });
      return {
        optionId: option.id,
        correct: letters
          ? normalizeLetterAnswer(input.submittedText!) ===
            normalizeLetterAnswer(option.text)
          : option.isCorrect,
        explanation: question.explanation,
        explanationContent: question.explanationContent,
      };
    }),
});
