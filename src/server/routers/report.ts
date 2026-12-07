import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc";
import { limit } from "../rate-limit";
import { requireLesson } from "../services/access";
import { lessonSequence } from "@/features/learning/content-tree";
import { learnerLessonPath } from "../report/links";

const targetType = z.enum(["LESSON_BLOCK", "QUESTION", "LESSON_GENERAL"]);

export const reportRouter = router({
  create: protectedProcedure
    .input(
      z.object({
        lessonId: z.string().min(1).max(150),
        targetType,
        lessonBlockId: z.string().min(1).max(150).optional(),
        questionId: z.string().min(1).max(150).optional(),
        message: z
          .string()
          .trim()
          .min(10, "Bitte beschreibe das Problem mit mindestens 10 Zeichen.")
          .max(2000, "Bitte kürze deinen Hinweis auf höchstens 2000 Zeichen."),
        // Only paths produced by the screenshot route are accepted.
        screenshotPath: z
          .string()
          .max(300)
          .regex(/^[A-Za-z0-9_-]{1,64}\/[0-9a-f-]{36}\.webp$/)
          .optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (!(await limit(`content-report:${ctx.userId}`, 5, 3600)))
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message:
            "Du hast in der letzten Stunde bereits mehrere Hinweise gesendet. Bitte versuche es später erneut.",
        });
      if (
        input.screenshotPath &&
        !input.screenshotPath.startsWith(`${ctx.userId}/`)
      )
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Ungültiger Bildpfad.",
        });
      const { lesson } = await requireLesson(ctx.db, ctx.userId, input.lessonId);
      const content = await ctx.db.lesson.findUniqueOrThrow({
        where: { id: lesson.id },
        select: {
          version: true,
          blocks: {
            orderBy: { position: "asc" },
            select: { id: true, stepPosition: true },
          },
          questions: {
            orderBy: { position: "asc" },
            select: { id: true, stepPosition: true },
          },
        },
      });
      if (input.targetType === "LESSON_BLOCK" && !input.lessonBlockId)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Bitte gib an, welcher Lerninhalt gemeldet wird.",
        });
      if (input.targetType === "QUESTION" && !input.questionId)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Bitte gib an, welche Frage gemeldet wird.",
        });
      const targetId =
        input.targetType === "LESSON_BLOCK"
          ? input.lessonBlockId
          : input.targetType === "QUESTION"
            ? input.questionId
            : undefined;
      const entry = targetId
        ? lessonSequence(content.blocks, content.questions).find(
            (item) => item.item.id === targetId,
          )
        : undefined;
      if (
        targetId &&
        (!entry ||
          entry.type !==
            (input.targetType === "LESSON_BLOCK" ? "block" : "question"))
      )
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Der gemeldete Inhalt gehört nicht zu dieser Lektion.",
        });
      const stepPosition = entry?.position ?? null;
      return ctx.db.contentReport.create({
        data: {
          userId: ctx.userId,
          lessonId: lesson.id,
          targetType: input.targetType,
          lessonBlockId:
            input.targetType === "LESSON_BLOCK" ? input.lessonBlockId : null,
          questionId:
            input.targetType === "QUESTION" ? input.questionId : null,
          stepPosition,
          lessonVersion: content.version,
          pagePath: learnerLessonPath(lesson.id, stepPosition),
          message: input.message,
          screenshotPath: input.screenshotPath ?? null,
        },
        select: { id: true, status: true, createdAt: true },
      });
    }),
});
