import { db } from "../db";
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
  return specialties.map((specialty) => ({
    id: specialty.id,
    title: specialty.title,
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
          record: publicRow("Lesson", lesson),
        })),
      })),
    })),
  }));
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
