import { beforeAll, afterAll, expect, it, vi } from "vitest";
import {
  mkdtemp,
  mkdir,
  writeFile,
  rm,
  readFile,
  readdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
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
vi.mock("@/server/auth", () => ({
  auth: async () => null,
  verifiedAuth: async () => null,
}));
vi.mock("@/server/panel/session", () => ({
  panelIdentity: async () => ({ actorId: null, mode: "test" }),
}));
vi.mock("@/server/rate-limit", () => ({ limit: async () => true }));
import {
  GERMAN_TOPICS,
  planGermanImport,
  type GermanPlan,
} from "../prisma/german/plan";
import { importGermanPlan } from "../prisma/german/importer";
import { verifyGermanCurriculum } from "../prisma/german/verify";
import { seedDatabase } from "../prisma/seed-data";
import { importLearningPaths } from "../prisma/import-learning-paths";
import { saveRecord, listRecords } from "@/server/panel/service";
import { assertPublishable } from "@/server/panel/content-integrity";
import { appRouter } from "@/server/routers";
let folder: string, engine: PGlite, plan: GermanPlan;
const text = (value: string) => [
  { tag: "p", children: [{ tag: "text", text: value }] },
];
beforeAll(async () => {
  process.env.AUTH_SECRET =
    "test-german-curriculum-secret-with-at-least-32-characters";
  process.env.DISABLE_LEARNING_LIMITS = "true";
  folder = await mkdtemp(join(tmpdir(), "dentora-german-"));
  const references = [],
    pages = [];
  for (const [index, topic] of GERMAN_TOPICS.entries()) {
    const base = join(
      folder,
      "deutsch traslate",
      `output-${topic}`,
      `specialty-${index}`,
    );
    await mkdir(join(base, "lessons", "1"), { recursive: true });
    await mkdir(join(base, "assets"), { recursive: true });
    await writeFile(join(base, "assets", "figure.webp"), "local-image-fixture");
    const lesson = {
      id: "1",
      title: `Deutsche Lektion ${index}`,
      specialtyKey: String(index),
      specialtyName: `Fachgebiet ${index}`,
      chapterId: "10",
      chapterTitle: "Grundlagen",
      chapterPosition: 1,
      lessonPosition: 1,
      steps: [
        {
          id: "q1",
          kind: "question",
          position: 1,
          questionType: "single-choice",
          prompt: "Welche Antwort stimmt?",
          content: text("Welche Antwort stimmt?"),
          options: [
            {
              key: "first",
              position: 1,
              text: "Falsch",
              content: text("Falsch"),
            },
            {
              key: "second",
              position: 2,
              text: "Richtig",
              content: text("Richtig"),
            },
          ],
          answer: {
            status: "observed-single-key",
            correctOptionTexts: ["Richtig"],
            correctOptionKeys: ["first"],
            explanation: "Richtig ist korrekt.",
            content: text("Richtig ist korrekt."),
          },
        },
        ...(index === 1
          ? []
          : [
              {
                id: "t1",
                kind: "theory",
                position: 2,
                questionType: "unknown",
                content: [
                  ...text("Lerntext nach einer Frage"),
                  {
                    tag: "img",
                    assetPath: "assets/figure.webp",
                    src: "https://source.example/figure.webp",
                    alt: "Abbildung",
                  },
                ],
                options: [],
              },
            ]),
        {
          id: "q2",
          kind: "question",
          position: 3,
          questionType: "letter-order",
          prompt: "Welche Begriffe ergeben die Buchstaben?",
          content: text("Welche Begriffe ergeben die Buchstaben?"),
          options: [],
          jumble: {
            tiles: Array.from("WortZwei")
              .reverse()
              .map((character, i) => ({ text: character, position: i + 1 })),
          },
          answer: {
            status: "observed-text",
            correctText: "Zwei Wort",
            explanation: "Die Begriffe passen.",
            content: text("Die Begriffe passen."),
          },
        },
      ],
    };
    await writeFile(
      join(base, "lessons", "1", "lesson.json"),
      JSON.stringify(lesson),
    );
    references.push({
      specialty_key: String(index),
      lesson_id: "1",
      academic_references: [
        {
          source_id: "book",
          chapters: [2],
          citation_de: "Autor. Fachbuch. Kapitel 2",
          url: "https://publisher.example/book",
        },
      ],
      official_context_references: [],
    });
    if (index !== 1)
      pages.push({
        specialty_key: String(index),
        lesson_id: "1",
        step_position: 2,
        academic_references: [{ source_id: "book", chapters: [2] }],
        official_context_references: [],
      });
  }
  const root = join(folder, "quelle", "dentora-quellen-v2");
  await mkdir(root, { recursive: true });
  await writeFile(
    join(root, "academic-sources.json"),
    JSON.stringify({
      sources: [
        {
          id: "book",
          title: "Fachbuch",
          url: "https://publisher.example/book",
          type: "textbook",
          public_eligible: true,
        },
      ],
    }),
  );
  await writeFile(
    join(root, "lesson-references-v2.json"),
    JSON.stringify(references),
  );
  await writeFile(join(root, "page-references-v2.json"), JSON.stringify(pages));
  plan = await planGermanImport(folder);
  engine = new PGlite();
  for (const migration of (await readdir("prisma/migrations"))
    .filter((name) => /^\d/.test(name))
    .sort())
    await engine.exec(
      await readFile(
        join("prisma/migrations", migration, "migration.sql"),
        "utf8",
      ),
    );
  state.db = new PrismaClient({ adapter: new PrismaPGlite(engine) });
  await seedDatabase(state.db);
  await importLearningPaths((operation) => operation(state.db));
});
afterAll(async () => {
  delete process.env.DISABLE_LEARNING_LIMITS;
  await state.db?.$disconnect();
  await engine?.close();
  await rm(folder, { recursive: true, force: true });
});

it("plans all 14 topics, verifies translated choice content and keeps multi-word letter banks", () => {
  expect(plan.summary).toMatchObject({
    specialties: 14,
    chapters: 14,
    lessons: 14,
    blocks: 13,
    questions: 28,
    letterQuestions: 14,
    references: 14,
    images: 1,
  });
  expect(
    plan.topics[0].chapters[0].lessons[0].questions[0].options.map(
      (option) => option.isCorrect,
    ),
  ).toEqual([false, true]);
});
it("does not create database records when media transfer fails", async () => {
  await expect(
    importGermanPlan(
      state.db,
      plan,
      async () => {
        throw new Error("Transfer interrupted");
      },
      { publish: true, cleanup: true },
    ),
  ).rejects.toThrow("Transfer interrupted");
  expect(
    await state.db.lesson.count({ where: { sourceKey: { not: null } } }),
  ).toBe(0);
});
it("rolls back a partial lesson, resumes and preserves earlier user history", async () => {
  const user = await state.db.user.create({
    data: { email: "history@example.com" },
  });
  const oldLesson = await state.db.lesson.findFirstOrThrow({
    where: { slug: "willkommen" },
  });
  await state.db.lessonProgress.create({
    data: { userId: user.id, lessonId: oldLesson.id, bestScore: 100 },
  });
  const countBefore = await state.db.lesson.count();
  const transaction = state.db.$transaction.bind(state.db);
  let fail = true;
  const broken = new Proxy(state.db, {
    get(target, key) {
      if (key === "$transaction")
        return async (
          callback: (tx: unknown) => Promise<unknown>,
          options: object,
        ) =>
          transaction(
            async (tx) =>
              callback(
                new Proxy(tx, {
                  get(client, property) {
                    if (property === "question" && fail)
                      return {
                        ...client.question,
                        createMany: async () => {
                          fail = false;
                          throw new Error("Interrupted after block insertion");
                        },
                      };
                    return Reflect.get(client, property);
                  },
                }),
              ),
            options,
          );
      const value = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  await expect(
    importGermanPlan(
      broken,
      plan,
      async () => "https://storage.example/coursepics/pic.webp",
      { publish: true, cleanup: true },
    ),
  ).rejects.toThrow("Interrupted");
  expect(await state.db.lesson.count()).toBe(countBefore);
  const result = await importGermanPlan(
    state.db,
    plan,
    async () => "https://storage.example/coursepics/pic.webp",
    { publish: true, cleanup: true },
  );
  expect(result).toMatchObject({
    created: 14,
    skipped: 0,
    uploadedImages: 1,
    additionalSpecialties: 0,
  });
  expect(await state.db.specialty.count()).toBe(14);
  expect(await state.db.course.count({ where: { status: "PUBLISHED" } })).toBe(
    14,
  );
  expect(
    await state.db.lessonProgress.count({ where: { userId: user.id } }),
  ).toBe(1);
  const block = await state.db.lessonBlock.findFirstOrThrow({
    where: { lessonId: plan.topics[0].chapters[0].lessons[0].id },
  });
  expect(block.text).toContain("https://storage.example/coursepics/pic.webp");
  expect(block.text).not.toContain("source.example");
  const source = await state.db.lessonReference.findFirstOrThrow({
    where: { blockId: block.id },
  });
  expect(source.url).toBe("https://publisher.example/book");
  expect(source.reviewNote).toContain("themenbezogen");
});
it("keeps panel edits and avoids duplicate lessons, sources and images on reimport or seed", async () => {
  const lesson = plan.topics[0].chapters[0].lessons[0];
  const row = (await listRecords("Lesson", 0, lesson.slug)).rows[0];
  await saveRecord(
    "Lesson",
    row.key,
    { title: "Von der Redaktion geändert" },
    null,
  );
  const before = await Promise.all([
    state.db.lesson.count(),
    state.db.question.count(),
    state.db.answerOption.count(),
    state.db.lessonReference.count(),
  ]);
  const upload = vi.fn();
  const result = await importGermanPlan(state.db, plan, upload, {
    publish: true,
    cleanup: true,
  });
  expect(result).toMatchObject({ created: 0, skipped: 14, uploadedImages: 0 });
  expect(upload).not.toHaveBeenCalled();
  await seedDatabase(state.db);
  await importLearningPaths((operation) => operation(state.db));
  expect(
    await Promise.all([
      state.db.lesson.count(),
      state.db.question.count(),
      state.db.answerOption.count(),
      state.db.lessonReference.count(),
    ]),
  ).toEqual(before);
  expect(
    (await state.db.lesson.findUniqueOrThrow({ where: { id: lesson.id } }))
      .title,
  ).toBe("Von der Redaktion geändert");
  expect(await state.db.specialty.count()).toBe(14);
});
it("serves sources and source step order through the real API without sending answer keys", async () => {
  const user = await state.db.user.create({
    data: { email: "learner@example.com" },
  });
  const caller = appRouter.createCaller({
    db: state.db,
    session: { user: { id: user.id }, expires: "2099-01-01" },
  });
  const lesson = plan.topics[0].chapters[0].lessons[0];
  const apiLesson = await caller.learning.lesson({ id: lesson.id });
  expect(apiLesson.references[0].blockId).toBe(apiLesson.blocks[0].id);
  expect(apiLesson.questions[0].options[0]).not.toHaveProperty("isCorrect");
  expect(apiLesson.questions[1].options).toEqual([]);
  expect(apiLesson.questions[1]).not.toHaveProperty("letterBank");
  expect(apiLesson.questions[1].letters?.join("")).toBe("iewZtroW");
  const attempt = await caller.learning.start({ lessonId: lesson.id });
  await expect(
    caller.learning.answer({
      attemptId: attempt.id,
      questionId: apiLesson.questions[0].id,
      optionId: apiLesson.questions[0].options[0].id,
    }),
  ).resolves.toMatchObject({ correct: false });
  await expect(
    caller.learning.answer({
      attemptId: attempt.id,
      questionId: apiLesson.questions[1].id,
      submittedText: "ZweiWort",
    }),
  ).resolves.toMatchObject({ correct: true });
});
it("accepts letter questions and question-only lessons for publication", async () => {
  for (const topic of plan.topics)
    await expect(
      assertPublishable(state.db, topic.chapters[0].lessons[0].id),
    ).resolves.toBeUndefined();
});
it("updates the rendered prompt and source URL through ordinary panel records", async () => {
  const lesson = plan.topics[0].chapters[0].lessons[0];
  const question = (await listRecords("Question", 0, lesson.questions[0].id))
    .rows[0];
  await saveRecord(
    "Question",
    question.key,
    { prompt: "Neue Frage aus dem Panel" },
    null,
  );
  const updated = await state.db.question.findUniqueOrThrow({
    where: { id: lesson.questions[0].id },
  });
  expect(updated.prompt).toBe("Neue Frage aus dem Panel");
  expect(updated.content).toBeNull();
  const reference = (await listRecords("LessonReference", 0, lesson.id))
    .rows[0];
  await saveRecord(
    "LessonReference",
    reference.key,
    { url: "https://publisher.example/revised-book" },
    null,
  );
  expect(
    (
      await state.db.lessonReference.findUniqueOrThrow({
        where: { id: String(reference.values.id) },
      })
    ).url,
  ).toBe("https://publisher.example/revised-book");
  const before = await state.db.lesson.findUniqueOrThrow({
    where: { id: lesson.id },
  });
  expect(before.version).toBeGreaterThan(1);
});

it("reads edited lessons and checks preview answers after the entire source folder is removed", async () => {
  await rm(folder, { recursive: true, force: true });
  const checked = await verifyGermanCurriculum(state.db, 14);
  expect(checked).toMatchObject({
    ok: true,
    counts: { courses: 14, lessons: 14, questions: 28 },
  });
  const caller = appRouter.createCaller({ db: state.db, session: null });
  const catalog = await caller.preview.catalog();
  expect(catalog).toHaveLength(14);
  expect(
    catalog.every(
      (course) =>
        course.chapters.flatMap((chapter) => chapter.lessons).length === 1,
    ),
  ).toBe(true);
  const lesson = plan.topics[0].chapters[0].lessons[0];
  const preview = await caller.preview.lesson({ id: lesson.id });
  expect(preview.title).toBe("Von der Redaktion geändert");
  expect(preview.questions[0].prompt).toBe("Neue Frage aus dem Panel");
  expect(preview.references[0].url).toBe(
    "https://publisher.example/revised-book",
  );
  expect(preview.questions[0].options[0]).not.toHaveProperty("isCorrect");
  expect(preview.questions[1].options).toEqual([]);
  expect((await caller.preview.lesson({})).id).toBeTruthy();
  const before = await Promise.all([
    state.db.attempt.count(),
    state.db.attemptAnswer.count(),
    state.db.lessonProgress.count(),
  ]);
  await expect(
    caller.preview.answer({
      lessonId: lesson.id,
      questionId: lesson.questions[0].id,
      optionId: lesson.questions[0].options.find((option) => option.isCorrect)!
        .id,
    }),
  ).resolves.toMatchObject({ correct: true });
  await expect(
    caller.preview.answer({
      lessonId: lesson.id,
      questionId: lesson.questions[0].id,
      optionId: lesson.questions[0].options.find((option) => !option.isCorrect)!
        .id,
    }),
  ).resolves.toMatchObject({ correct: false });
  await expect(
    caller.preview.answer({
      lessonId: lesson.id,
      questionId: lesson.questions[1].id,
      submittedText: "Zwei Wort",
    }),
  ).resolves.toMatchObject({ correct: true });
  expect(
    await Promise.all([
      state.db.attempt.count(),
      state.db.attemptAnswer.count(),
      state.db.lessonProgress.count(),
    ]),
  ).toEqual(before);
  const user = await state.db.user.findUniqueOrThrow({
    where: { email: "learner@example.com" },
  });
  const learner = appRouter.createCaller({
    db: state.db,
    session: { user: { id: user.id }, expires: "2099-01-01" },
  });
  expect(
    (await learner.learning.lesson({ id: lesson.id })).questions[0].prompt,
  ).toBe("Neue Frage aus dem Panel");
});

it("keeps non-preview and unpublished lessons private and detects incomplete imports", async () => {
  const lesson = plan.topics[0].chapters[0].lessons[0];
  const caller = appRouter.createCaller({ db: state.db, session: null });
  await state.db.lesson.update({
    where: { id: lesson.id },
    data: { freePreview: false },
  });
  await expect(caller.preview.lesson({ id: lesson.id })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  await expect(
    caller.preview.answer({
      lessonId: lesson.id,
      questionId: lesson.questions[0].id,
      optionId: lesson.questions[0].options[0].id,
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  expect(
    (await caller.preview.catalog()).flatMap((course) =>
      course.chapters.flatMap((chapter) =>
        chapter.lessons.map((item) => item.id),
      ),
    ),
  ).not.toContain(lesson.id);
  await state.db.lesson.update({
    where: { id: lesson.id },
    data: { freePreview: true, status: "DRAFT" },
  });
  await expect(caller.preview.lesson({ id: lesson.id })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  await state.db.lesson.update({
    where: { id: lesson.id },
    data: { status: "PUBLISHED" },
  });
  await expect(verifyGermanCurriculum(state.db, 15)).resolves.toMatchObject({
    ok: false,
  });
  const question = await state.db.question.findUniqueOrThrow({
    where: { id: lesson.questions[1].id },
  });
  await state.db.question.update({
    where: { id: question.id },
    data: { letterBank: '["X"]' },
  });
  await expect(verifyGermanCurriculum(state.db, 14)).resolves.toMatchObject({
    ok: false,
    invalidQuestions: [question.id],
  });
  await state.db.question.update({
    where: { id: question.id },
    data: { letterBank: question.letterBank },
  });
  const later = await state.db.lesson.create({
    data: {
      slug: `${lesson.slug}-later-preview`,
      title: "Later preview fixture",
      chapterId: (
        await state.db.lesson.findUniqueOrThrow({ where: { id: lesson.id } })
      ).chapterId,
      position: 2,
      status: "PUBLISHED",
      freePreview: true,
    },
  });
  await expect(caller.preview.lesson({ id: later.id })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  await state.db.lesson.delete({ where: { id: later.id } });
});
