import "server-only";
import type { Prisma } from "@prisma/client";
import { learningReviewEnabled } from "./learning-review";
import {
  learnerLessonWhere,
  visibleCourseWhere,
  visibleLessonWhere,
  visibleSpecialtyWhere,
} from "./visibility";

/** Eight hits per group keep the mobile result list short. */
const GROUP_LIMIT = 8;

function contains(query: string) {
  return { contains: query, mode: "insensitive" as const };
}

/**
 * Learner search. Titles only, never lesson body text, and only content the
 * catalog would also show. Hidden specialties, hidden lessons and unpublished
 * courses can never appear here.
 */
export async function searchLearnerContent(
  db: Prisma.TransactionClient,
  query: string,
) {
  const title = contains(query);
  const [courses, chapters, lessons] = await Promise.all([
    db.course.findMany({
      where: {
        AND: [
          visibleCourseWhere,
          { status: "PUBLISHED" },
          { title },
          { chapters: { some: { lessons: { some: visibleLessonWhere } } } },
        ],
      },
      orderBy: [
        { specialty: { position: "asc" } },
        { createdAt: "asc" },
        { id: "asc" },
      ],
      take: GROUP_LIMIT,
      select: {
        id: true,
        title: true,
        access: true,
        specialty: { select: { id: true, title: true } },
      },
    }),
    db.chapter.findMany({
      where: {
        AND: [
          { title },
          {
            course: {
              status: "PUBLISHED",
              specialty: visibleSpecialtyWhere,
            },
          },
          { lessons: { some: visibleLessonWhere } },
        ],
      },
      orderBy: [{ course: { title: "asc" } }, { position: "asc" }],
      take: GROUP_LIMIT,
      select: {
        id: true,
        title: true,
        course: {
          select: {
            id: true,
            title: true,
            specialty: { select: { id: true, title: true } },
          },
        },
      },
    }),
    db.lesson.findMany({
      where: {
        AND: [learnerLessonWhere, { OR: [{ title }, { slug: title }] }],
      },
      orderBy: { title: "asc" },
      take: GROUP_LIMIT,
      select: {
        id: true,
        title: true,
        status: true,
        chapter: {
          select: {
            id: true,
            title: true,
            course: {
              select: {
                id: true,
                title: true,
                specialty: { select: { title: true } },
              },
            },
          },
        },
      },
    }),
  ]);

  // Same lock display as the catalog; no lesson content is returned here.
  const unlocked = learningReviewEnabled();
  return {
    courses: courses.map((course) => ({
      id: course.id,
      title: course.title,
      specialtyTitle: course.specialty.title,
      locked: !unlocked && course.access !== "FREE",
      access: course.access,
    })),
    chapters: chapters.map((chapter) => ({
      id: chapter.id,
      title: chapter.title,
      courseId: chapter.course.id,
      courseTitle: chapter.course.title,
      specialtyTitle: chapter.course.specialty.title,
    })),
    lessons: lessons.map((lesson) => ({
      id: lesson.id,
      title: lesson.title,
      available: lesson.status === "PUBLISHED",
      chapterId: lesson.chapter.id,
      chapterTitle: lesson.chapter.title,
      courseId: lesson.chapter.course.id,
      courseTitle: lesson.chapter.course.title,
      specialtyTitle: lesson.chapter.course.specialty.title,
    })),
  };
}

export type LearnerSearchResult = Awaited<
  ReturnType<typeof searchLearnerContent>
>;
