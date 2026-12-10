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

/**
 * Counts for the Sichtbarkeit page. Aggregated queries only: no lesson rows
 * with content are loaded and every specialty is returned once.
 */
export async function specialtyVisibilityList() {
  const [specialties, courses, chapters, lessonCounts] = await Promise.all([
    db.specialty.findMany({
      orderBy: { position: "asc" },
      select: {
        id: true,
        title: true,
        position: true,
        isVisible: true,
      },
    }),
    db.course.findMany({
      where: { status: { not: "ARCHIVED" } },
      select: { specialtyId: true },
    }),
    db.chapter.findMany({
      select: { id: true, course: { select: { specialtyId: true } } },
    }),
    db.lesson.groupBy({
      by: ["chapterId", "isVisible"],
      _count: { _all: true },
    }),
  ]);

  const courseCount = new Map<string, number>();
  for (const course of courses)
    courseCount.set(
      course.specialtyId,
      (courseCount.get(course.specialtyId) ?? 0) + 1,
    );
  const chapterSpecialty = new Map<string, string>();
  for (const chapter of chapters)
    chapterSpecialty.set(chapter.id, chapter.course.specialtyId);

  const lessons = new Map<
    string,
    { total: number; visible: number; hidden: number }
  >();
  for (const row of lessonCounts) {
    const specialtyId = chapterSpecialty.get(row.chapterId);
    if (!specialtyId) continue;
    const bucket = lessons.get(specialtyId) ?? {
      total: 0,
      visible: 0,
      hidden: 0,
    };
    bucket.total += row._count._all;
    if (row.isVisible) bucket.visible += row._count._all;
    else bucket.hidden += row._count._all;
    lessons.set(specialtyId, bucket);
  }

  return specialties.map((specialty) => {
    const counts = lessons.get(specialty.id) ?? {
      total: 0,
      visible: 0,
      hidden: 0,
    };
    return {
      id: specialty.id,
      title: specialty.title,
      position: specialty.position,
      isVisible: specialty.isVisible,
      counts: {
        courses: courseCount.get(specialty.id) ?? 0,
        chapters: chapters.filter(
          (chapter) => chapter.course.specialtyId === specialty.id,
        ).length,
        lessons: counts.total,
        visibleLessons: counts.visible,
        hiddenLessons: counts.hidden,
      },
    };
  });
}

export type CurriculumHit = {
  type: "Specialty" | "Course" | "Chapter" | "Lesson";
  id: string;
  title: string;
  isVisible: boolean;
  status?: string;
  specialtyId?: string;
  specialtyTitle?: string;
  courseId?: string;
  courseTitle?: string;
  chapterId?: string;
  chapterTitle?: string;
};

const SEARCH_LIMIT = 20;

/**
 * Admin search across the curriculum. No visibility or status filter: hidden
 * and draft items must stay reachable from the editor.
 */
export async function curriculumSearch(query: string) {
  const like = { contains: query, mode: "insensitive" as const };
  const [specialties, courses, chapters, lessons] = await Promise.all([
    db.specialty.findMany({
      where: { OR: [{ title: like }, { slug: like }] },
      orderBy: { position: "asc" },
      take: SEARCH_LIMIT,
      select: { id: true, title: true, isVisible: true },
    }),
    db.course.findMany({
      where: {
        AND: [
          { status: { not: "ARCHIVED" } },
          { OR: [{ title: like }, { slug: like }] },
        ],
      },
      orderBy: { title: "asc" },
      take: SEARCH_LIMIT,
      select: {
        id: true,
        title: true,
        status: true,
        specialty: {
          select: { id: true, title: true, isVisible: true },
        },
      },
    }),
    db.chapter.findMany({
      where: {
        AND: [
          { course: { status: { not: "ARCHIVED" } } },
          { OR: [{ title: like }] },
        ],
      },
      orderBy: { title: "asc" },
      take: SEARCH_LIMIT,
      select: {
        id: true,
        title: true,
        course: {
          select: {
            id: true,
            title: true,
            specialty: {
              select: { id: true, title: true, isVisible: true },
            },
          },
        },
      },
    }),
    db.lesson.findMany({
      where: {
        AND: [
          { chapter: { course: { status: { not: "ARCHIVED" } } } },
          { OR: [{ title: like }, { slug: like }, { id: like }] },
        ],
      },
      orderBy: { title: "asc" },
      take: SEARCH_LIMIT,
      select: {
        id: true,
        title: true,
        status: true,
        isVisible: true,
        chapter: {
          select: {
            id: true,
            title: true,
            course: {
              select: {
                id: true,
                title: true,
                specialty: {
                  select: { id: true, title: true, isVisible: true },
                },
              },
            },
          },
        },
      },
    }),
  ]);

  const hits: CurriculumHit[] = [
    ...specialties.map((specialty) => ({
      type: "Specialty" as const,
      id: specialty.id,
      title: specialty.title,
      isVisible: specialty.isVisible,
      specialtyId: specialty.id,
      specialtyTitle: specialty.title,
    })),
    ...courses.map((course) => ({
      type: "Course" as const,
      id: course.id,
      title: course.title,
      status: course.status,
      isVisible: course.specialty.isVisible,
      specialtyId: course.specialty.id,
      specialtyTitle: course.specialty.title,
      courseId: course.id,
      courseTitle: course.title,
    })),
    ...chapters.map((chapter) => ({
      type: "Chapter" as const,
      id: chapter.id,
      title: chapter.title,
      isVisible: chapter.course.specialty.isVisible,
      specialtyId: chapter.course.specialty.id,
      specialtyTitle: chapter.course.specialty.title,
      courseId: chapter.course.id,
      courseTitle: chapter.course.title,
      chapterId: chapter.id,
      chapterTitle: chapter.title,
    })),
    ...lessons.map((lesson) => ({
      type: "Lesson" as const,
      id: lesson.id,
      title: lesson.title,
      status: lesson.status,
      isVisible: lesson.isVisible && lesson.chapter.course.specialty.isVisible,
      specialtyId: lesson.chapter.course.specialty.id,
      specialtyTitle: lesson.chapter.course.specialty.title,
      courseId: lesson.chapter.course.id,
      courseTitle: lesson.chapter.course.title,
      chapterId: lesson.chapter.id,
      chapterTitle: lesson.chapter.title,
    })),
  ];
  return hits.slice(0, 50);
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

/** One atomic toggle for every specialty, audited per specialty. */
export async function setAllSpecialtiesVisibility(
  isVisible: boolean,
  actorId: string | null,
) {
  return atomic(async (tx) => {
    const rows = await tx.specialty.findMany({ select: { id: true } });
    await tx.specialty.updateMany({ data: { isVisible } });
    if (rows.length)
      await tx.auditLog.createMany({
        data: rows.map((row) => ({
          actorId,
          action: auditAction("SPECIALTY", isVisible),
          entityId: row.id,
        })),
      });
    return { updated: rows.length, isVisible };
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
