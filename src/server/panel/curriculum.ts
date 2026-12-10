import { db } from "../db";
import { atomic } from "../transaction";
import { publicRow } from "./service";

export async function curriculumTree() {
  const specialties = await db.specialty.findMany({
    orderBy: { position: "asc" },
    include: {
      courses: {
        where: { status: { not: "ARCHIVED" } },
        orderBy: { title: "asc" },
        include: {
          chapters: {
            orderBy: { position: "asc" },
            include: { lessons: { orderBy: { position: "asc" } } },
          },
        },
      },
    },
  });
  return specialties.map((specialty) => {
    const chapters = specialty.courses.flatMap((course) => course.chapters);
    return {
      id: specialty.id,
      title: specialty.title,
      isVisible: specialty.isVisible,
      // Counts for the confirmation dialog, computed on the server.
      impact: {
        courses: specialty.courses.length,
        chapters: chapters.length,
        lessons: chapters.reduce(
          (sum, chapter) => sum + chapter.lessons.length,
          0,
        ),
      },
      record: publicRow("Specialty", specialty),
      courses: specialty.courses.map((course) => ({
        id: course.id,
        title: course.title,
        record: publicRow("Course", course),
        chapters: course.chapters.map((chapter) => ({
          id: chapter.id,
          title: chapter.title,
          position: chapter.position,
          record: publicRow("Chapter", chapter),
          lessons: chapter.lessons.map((lesson) => ({
            id: lesson.id,
            title: lesson.title,
            position: lesson.position,
            isVisible: lesson.isVisible,
            record: publicRow("Lesson", lesson),
          })),
        })),
      })),
    };
  });
}

export async function curriculumLesson(id: string) {
  const lesson = await db.lesson.findUniqueOrThrow({
    where: { id },
    include: {
      blocks: { orderBy: { position: "asc" } },
      questions: {
        orderBy: { position: "asc" },
        include: { options: { orderBy: { position: "asc" } } },
      },
      references: { orderBy: { position: "asc" } },
    },
  });
  return {
    record: publicRow("Lesson", lesson),
    blocks: lesson.blocks.map((block) => publicRow("LessonBlock", block)),
    questions: lesson.questions.map((question) => ({
      record: publicRow("Question", question),
      options: question.options.map((option) =>
        publicRow("AnswerOption", option),
      ),
    })),
    references: lesson.references.map((reference) =>
      publicRow("LessonReference", reference),
    ),
  };
}

function auditAction(kind: "SPECIALTY" | "LESSON", isVisible: boolean) {
  return `PANEL_${kind}_${isVisible ? "SHOWN" : "HIDDEN"}`;
}

/**
 * Visibility only. No status change, no version bump and no content touch, so a
 * published lesson stays published and every learner record stays untouched.
 */
export async function setSpecialtyVisibility(
  id: string,
  isVisible: boolean,
  actorId: string | null,
) {
  return atomic(async (tx) => {
    const updated = await tx.specialty.update({
      where: { id },
      data: { isVisible },
      select: { id: true, isVisible: true },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: auditAction("SPECIALTY", isVisible),
        entityId: id,
      },
    });
    return updated;
  });
}

export async function setLessonVisibility(
  id: string,
  isVisible: boolean,
  actorId: string | null,
) {
  return atomic(async (tx) => {
    const updated = await tx.lesson.update({
      where: { id },
      data: { isVisible },
      select: { id: true, isVisible: true },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: auditAction("LESSON", isVisible),
        entityId: id,
      },
    });
    return updated;
  });
}
