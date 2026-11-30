import { beforeAll, beforeEach, afterAll, expect, it, vi } from "vitest";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { PrismaClient, type Prisma } from "@prisma/client";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { hash, type GermanPlan } from "../prisma/german/plan";
import { importGermanPlan } from "../prisma/german/importer";
import { createImportDatabaseRunner } from "../prisma/german/database-retry";

let engine: PGlite, db: PrismaClient;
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
    assets: new Map(),
    summary: {
      specialties: 1,
      chapters: 1,
      lessons: 3,
      blocks: 3,
      questions: 3,
      letterQuestions: 0,
      references: 3,
      images: 0,
    },
    topics: [
      {
        key: "retry-fixture",
        title: "Retry fixture",
        slug: "retry-fixture",
        chapters: [
          {
            id: "retry-chapter",
            title: "Chapter",
            position: 1,
            lessons: [1, 2, 3].map((n) => ({
              id: `retry-lesson-${n}`,
              slug: `retry-lesson-${n}`,
              sourceKey: `retry:${n}`,
              sourceHash: hash(String(n)),
              chapterId: "retry-chapter",
              title: `Lesson ${n}`,
              position: n,
              assets: [],
              blocks: [
                {
                  id: `retry-block-${n}`,
                  position: 1,
                  stepPosition: 1,
                  kind: "RICH_CONTENT",
                  text: "[]",
                },
              ],
              questions: [
                {
                  id: `retry-question-${n}`,
                  position: 1,
                  stepPosition: 2,
                  kind: "SINGLE_CHOICE" as const,
                  prompt: "Question",
                  content: "[]",
                  explanation: "Explanation",
                  explanationContent: null,
                  letterBank: null,
                  options: [true, false].map((isCorrect, position) => ({
                    id: `retry-option-${n}-${position}`,
                    position: position + 1,
                    text: "Option",
                    content: null,
                    isCorrect,
                  })),
                },
              ],
              references: [
                {
                  id: `retry-reference-${n}`,
                  position: 1,
                  sourceId: "book",
                  title: "Book",
                  citation: "Citation",
                  url: "https://publisher.example/book",
                  locator: "Chapter 1",
                  kind: "textbook",
                  reviewNote: "Fixture",
                  blockId: `retry-block-${n}`,
                },
              ],
            })),
          },
        ],
      },
    ],
  };
}
const upload = vi.fn(async () => {
  throw new Error("No image uploads expected");
});

async function checkComplete() {
  expect(await db.lesson.count()).toBe(3);
  expect(await db.lessonBlock.count()).toBe(3);
  expect(await db.question.count()).toBe(3);
  expect(await db.answerOption.count()).toBe(6);
  expect(await db.lessonReference.count()).toBe(3);
  expect(
    await db.auditLog.count({ where: { action: "GERMAN_CURRICULUM_IMPORT" } }),
  ).toBe(3);
  expect(upload).not.toHaveBeenCalled();
}

it.each(["during-transaction", "lost-commit-reply"] as const)(
  "resumes safely after %s without duplicate children or audit entries",
  async (mode) => {
    const transaction = db.$transaction.bind(db),
      disconnected = vi.fn(async () => {});
    let connections = 0,
      transactionCalls = 0,
      injected = false;
    const log = vi.fn();
    const database = createImportDatabaseRunner(
      () => {
        connections++;
        // Fresh logical clients share the local SQL engine. A real CLI reconnect
        // creates a new PrismaPg pool; unit tests separately assert client identity.
        return new Proxy(db, {
          get(target, key) {
            if (key === "$disconnect") return disconnected;
            if (key === "$transaction")
              return async <T>(
                callback: (tx: Prisma.TransactionClient) => Promise<T>,
                options: { timeout: number },
              ) => {
                transactionCalls++;
                const failHere = transactionCalls === 2 && !injected;
                const result = await transaction(async (tx) => {
                  if (failHere && mode === "during-transaction") {
                    const proxy = new Proxy(tx, {
                      get(inner, field) {
                        if (field === "lessonBlock")
                          return new Proxy(inner.lessonBlock, {
                            get(delegate, operation) {
                              if (operation === "createMany")
                                return async (
                                  args: Prisma.LessonBlockCreateManyArgs,
                                ) => {
                                  await delegate.createMany(args);
                                  injected = true;
                                  throw Object.assign(
                                    new Error(
                                      "Connection terminated unexpectedly",
                                    ),
                                    { code: "P1017" },
                                  );
                                };
                              return Reflect.get(delegate, operation);
                            },
                          });
                        return Reflect.get(inner, field);
                      },
                    });
                    return callback(proxy);
                  }
                  return callback(tx);
                }, options);
                if (failHere && mode === "lost-commit-reply") {
                  injected = true;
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
      { attempts: 2, wait: async () => {}, log },
    );
    const result = await importGermanPlan(
      database.getClient(),
      fixture(),
      upload,
      {
        publish: true,
        cleanup: false,
        run: database.run,
        transactionTimeoutMs: 120000,
      },
    );
    expect(result).toMatchObject(
      mode === "during-transaction"
        ? { created: 3, skipped: 0 }
        : { created: 2, skipped: 1 },
    );
    expect(injected).toBe(true);
    expect(connections).toBe(2);
    expect(transactionCalls).toBe(4);
    expect(log.mock.calls[0][0]).toContain('"lessonId":"retry-lesson-2"');
    expect(log.mock.calls[0][0]).toContain('"completed":1');
    await checkComplete();
    await database.close();
    expect(disconnected).toHaveBeenCalledTimes(2);
  },
);

it("stops on a real constraint error, then preserves a committed lesson, admin edits and learner progress on rerun", async () => {
  const broken = fixture();
  broken.topics[0].chapters[0].lessons[1].questions[0].options[0].id =
    "retry-option-1-0";
  const wait = vi.fn(async () => {}),
    factory = vi.fn(
      () =>
        new Proxy(db, {
          get(target, key) {
            return key === "$disconnect"
              ? async () => {}
              : Reflect.get(target, key);
          },
        }),
    );
  const database = createImportDatabaseRunner(factory, { wait });
  await expect(
    importGermanPlan(database.getClient(), broken, upload, {
      publish: true,
      cleanup: false,
      run: database.run,
    }),
  ).rejects.toMatchObject({
    diagnostic: {
      code: "P2002",
      stage: "import-lesson",
      lessonId: "retry-lesson-2",
      completed: 1,
      retryable: false,
    },
  });
  expect(factory).toHaveBeenCalledOnce();
  expect(wait).not.toHaveBeenCalled();
  expect(await db.lesson.count()).toBe(1);
  expect(await db.lessonBlock.count()).toBe(1);
  await db.lesson.update({
    where: { id: "retry-lesson-1" },
    data: { title: "Administrator edit" },
  });
  const user = await db.user.create({ data: { email: "retry@example.com" } });
  await db.lessonProgress.create({
    data: { userId: user.id, lessonId: "retry-lesson-1", bestScore: 100 },
  });
  await database.close();
  const resumed = createImportDatabaseRunner(factory, { wait });
  const result = await importGermanPlan(
    resumed.getClient(),
    fixture(),
    upload,
    { publish: true, cleanup: false, run: resumed.run },
  );
  expect(result).toMatchObject({ created: 2, skipped: 1 });
  expect(
    (await db.lesson.findUniqueOrThrow({ where: { id: "retry-lesson-1" } }))
      .title,
  ).toBe("Administrator edit");
  expect((await db.lessonProgress.findFirstOrThrow()).bestScore).toBe(100);
  await checkComplete();
  await resumed.close();
});
