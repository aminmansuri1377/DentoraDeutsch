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
 * The editorial status rule of the catalog: published lessons plus the planned
 * dentigo-path drafts, which the path shows as "In Vorbereitung".
 */
export const learnerLessonStatusWhere = {
  OR: [
    { status: "PUBLISHED" },
    { status: "DRAFT", slug: { startsWith: "dentigo-path-" } },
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
