import "server-only";
import type { Prisma } from "@prisma/client";

/**
 * One source of truth for site visibility. Editorial status is separate:
 * hiding content never deletes it and never changes its status or version.
 * Panel reads must NOT use these helpers.
 */
export const visibleSpecialtyWhere = {
  isVisible: true,
} satisfies Prisma.SpecialtyWhereInput;

/** A lesson is visible when the lesson and its whole specialty are visible. */
export const visibleLessonWhere = {
  isVisible: true,
  chapter: { course: { specialty: visibleSpecialtyWhere } },
} satisfies Prisma.LessonWhereInput;

export const visibleCourseWhere = {
  specialty: visibleSpecialtyWhere,
} satisfies Prisma.CourseWhereInput;

/**
 * Learners see published lessons plus the imported planned-path drafts, whose
 * slugs carry a "-path-" segment. Editorial drafts stay hidden.
 */
export const learnerLessonStatusWhere = {
  OR: [
    { status: "PUBLISHED" },
    { status: "DRAFT", slug: { contains: "-path-" } },
  ],
} satisfies Prisma.LessonWhereInput;

/** Everything a learner may see: visible lesson in a published, visible course. */
export const learnerLessonWhere = {
  AND: [
    visibleLessonWhere,
    learnerLessonStatusWhere,
    { chapter: { course: { status: "PUBLISHED" } } },
  ],
} satisfies Prisma.LessonWhereInput;
