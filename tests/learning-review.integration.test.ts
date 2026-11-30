import {
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  expect,
  it,
  vi,
} from "vitest";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { PrismaClient } from "@prisma/client";
const state = vi.hoisted(() => ({ db: null as unknown as PrismaClient }));
vi.mock("@/server/db", () => ({
  get db() {
    return state.db;
  },
}));
vi.mock("@/server/auth", () => ({ auth: async () => null }));
import { appRouter } from "@/server/routers";
import {
  startLesson,
  submitAnswer,
  finishLesson,
} from "@/server/services/learning";
import { requireLesson } from "@/server/services/access";
import { getLearningCatalog } from "@/server/services/catalog";
import { learningReviewEnabled } from "@/server/services/learning-review";

let engine: PGlite;
let userId: string,
  otherId: string,
  firstId: string,
  lastId: string,
  courseId: string,
  purchaseId: string,
  draftId: string,
  hiddenId: string;
beforeAll(async () => {
  engine = new PGlite();
  for (const name of (await readdir("prisma/migrations"))
    .filter((n) => /^\d/.test(n))
    .sort())
    await engine.exec(
      await readFile(join("prisma/migrations", name, "migration.sql"), "utf8"),
    );
  state.db = new PrismaClient({ adapter: new PrismaPGlite(engine) });
});
beforeEach(async () => {
  vi.stubEnv("LEARNING_REVIEW_MODE", "true");
  vi.stubEnv("DISABLE_LEARNING_LIMITS", "false");
  await engine.exec('TRUNCATE "Specialty", "User" CASCADE;');
  userId = (
    await state.db.user.create({
      data: { email: "doctor@example.com", name: "Doctor" },
    })
  ).id;
  otherId = (
    await state.db.user.create({ data: { email: "other-review@example.com" } })
  ).id;
  await state.db.gameState.create({
    data: { userId, hearts: 0, heartsUpdatedAt: new Date() },
  });
  const specialty = await state.db.specialty.create({
    data: {
      slug: "review",
      title: "Review",
      description: "Fixture",
      position: 1,
    },
  });
  const course = await state.db.course.create({
    data: {
      slug: "review-pro",
      title: "Review course",
      description: "Fixture",
      specialtyId: specialty.id,
      access: "PRO",
      status: "PUBLISHED",
    },
  });
  courseId = course.id;
  const first = await state.db.chapter.create({
    data: { courseId, title: "First", position: 1 },
  });
  const last = await state.db.chapter.create({
    data: { courseId, title: "Last", position: 2 },
  });
  const createLesson = async (
    chapterId: string,
    slug: string,
    status: "DRAFT" | "PUBLISHED" = "PUBLISHED",
    position = 1,
  ) => {
    const lesson = await state.db.lesson.create({
      data: {
        chapterId,
        slug,
        title: slug,
        position,
        status,
        freePreview: false,
      },
    });
    await state.db.question.create({
      data: {
        lessonId: lesson.id,
        position: 1,
        prompt: "Fixture question",
        explanation: "Fixture explanation",
        options: {
          create: [
            { text: "Right", position: 1, isCorrect: true },
            { text: "Wrong", position: 2, isCorrect: false },
          ],
        },
      },
    });
    return lesson.id;
  };
  firstId = await createLesson(first.id, "review-first");
  draftId = await createLesson(
    first.id,
    "dentigo-path-review-draft",
    "DRAFT",
    2,
  );
  lastId = await createLesson(last.id, "review-last");
  const purchase = await state.db.course.create({
    data: {
      slug: "review-purchase",
      title: "Purchase",
      description: "Fixture",
      specialtyId: specialty.id,
      access: "PURCHASE",
      status: "PUBLISHED",
    },
  });
  const purchaseChapter = await state.db.chapter.create({
    data: { courseId: purchase.id, title: "Purchase", position: 1 },
  });
  purchaseId = await createLesson(purchaseChapter.id, "review-purchase-lesson");
  const hidden = await state.db.course.create({
    data: {
      slug: "review-hidden",
      title: "Hidden",
      description: "Fixture",
      specialtyId: specialty.id,
      status: "DRAFT",
    },
  });
  const hiddenChapter = await state.db.chapter.create({
    data: { courseId: hidden.id, title: "Hidden", position: 1 },
  });
  hiddenId = await createLesson(
    hiddenChapter.id,
    "review-hidden-course-lesson",
  );
  await state.db.attempt.createMany({
    data: Array.from({ length: 4 }, () => ({
      userId,
      lessonId: firstId,
      lessonVersion: 1,
      startedAt: new Date(Date.now() - 120000),
      expiresAt: new Date(Date.now() - 60000),
    })),
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
});
afterAll(async () => {
  await state.db?.$disconnect();
  await engine?.close();
});
function caller(id = userId) {
  return appRouter.createCaller({
    db: state.db,
    session: {
      user: { id },
      expires: new Date(Date.now() + 60000).toISOString(),
    },
  });
}

it("defaults to review access and completes a later paid lesson despite missing prerequisites, zero hearts and the daily cap", async () => {
  vi.stubEnv("LEARNING_REVIEW_MODE", undefined);
  expect(learningReviewEnabled()).toBe(true);
  const catalog = await caller().learning.catalog();
  expect(catalog.every((c) => c.reviewMode)).toBe(true);
  expect(catalog.find((c) => c.id === courseId)?.access).toBe("PRO");
  const lesson = await caller().learning.lesson({ id: lastId });
  expect(lesson.id).toBe(lastId);
  expect(JSON.stringify(lesson)).not.toContain("isCorrect");
  expect(JSON.stringify(lesson)).not.toContain("Fixture explanation");
  await expect(
    requireLesson(state.db, userId, purchaseId),
  ).resolves.toHaveProperty("lesson.id", purchaseId);
  const attempt = await caller().learning.start({ lessonId: lastId });
  const question = await state.db.question.findFirstOrThrow({
    where: { lessonId: lastId },
    include: { options: true },
  });
  const right = question.options.find((o) => o.isCorrect)!;
  expect(
    (
      await caller().learning.answer({
        attemptId: attempt.id,
        questionId: question.id,
        optionId: right.id,
      })
    ).correct,
  ).toBe(true);
  const result = await caller().learning.finish({ attemptId: attempt.id });
  expect(result).toMatchObject({ score: 100, xp: 25 });
  expect((await caller().learning.finish({ attemptId: attempt.id })).xp).toBe(
    0,
  );
  expect(
    await state.db.lessonProgress.count({
      where: { userId, lessonId: lastId },
    }),
  ).toBe(1);
  expect(
    await state.db.lessonProgress.count({
      where: { userId, lessonId: firstId },
    }),
  ).toBe(0);
  expect(await state.db.rewardLedger.count({ where: { userId } })).toBe(1);
  expect(await state.db.entitlement.count({ where: { userId } })).toBe(0);
});

it("keeps wrong-answer grading real and does not consume hearts while reviewing", async () => {
  const attempt = await startLesson(userId, lastId);
  const question = await state.db.question.findFirstOrThrow({
    where: { lessonId: lastId },
    include: { options: true },
  });
  const wrong = question.options.find((o) => !o.isCorrect)!;
  expect(
    (await submitAnswer(userId, attempt.id, question.id, wrong.id)).correct,
  ).toBe(false);
  expect((await finishLesson(userId, attempt.id)).score).toBe(0);
  expect(await state.db.lessonProgress.count({ where: { userId } })).toBe(0);
  expect(
    (await state.db.gameState.findUniqueOrThrow({ where: { userId } })).hearts,
  ).toBe(0);
  expect(
    await state.db.reviewCard.count({
      where: { userId, questionId: question.id },
    }),
  ).toBe(1);
});

it("restores payment, sequence, daily and heart gates when review is disabled", async () => {
  expect(
    (await getLearningCatalog(state.db, userId)).every((c) => c.reviewMode),
  ).toBe(true);
  vi.stubEnv("LEARNING_REVIEW_MODE", "false");
  expect(
    (await getLearningCatalog(state.db, userId)).every((c) => !c.reviewMode),
  ).toBe(true);
  await expect(startLesson(userId, firstId)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: expect.stringContaining("Kurszugang"),
  });
  await state.db.course.update({
    where: { id: courseId },
    data: { access: "FREE" },
  });
  await expect(startLesson(userId, lastId)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: expect.stringContaining("vorherigen"),
  });
  await expect(startLesson(userId, firstId)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: expect.stringContaining("Tageslimit"),
  });
  await state.db.attempt.deleteMany({ where: { userId } });
  await expect(startLesson(userId, firstId)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: expect.stringContaining("Herz"),
  });
  vi.stubEnv("DISABLE_LEARNING_LIMITS", "true");
  await expect(startLesson(userId, lastId)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: expect.stringContaining("vorherigen"),
  });
});

it("still protects sign-in, unpublished content, session ownership and incomplete attempts", async () => {
  const anonymous = appRouter.createCaller({ db: state.db, session: null });
  await expect(anonymous.learning.catalog()).rejects.toMatchObject({
    code: "UNAUTHORIZED",
  });
  await expect(anonymous.learning.lesson({ id: lastId })).rejects.toMatchObject(
    { code: "UNAUTHORIZED" },
  );
  await expect(requireLesson(state.db, userId, draftId)).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  await expect(requireLesson(state.db, userId, hiddenId)).rejects.toMatchObject(
    { code: "NOT_FOUND" },
  );
  const attempt = await startLesson(userId, lastId);
  const question = await state.db.question.findFirstOrThrow({
    where: { lessonId: lastId },
    include: { options: true },
  });
  await expect(
    submitAnswer(otherId, attempt.id, question.id, question.options[0].id),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(finishLesson(userId, attempt.id)).rejects.toMatchObject({
    code: "BAD_REQUEST",
  });
});
