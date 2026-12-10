import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { PrismaClient } from "@prisma/client";

const state = vi.hoisted(() => ({
  db: null as unknown as PrismaClient,
  panel: { identity: null as null | { actorId: string | null; mode: string } },
}));
vi.mock("@/server/db", () => ({
  get db() {
    return state.db;
  },
}));
vi.mock("@/server/auth", () => ({
  auth: async () => null,
  verifiedAuth: async () => null,
}));
vi.mock("@/server/panel/session", () => ({
  panelIdentity: async () => state.panel.identity,
  issuePanelSession: async () => {},
  clearPanelSession: async () => {},
}));

import { getLearningCatalog } from "@/server/services/catalog";
import { requireLesson } from "@/server/services/access";
import {
  startLesson,
  finishLesson,
  submitAnswer,
} from "@/server/services/learning";
import { appRouter } from "@/server/routers";

let pg: PGlite;
let userId: string;

type Fixture = {
  specialtyId: string;
  courseId: string;
  chapterId: string;
  lessonIds: string[];
};

async function content(
  title: string,
  options: { hiddenLesson?: number; hiddenSpecialty?: boolean } = {},
): Promise<Fixture> {
  const specialty = await state.db.specialty.create({
    data: {
      slug: title,
      title,
      description: title,
      position: Math.floor(Math.random() * 100000) + 1,
      isVisible: !options.hiddenSpecialty,
    },
  });
  const course = await state.db.course.create({
    data: {
      slug: `course-${title}`,
      title,
      description: title,
      specialtyId: specialty.id,
      status: "PUBLISHED",
    },
  });
  const lessonIds: string[] = [];
  for (let index = 1; index <= 3; index++) {
    const chapter = await state.db.chapter.create({
      data: {
        courseId: course.id,
        title: `${title} ${index}`,
        position: index,
      },
    });
    const lesson = await state.db.lesson.create({
      data: {
        slug: `lesson-${title}-${index}`,
        title: `Lektion ${title} ${index}`,
        chapterId: chapter.id,
        position: 1,
        status: "PUBLISHED",
        isVisible: options.hiddenLesson !== index,
      },
    });
    const question = await state.db.question.create({
      data: {
        lessonId: lesson.id,
        position: 1,
        prompt: "Frage?",
        explanation: "",
        options: {
          create: [
            { text: "Richtig", isCorrect: true, position: 1 },
            { text: "Falsch", isCorrect: false, position: 2 },
          ],
        },
      },
    });
    void question;
    lessonIds.push(lesson.id);
  }
  return {
    specialtyId: specialty.id,
    courseId: course.id,
    chapterId: "",
    lessonIds,
  };
}

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(
    readFileSync(
      "prisma/migrations/202610280001_initial/migration.sql",
      "utf8",
    ),
  );
  await pg.exec(
    readFileSync(
      "prisma/migrations/202611040001_letter_questions/migration.sql",
      "utf8",
    ),
  );
  await pg.exec(
    readFileSync(
      "prisma/migrations/202611280001_german_curriculum/migration.sql",
      "utf8",
    ),
  );
  await pg.exec(
    readFileSync(
      "prisma/migrations/202612100001_content_visibility/migration.sql",
      "utf8",
    ),
  );
  state.db = new PrismaClient({ adapter: new PrismaPGlite(pg) });
  userId = (
    await state.db.user.create({
      data: { email: "visibility@example.com", name: "Test" },
    })
  ).id;
});

afterAll(async () => {
  await state.db.$disconnect();
  await pg.close();
});

