import { beforeAll, beforeEach, afterAll, expect, it, vi } from "vitest";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { Prisma, PrismaClient } from "@prisma/client";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { hash, type GermanPlan } from "../prisma/german/plan";
import { importGermanPlan } from "../prisma/german/importer";
import { writeLessonStatement } from "../prisma/german/lesson-statement";
import { createImportDatabaseRunner } from "../prisma/german/database-retry";

let engine: PGlite, db: PrismaClient;
const image =
  "https://storage.example/storage/v1/object/public/coursepics/curriculum/fixture.webp";
const rich = JSON.stringify([
  { tag: "img", src: "asset:fixture", alt: "Zahn" },
]);
const urls = new Map([["fixture", image]]);
const options = { publish: true, cleanup: false };
beforeAll(async () => {
  engine = new PGlite();
  for (const name of (await readdir("prisma/migrations"))
    .filter((name) => /^\d/.test(name))
    .sort())
    await engine.exec(
      await readFile(join("prisma/migrations", name, "migration.sql"), "utf8"),
    );
  db = new PrismaClient({ adapter: new PrismaPGlite(engine) });
});
beforeEach(async () => {
  await engine.exec('TRUNCATE "Specialty", "User", "AuditLog" CASCADE;');
});
afterAll(async () => {
  await db?.$disconnect();
  await engine?.close();
});

function fixture(): GermanPlan {
  return {
    assets: new Map([["fixture", { digest: "fixture", svg: "unused" }]]),
    summary: {
      specialties: 1,
      chapters: 1,
      lessons: 2,
      blocks: 2,
      questions: 2,
      letterQuestions: 1,
      references: 2,
      images: 1,
    },
    topics: [
      {
        key: "atomic",
        title: "Atomic fixture",
        slug: "german-atomic",
        chapters: [
          {
            id: "atomic-chapter",
            title: "Chapter",
            position: 1,
            lessons: [1, 2].map((n) => ({
              id: `atomic-lesson-${n}`,
              slug: `atomic-lesson-${n}`,
              sourceKey: `atomic:${n}`,
              sourceHash: hash(String(n)),
              chapterId: "atomic-chapter",
              title: `Lesson ${n}`,
              position: n,
              assets: ["fixture"],
              blocks: [
                {
                  id: `atomic-block-${n}`,
                  position: 1,
                  stepPosition: 1,
                  kind: "RICH_CONTENT",
                  text: rich,
                },
              ],
              questions: [
                {
                  id: `atomic-question-${n}`,
                  position: 1,
                  stepPosition: 2,
                  kind:
                    n === 1
                      ? ("SINGLE_CHOICE" as const)
                      : ("LETTER_ORDER" as const),
                  prompt:
                    "O'Brien: ÄÖß 🦷 \\ path; '); DROP TABLE public.\"Lesson\"; --",
                  content: rich,
                  explanation: "Erklärung",
                  explanationContent: rich,
                  letterBank: n === 2 ? '["R","o","o","t"]' : null,
                  options: [true, false]
                    .slice(0, n === 2 ? 1 : 2)
                    .map((isCorrect, position) => ({
                      id: `atomic-option-${n}-${position}`,
                      position: position + 1,
                      text: isCorrect ? "Root" : "Wrong",
                      content: rich,
                      isCorrect,
                    })),
                },
              ],
              references: [
                {
                  id: `atomic-reference-${n}`,
                  position: 1,
                  sourceId: "book",
                  title: "Book",
                  citation: "Citation",
                  url: "https://publisher.example/book",
                  locator: "Chapter 1",
                  kind: "textbook",
                  reviewNote: "Fixture",
                  blockId: n === 1 ? `atomic-block-${n}` : null,
                },
              ],
            })),
          },
        ],
      },
    ],
  };
}

const resolveImage = async () => image;
async function contents() {
  return db.lesson.findMany({
    orderBy: { id: "asc" },
    include: {
      blocks: { orderBy: { id: "asc" } },
      references: { orderBy: { id: "asc" } },
      questions: {
        orderBy: { id: "asc" },
        include: { options: { orderBy: { id: "asc" } } },
      },
    },
  });
}
async function expectCounts(lessons: number) {
  expect(await db.lesson.count()).toBe(lessons);
  expect(await db.lessonBlock.count()).toBe(lessons);
  expect(await db.question.count()).toBe(lessons);
  expect(await db.lessonReference.count()).toBe(lessons);
  expect(await db.auditLog.count()).toBe(lessons);
}

it("produces the same complete database content as the legacy importer using one bound query per lesson", async () => {
  const plan = fixture();
  await importGermanPlan(db, plan, resolveImage, options);
  const expected = await contents();
  await engine.exec('TRUNCATE "Specialty", "AuditLog" CASCADE;');
  const http = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    throw new Error("No HTTP uploads allowed");
  });
  const query = db.$queryRaw.bind(db),
    calls: Prisma.Sql[] = [];
  const single = new Proxy(db, {
    get(target, key) {
      if (key === "$transaction")
        return () => {
          throw new Error("No interactive transaction for lessons");
        };
      if (key === "$queryRaw")
        return async (sql: Prisma.Sql) => {
          calls.push(sql);
          return query(sql);
        };
      return Reflect.get(target, key);
    },
  });
  try {
    const result = await importGermanPlan(single, plan, resolveImage, {
      ...options,
      writeLesson: writeLessonStatement,
    });
    expect(result).toMatchObject({ created: 2, skipped: 0 });
    expect(await contents()).toEqual(expected);
    expect(calls).toHaveLength(2);
    for (const sql of calls) {
      expect(sql.values).toHaveLength(1);
      expect(sql.sql).not.toContain("O'Brien");
      expect(sql.sql).not.toContain("BEGIN;");
    }
    expect(http).not.toHaveBeenCalled();
    await expectCounts(2);
  } finally {
    http.mockRestore();
  }
});

