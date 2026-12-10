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

import { searchLearnerContent } from "@/server/services/search";
import {
  curriculumSearch,
  specialtyVisibilityList,
  setAllSpecialtiesVisibility,
} from "@/server/panel/curriculum";
import { appRouter } from "@/server/routers";

let pg: PGlite;
let userId: string;
let counter = 0;

async function content(
  title: string,
  options: {
    specialtyVisible?: boolean;
    courseStatus?: "PUBLISHED" | "DRAFT";
    lessonStatus?: "PUBLISHED" | "DRAFT";
    hiddenLesson?: boolean;
  } = {},
) {
  counter += 1;
  const specialty = await state.db.specialty.create({
    data: {
      slug: `search-specialty-${counter}`,
      title: `${title} Fach`,
      description: title,
      position: counter,
      isVisible: options.specialtyVisible ?? true,
    },
  });
  const course = await state.db.course.create({
    data: {
      slug: `search-course-${counter}`,
      title,
      description: title,
      specialtyId: specialty.id,
      status: options.courseStatus ?? "PUBLISHED",
    },
  });
  const lessonIds: string[] = [];
  const chapterIds: string[] = [];
  for (let index = 1; index <= 2; index++) {
    const chapter = await state.db.chapter.create({
      data: {
        courseId: course.id,
        title: `${title} Kapitel ${index}`,
        position: index,
      },
    });
    chapterIds.push(chapter.id);
    const lesson = await state.db.lesson.create({
      data: {
        slug: `search-lesson-${counter}-${index}`,
        title: `${title} Lektion ${index}`,
        chapterId: chapter.id,
        position: 1,
        status: options.lessonStatus ?? "PUBLISHED",
        isVisible: index === 2 ? !options.hiddenLesson : true,
      },
    });
    lessonIds.push(lesson.id);
  }
  return {
    specialtyId: specialty.id,
    courseId: course.id,
    chapterIds,
    lessonIds,
  };
}

beforeAll(async () => {
  pg = new PGlite();
  for (const name of [
    "202610280001_initial",
    "202611040001_letter_questions",
    "202611280001_german_curriculum",
    "202612100001_content_visibility",
  ])
    await pg.exec(
      readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8"),
    );
  state.db = new PrismaClient({ adapter: new PrismaPGlite(pg) });
  userId = (
    await state.db.user.create({
      data: { email: "search@example.com", name: "Test" },
    })
  ).id;
});

afterAll(async () => {
  await state.db.$disconnect();
  await pg.close();
});

describe("learner search", () => {
  it("returns only content a learner may see", async () => {
    const open = await content("Karies Suche");
    const hiddenLesson = await content("Karies Versteckt", {
      hiddenLesson: true,
    });
    const hiddenSpecialty = await content("Karies Fachgebiet", {
      specialtyVisible: false,
    });
    const draftCourse = await content("Karies Entwurf", {
      courseStatus: "DRAFT",
    });
    const draftLesson = await content("Karies Plan", { lessonStatus: "DRAFT" });

    const result = await searchLearnerContent(state.db, "Karies");
    expect(result.lessons.map((lesson) => lesson.id)).toEqual(
      expect.arrayContaining([open.lessonIds[0]]),
    );
    const returned = new Set(result.lessons.map((lesson) => lesson.id));
    expect(returned.has(open.lessonIds[1])).toBe(true);
    expect(returned.has(hiddenLesson.lessonIds[0])).toBe(true);
    expect(returned.has(hiddenLesson.lessonIds[1])).toBe(false);
    for (const lessonId of hiddenSpecialty.lessonIds)
      expect(returned.has(lessonId)).toBe(false);
    for (const lessonId of draftCourse.lessonIds)
      expect(returned.has(lessonId)).toBe(false);
    for (const lessonId of draftLesson.lessonIds)
      expect(returned.has(lessonId)).toBe(false);

    const courseIds = result.courses.map((course) => course.id);
    expect(courseIds).toContain(open.courseId);
    expect(courseIds).not.toContain(hiddenSpecialty.courseId);
    expect(courseIds).not.toContain(draftCourse.courseId);

    const chapterIds = result.chapters.map((chapter) => chapter.id);
    expect(chapterIds).toContain(open.chapterIds[0]);
    expect(chapterIds).not.toContain(hiddenSpecialty.chapterIds[0]);
  });

  it("never searches lesson body text and returns titles only", async () => {
    const fixture = await content("Fulltext Suche");
    await state.db.lessonBlock.create({
      data: {
        lessonId: fixture.lessonIds[0],
        position: 1,
        stepPosition: 1,
        kind: "TEXT",
        text: "GEHEIMERINHALTXYZ",
      },
    });
    expect(
      (await searchLearnerContent(state.db, "GEHEIMERINHALTXYZ")).lessons,
    ).toEqual([]);
    const hit = (await searchLearnerContent(state.db, "Fulltext Suche"))
      .lessons[0];
    expect(Object.keys(hit ?? {})).not.toContain("text");
  });

  it("limits every group", async () => {
    for (let index = 0; index < 10; index++) await content("Limit Suche");
    const result = await searchLearnerContent(state.db, "Limit Suche");
    expect(result.courses).toHaveLength(8);
    expect(result.chapters).toHaveLength(8);
    expect(result.lessons).toHaveLength(8);
  });

  it("validates the query through the router", async () => {
    const caller = appRouter.createCaller({
      db: state.db,
      session: { user: { id: userId } } as never,
    });
    await expect(caller.learning.search({ query: "a" })).rejects.toBeTruthy();
    await expect(
      caller.learning.search({ query: "x".repeat(101) }),
    ).rejects.toBeTruthy();
    const result = await caller.learning.search({ query: "Karies" });
    expect(result.courses.length).toBeGreaterThan(0);
  });
});

