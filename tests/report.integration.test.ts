import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { PrismaClient } from "@prisma/client";
const state = vi.hoisted(() => ({
  db: null as unknown as PrismaClient,
  authorized: false,
}));
vi.mock("@/server/db", () => ({
  get db() {
    return state.db;
  },
}));
vi.mock("@/server/auth", () => ({ auth: async () => null }));
vi.mock("@/server/panel/session", () => ({
  panelIdentity: async () =>
    state.authorized ? { actorId: null, mode: "test" } : null,
}));
import { appRouter } from "@/server/routers";

let pg: PGlite,
  otherUserId: string,
  lessonId: string,
  questionId: string,
  foreignBlockId: string,
  questionReportId: string,
  accounts = 0;

function caller(id: string) {
  return appRouter.createCaller({
    db: state.db,
    session: { user: { id }, expires: "2099-01-01" },
  });
}
/** Each learner has their own hourly report allowance. */
async function freshLearner() {
  const id = (
    await state.db.user.create({
      data: { email: `melder-${++accounts}@zahn.test` },
    })
  ).id;
  return { id, api: caller(id) };
}
function panel() {
  return appRouter.createCaller({ db: state.db, session: null });
}

const screenshotId = "0123abcd-0123-4abc-8def-0123456789ab";

beforeAll(async () => {
  process.env.AUTH_SECRET =
    "unit-test-secret-with-more-than-thirty-two-characters";
  process.env.AUTH_URL = "https://zahn.test";
  pg = new PGlite();
  await pg.exec(
    readFileSync(
      "prisma/migrations/202610280001_initial/migration.sql",
      "utf8",
    ) +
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
  await pg.exec(
    readFileSync(
      "prisma/migrations/202612070001_content_reports/migration.sql",
      "utf8",
    ),
  );
  state.db = new PrismaClient({ adapter: new PrismaPGlite(pg) });
  otherUserId = (await state.db.user.create({ data: { email: "zwei@zahn.test" } }))
    .id;
  const specialty = await state.db.specialty.create({
    data: { slug: "zahn", title: "Zahn", description: "Zahn", position: 1 },
  });
  const course = await state.db.course.create({
    data: {
      slug: "kurs",
      title: "Kurs",
      description: "Kurs",
      specialtyId: specialty.id,
      status: "PUBLISHED",
    },
  });
  const chapter = await state.db.chapter.create({
    data: { courseId: course.id, title: "Kapitel", position: 1 },
  });
  const lesson = await state.db.lesson.create({
    data: {
      slug: "lektion-eins",
      title: "Karies",
      chapterId: chapter.id,
      position: 1,
      status: "PUBLISHED",
      version: 3,
    },
  });
  lessonId = lesson.id;
  await state.db.lessonBlock.create({
    data: { lessonId, position: 1, stepPosition: 1, text: "Erster Text" },
  });
  await state.db.lessonBlock.create({
    data: { lessonId, position: 2, stepPosition: 2, text: "Zweiter Text" },
  });
  questionId = (
    await state.db.question.create({
      data: {
        lessonId,
        position: 1,
        stepPosition: 3,
        prompt: "Was ist Karies?",
        explanation: "Weil.",
      },
    })
  ).id;
  const otherLesson = await state.db.lesson.create({
    data: {
      slug: "lektion-zwei",
      title: "Andere",
      chapterId: chapter.id,
      position: 2,
      status: "PUBLISHED",
    },
  });
  foreignBlockId = (
    await state.db.lessonBlock.create({
      data: { lessonId: otherLesson.id, position: 1, text: "Fremd" },
    })
  ).id;
});

afterAll(async () => {
  await state.db.$disconnect();
  await pg.close();
});

it("stores a question report with server-derived version, step and path", async () => {
  const { id, api } = await freshLearner();
  const created = await api.report.create({
    lessonId,
    targetType: "QUESTION",
    questionId,
    message: "Die richtige Antwort ist falsch.",
  });
  questionReportId = created.id;
  expect(created.status).toBe("OPEN");
  const stored = await state.db.contentReport.findUniqueOrThrow({
    where: { id: created.id },
  });
  expect(stored.userId).toBe(id);
  expect(stored.targetType).toBe("QUESTION");
  expect(stored.lessonVersion).toBe(3);
  expect(stored.stepPosition).toBe(3);
  expect(stored.pagePath).toBe(`/lektion/${lessonId}?schritt=3`);
  expect(stored.questionId).toBe(questionId);
  expect(stored.lessonBlockId).toBeNull();
});

it("stores block and general reports with the matching learner path", async () => {
  const { api } = await freshLearner();
  const block = await state.db.lessonBlock.findFirstOrThrow({
    where: { lessonId, position: 2 },
  });
  const blockReport = await api.report.create({
    lessonId,
    targetType: "LESSON_BLOCK",
    lessonBlockId: block.id,
    message: "Der Absatz ist abgeschnitten.",
  });
  const storedBlock = await state.db.contentReport.findUniqueOrThrow({
    where: { id: blockReport.id },
  });
  expect(storedBlock.stepPosition).toBe(2);
  expect(storedBlock.pagePath).toBe(`/lektion/${lessonId}?schritt=2`);
  const general = await api.report.create({
    lessonId,
    targetType: "LESSON_GENERAL",
    message: "Die Lektion lädt sehr langsam.",
  });
  const storedGeneral = await state.db.contentReport.findUniqueOrThrow({
    where: { id: general.id },
  });
  expect(storedGeneral.pagePath).toBe(`/lektion/${lessonId}`);
  expect(storedGeneral.stepPosition).toBeNull();
});

it("rejects targets that do not belong to the lesson or mismatch the type", async () => {
  const { api } = await freshLearner();
  await expect(
    api.report.create({
      lessonId,
      targetType: "LESSON_BLOCK",
      lessonBlockId: foreignBlockId,
      message: "Gehört woanders hin.",
    }),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  await expect(
    api.report.create({
      lessonId,
      targetType: "LESSON_BLOCK",
      questionId,
      message: "Falsche Bezugsart.",
    }),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  await expect(
    api.report.create({
      lessonId,
      targetType: "QUESTION",
      message: "Frage fehlt.",
    }),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
});

it("enforces message limits and screenshot ownership", async () => {
  const { id, api } = await freshLearner();
  await expect(
    api.report.create({
      lessonId,
      targetType: "LESSON_GENERAL",
      message: "zu kurz",
    }),
  ).rejects.toThrow();
  await expect(
    api.report.create({
      lessonId,
      targetType: "LESSON_GENERAL",
      message: "x".repeat(2001),
    }),
  ).rejects.toThrow();
  await expect(
    api.report.create({
      lessonId,
      targetType: "LESSON_GENERAL",
      message: "Fremder Screenshot-Pfad.",
      screenshotPath: `${otherUserId}/${screenshotId}.webp`,
    }),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  await expect(
    api.report.create({
      lessonId,
      targetType: "LESSON_GENERAL",
      message: "Eigener Screenshot.",
      screenshotPath: `${id}/${screenshotId}.webp`,
    }),
  ).resolves.toMatchObject({ status: "OPEN" });
});

it("rejects unauthenticated reports", async () => {
  const anonymous = appRouter.createCaller({ db: state.db, session: null });
  await expect(
    anonymous.report.create({
      lessonId,
      targetType: "LESSON_GENERAL",
      message: "Ohne Anmeldung.",
    }),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
});

it("limits each learner to five reports per hour", async () => {
  const { api } = await freshLearner();
  for (let index = 0; index < 5; index++)
    await api.report.create({
      lessonId,
      targetType: "LESSON_GENERAL",
      message: `Meldung Nummer ${index + 1}.`,
    });
  await expect(
    api.report.create({
      lessonId,
      targetType: "LESSON_GENERAL",
      message: "Meldung Nummer 6.",
    }),
  ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
});

it("requires a panel session for listing, details and status changes", async () => {
  state.authorized = false;
  await expect(
    panel().panel.reports({ page: 0, search: "" }),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  await expect(panel().panel.report({ id: "anything" })).rejects.toMatchObject({
    code: "UNAUTHORIZED",
  });
  await expect(
    panel().panel.updateReport({ id: "anything", status: "RESOLVED" }),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  expect(await state.db.auditLog.count({ where: { entityId: "anything" } })).toBe(
    0,
  );
});

it("lists, deep-links and audits a status change in the panel", async () => {
  state.authorized = true;
  const list = await panel().panel.reports({ page: 0, search: "" });
  expect(list.total).toBeGreaterThan(0);
  expect(list.rows.some((row) => row.id === questionReportId)).toBe(true);
  const detail = await panel().panel.report({ id: questionReportId });
  expect(detail.links.appUrl).toBe(
    `https://zahn.test/lektion/${lessonId}?schritt=3`,
  );
  expect(detail.links.panelTargetPath).toContain("/panel/Question?key=");
  expect(detail.changedSinceReport).toBe(false);
  await panel().panel.updateReport({
    id: questionReportId,
    status: "RESOLVED",
    adminNote: "Antwort korrigiert.",
  });
  const updated = await state.db.contentReport.findUniqueOrThrow({
    where: { id: questionReportId },
  });
  expect(updated.status).toBe("RESOLVED");
  expect(updated.adminNote).toBe("Antwort korrigiert.");
  expect(updated.resolvedAt).toBeTruthy();
  expect(
    await state.db.auditLog.count({
      where: {
        action: "PANEL_CONTENT_REPORT_RESOLVED",
        entityId: questionReportId,
      },
    }),
  ).toBe(1);
  state.authorized = false;
});

it("keeps the report and clears the target when the question is deleted", async () => {
  state.authorized = true;
  const { id } = await freshLearner();
  const target = await state.db.contentReport.create({
    data: {
      userId: id,
      lessonId,
      targetType: "QUESTION",
      questionId,
      stepPosition: 3,
      lessonVersion: 3,
      pagePath: `/lektion/${lessonId}?schritt=3`,
      message: "Wird gleich gelöscht.",
    },
  });
  await state.db.question.delete({ where: { id: questionId } });
  const stored = await state.db.contentReport.findUniqueOrThrow({
    where: { id: target.id },
  });
  expect(stored.questionId).toBeNull();
  const detail = await panel().panel.report({ id: target.id });
  expect(detail.targetDeleted).toBe(true);
  expect(detail.links.panelTargetPath).toBeNull();
  expect(detail.links.panelLessonPath).toContain("/panel/Lesson?key=");
  state.authorized = false;
});