describe("content visibility", () => {
  it("hides a lesson from the catalog, the path and every access path", async () => {
    const fixture = await content("sichtbar", { hiddenLesson: 2 });
    const hiddenLessonId = fixture.lessonIds[1];

    const catalog = await getLearningCatalog(state.db, userId);
    const course = catalog.find((entry) => entry.id === fixture.courseId);
    expect(course).toBeDefined();
    const lessons = course!.chapters.flatMap((chapter) => chapter.lessons);
    expect(lessons.map((lesson) => lesson.id)).toEqual([
      fixture.lessonIds[0],
      fixture.lessonIds[2],
    ]);

    await expect(
      requireLesson(state.db, userId, hiddenLessonId),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(startLesson(userId, hiddenLessonId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const attempt = await state.db.attempt.create({
      data: {
        userId,
        lessonId: hiddenLessonId,
        lessonVersion: 1,
        expiresAt: new Date(Date.now() + 3600000),
      },
    });
    await expect(finishLesson(userId, attempt.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("hides all lessons of a hidden specialty and restores them", async () => {
    const fixture = await content("versteckt", { hiddenSpecialty: true });
    expect(
      (await getLearningCatalog(state.db, userId)).some(
        (entry) => entry.id === fixture.courseId,
      ),
    ).toBe(false);
    await expect(
      requireLesson(state.db, userId, fixture.lessonIds[0]),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    await state.db.specialty.update({
      where: { id: fixture.specialtyId },
      data: { isVisible: true },
    });
    await expect(
      requireLesson(state.db, userId, fixture.lessonIds[0]),
    ).resolves.toBeTruthy();
  });

  it("skips hidden lessons in sequence unlocking and progress", async () => {
    const fixture = await content("reihenfolge", { hiddenLesson: 2 });
    await expect(
      requireLesson(state.db, userId, fixture.lessonIds[2]),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await state.db.lessonProgress.create({
      data: { userId, lessonId: fixture.lessonIds[0], bestScore: 100 },
    });
    // The hidden second lesson must not block the third one.
    await expect(
      requireLesson(state.db, userId, fixture.lessonIds[2]),
    ).resolves.toBeTruthy();

    await state.db.lesson.update({
      where: { id: fixture.lessonIds[1] },
      data: { isVisible: true },
    });
    await expect(
      requireLesson(state.db, userId, fixture.lessonIds[2]),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("grants the certificate when only hidden lessons are left", async () => {
    const fixture = await content("zertifikat", { hiddenLesson: 2 });
    // Only the first lesson stays visible in this course.
    await state.db.lesson.update({
      where: { id: fixture.lessonIds[2] },
      data: { isVisible: false },
    });
    const student = await state.db.user.create({
      data: { email: "cert@example.com" },
    });
    const lesson = await state.db.lesson.findUniqueOrThrow({
      where: { id: fixture.lessonIds[0] },
      include: { questions: { include: { options: true } } },
    });
    const attempt = await startLesson(student.id, lesson.id);
    await submitAnswer(
      student.id,
      attempt.id,
      lesson.questions[0].id,
      lesson.questions[0].options.find((option) => option.isCorrect)!.id,
    );
    await finishLesson(student.id, attempt.id);
    const certificate = await state.db.certificate.findFirst({
      where: { userId: student.id, courseId: fixture.courseId },
    });
    expect(certificate).not.toBeNull();
  });

  it("keeps status and version when a lesson is hidden by the panel", async () => {
    const fixture = await content("panel");
    const caller = appRouter.createCaller({ db: state.db, session: null });
    state.panel.identity = null;
    await expect(
      caller.panel.setLessonVisibility({
        id: fixture.lessonIds[0],
        isVisible: false,
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    state.panel.identity = { actorId: userId, mode: "verified" };
    await caller.panel.setLessonVisibility({
      id: fixture.lessonIds[0],
      isVisible: false,
    });
    await caller.panel.setSpecialtyVisibility({
      id: fixture.specialtyId,
      isVisible: false,
    });
    const lesson = await state.db.lesson.findUniqueOrThrow({
      where: { id: fixture.lessonIds[0] },
    });
    expect(lesson.isVisible).toBe(false);
    expect(lesson.status).toBe("PUBLISHED");
    expect(lesson.version).toBe(1);
    expect(
      await state.db.auditLog.count({
        where: {
          action: "PANEL_LESSON_HIDDEN",
          entityId: fixture.lessonIds[0],
        },
      }),
    ).toBe(1);
    expect(
      await state.db.auditLog.count({
        where: {
          action: "PANEL_SPECIALTY_HIDDEN",
          entityId: fixture.specialtyId,
        },
      }),
    ).toBe(1);
  });

  it("keeps new and re-imported rows on the default visibility", async () => {
    const fixture = await content("import");
    const created = await state.db.lesson.findUniqueOrThrow({
      where: { id: fixture.lessonIds[0] },
    });
    expect(created.isVisible).toBe(true);
    await state.db.lesson.update({
      where: { id: fixture.lessonIds[0] },
      data: { isVisible: false },
    });
    await expect(
      state.db.lesson.create({
        data: {
          slug: created.slug,
          title: created.title,
          chapterId: created.chapterId,
          position: 2,
        },
      }),
    ).rejects.toBeTruthy();
    expect(
      (await state.db.lesson.findUniqueOrThrow({ where: { id: created.id } }))
        .isVisible,
    ).toBe(false);
  });
});