describe("panel curriculum search", () => {
  it("finds hidden and draft items", async () => {
    const fixture = await content("Panel Suche", {
      hiddenLesson: true,
      lessonStatus: "DRAFT",
    });
    await state.db.lesson.update({
      where: { id: fixture.lessonIds[0] },
      data: { isVisible: false },
    });

    state.panel.identity = null;
    const caller = appRouter.createCaller({ db: state.db, session: null });
    await expect(
      caller.panel.curriculumSearch({ query: "Panel Suche" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    state.panel.identity = { actorId: userId, mode: "verified" };
    const hits = await caller.panel.curriculumSearch({ query: "Panel Suche" });
    expect(hits.some((hit) => hit.type === "Lesson")).toBe(true);
    const lesson = hits.find((hit) => hit.id === fixture.lessonIds[0]);
    expect(lesson).toMatchObject({ type: "Lesson", isVisible: false });
    expect(hits.some((hit) => hit.status === "DRAFT")).toBe(true);
    expect(hits[0].specialtyTitle).toBeTruthy();
    await expect(
      caller.panel.curriculumSearch({ query: "a" }),
    ).rejects.toBeTruthy();
  });

  it("counts every specialty without loading lesson content", async () => {
    const fixture = await content("Zaehl Suche", { hiddenLesson: true });
    const rows = await specialtyVisibilityList();
    const row = rows.find((entry) => entry.id === fixture.specialtyId);
    expect(row).toMatchObject({
      isVisible: true,
      counts: {
        courses: 1,
        chapters: 2,
        lessons: 2,
        visibleLessons: 1,
        hiddenLessons: 1,
      },
    });
    expect(rows.length).toBe(await state.db.specialty.count());
  });

  it("toggles all specialties atomically with audit entries", async () => {
    const caller = appRouter.createCaller({ db: state.db, session: null });
    state.panel.identity = null;
    await expect(
      caller.panel.setAllSpecialtiesVisibility({ isVisible: false }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    state.panel.identity = { actorId: userId, mode: "verified" };
    const total = await state.db.specialty.count();
    const result = await caller.panel.setAllSpecialtiesVisibility({
      isVisible: false,
    });
    expect(result.updated).toBe(total);
    expect(
      await state.db.specialty.count({ where: { isVisible: false } }),
    ).toBe(total);
    expect(
      await state.db.auditLog.count({
        where: { action: "PANEL_SPECIALTY_HIDDEN" },
      }),
    ).toBe(total);

    await setAllSpecialtiesVisibility(true, userId);
    expect(await state.db.specialty.count({ where: { isVisible: true } })).toBe(
      total,
    );
  });
});