it("rolls back every child and the audit when a reference fails, then leaves the connection usable", async () => {
  const plan = fixture(),
    lesson = plan.topics[0].chapters[0].lessons[0];
  await importGermanPlan(
    db,
    {
      ...plan,
      summary: { ...plan.summary, lessons: 0 },
      topics: plan.topics.map((t) => ({
        ...t,
        chapters: t.chapters.map((c) => ({ ...c, lessons: [] })),
      })),
    },
    resolveImage,
    options,
  );
  const broken = structuredClone(lesson);
  broken.references[0].blockId = "missing-block";
  await expect(
    writeLessonStatement(db, broken, urls, true),
  ).rejects.toBeDefined();
  await expectCounts(0);
  expect(await db.answerOption.count()).toBe(0);
  expect(
    (
      await db.$queryRaw<
        { value: string }[]
      >`SELECT current_setting('lock_timeout') AS value`
    )[0].value,
  ).toBe("0");
  expect(await writeLessonStatement(db, lesson, urls, false)).toBe(true);
  expect(
    (await db.lesson.findUniqueOrThrow({ where: { id: lesson.id } })).status,
  ).toBe("DRAFT");
  await expectCounts(1);
});

it("retries a lost commit reply without changing admin edits, learner progress or creating duplicate audit records", async () => {
  const query = db.$queryRaw.bind(db),
    plan = fixture();
  let injected = false,
    clients = 0;
  const database = createImportDatabaseRunner(
    () => {
      clients++;
      return new Proxy(db, {
        get(target, key) {
          if (key === "$disconnect") return async () => {};
          if (key === "$queryRaw")
            return async (sql: Prisma.Sql) => {
              const result = await query(sql);
              if (!injected) {
                injected = true;
                // This update succeeds after the INSERT statement without a client COMMIT.
                await db.lesson.update({
                  where: { id: "atomic-lesson-1" },
                  data: { title: "Edited by administrator" },
                });
                const user = await db.user.create({
                  data: { email: "atomic@example.com" },
                });
                await db.lessonProgress.create({
                  data: {
                    userId: user.id,
                    lessonId: "atomic-lesson-1",
                    bestScore: 100,
                  },
                });
                throw Object.assign(new Error("Commit reply lost"), {
                  code: "P1017",
                });
              }
              return result;
            };
          return Reflect.get(target, key);
        },
      });
    },
    { attempts: 2, wait: async () => {} },
  );
  const result = await importGermanPlan(
    database.getClient(),
    plan,
    resolveImage,
    { ...options, run: database.run, writeLesson: writeLessonStatement },
  );
  expect(result).toMatchObject({ created: 1, skipped: 1 });
  expect(clients).toBe(2);
  await expectCounts(2);
  expect(
    (await db.lesson.findUniqueOrThrow({ where: { id: "atomic-lesson-1" } }))
      .title,
  ).toBe("Edited by administrator");
  expect((await db.lessonProgress.findFirstOrThrow()).bestScore).toBe(100);
  const again = await importGermanPlan(
    database.getClient(),
    plan,
    resolveImage,
    { ...options, run: database.run, writeLesson: writeLessonStatement },
  );
  expect(again).toMatchObject({ created: 0, skipped: 2, uploadedImages: 0 });
  await expectCounts(2);
  expect(
    (
      await db.$queryRaw<
        { value: string }[]
      >`SELECT current_setting('lock_timeout') AS value`
    )[0].value,
  ).toBe("0");
  await database.close();
});

it("sets the row lock deadline before inserting and restores it after autocommit", async () => {
  const plan = fixture();
  const empty = {
    ...plan,
    summary: { ...plan.summary, lessons: 0 },
    topics: plan.topics.map((t) => ({
      ...t,
      chapters: t.chapters.map((c) => ({ ...c, lessons: [] })),
    })),
  };
  await importGermanPlan(db, empty, resolveImage, options);
  await engine.exec(`
    CREATE FUNCTION public.assert_import_lock_timeout() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF current_setting('lock_timeout') <> '5s' THEN
        RAISE EXCEPTION 'Import lock deadline missing';
      END IF;
      RETURN NEW;
    END;
    $$;
    CREATE TRIGGER assert_import_lock_timeout BEFORE INSERT ON public."Lesson"
    FOR EACH ROW EXECUTE FUNCTION public.assert_import_lock_timeout();
  `);
  try {
    expect(
      await writeLessonStatement(
        db,
        plan.topics[0].chapters[0].lessons[0],
        urls,
        true,
      ),
    ).toBe(true);
    expect(
      (
        await db.$queryRaw<
          { value: string }[]
        >`SELECT current_setting('lock_timeout') AS value`
      )[0].value,
    ).toBe("0");
  } finally {
    await engine.exec(
      'DROP TRIGGER assert_import_lock_timeout ON public."Lesson"; DROP FUNCTION public.assert_import_lock_timeout();',
    );
  }
});
