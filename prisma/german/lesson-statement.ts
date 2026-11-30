import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { resolveAssetUrls, type PlannedLesson } from "./plan";

export type LessonWriter = (
  db: PrismaClient,
  lesson: PlannedLesson,
  urls: Map<string, string>,
  publish: boolean,
) => Promise<boolean>;

/** One parameterized PostgreSQL statement, including all children and audit.
 * Autocommit releases its locks without waiting for a separate client COMMIT.
 * ON CONFLICT(sourceKey) also makes a retry after a lost reply safe.
 */
export const writeLessonStatement: LessonWriter = async (
  db,
  lesson,
  urls,
  publish,
) => {
  const data = JSON.stringify({
    lesson: {
      id: lesson.id,
      slug: lesson.slug,
      sourceKey: lesson.sourceKey,
      sourceHash: lesson.sourceHash,
      title: lesson.title,
      chapterId: lesson.chapterId,
      position: lesson.position,
      status: publish ? "PUBLISHED" : "DRAFT",
      estimatedMinutes: Math.min(
        60,
        Math.max(
          3,
          Math.ceil(
            (lesson.blocks.length * 60 + lesson.questions.length * 30) / 60,
          ),
        ),
      ),
    },
    blocks: lesson.blocks.map((block) => ({
      ...block,
      text: resolveAssetUrls(block.text, urls),
    })),
    questions: lesson.questions.map(({ options: _options, ...question }) => ({
      ...question,
      content: resolveAssetUrls(question.content, urls),
      explanationContent: resolveAssetUrls(question.explanationContent, urls),
    })),
    options: lesson.questions.flatMap((question) =>
      question.options.map((option) => ({
        ...option,
        questionId: question.id,
        content: resolveAssetUrls(option.content, urls),
      })),
    ),
    references: lesson.references,
    auditId: randomUUID(),
  });
  const rows = await db.$queryRaw<{ imported: boolean }[]>(Prisma.sql`
    WITH limits AS MATERIALIZED (
      SELECT set_config('lock_timeout', '5000', true) AS applied
    ), payload AS MATERIALIZED (
      SELECT ${data}::jsonb AS data FROM limits WHERE applied IS NOT NULL
    ), inserted_lesson AS (
      INSERT INTO public."Lesson" (
        "id", "slug", "sourceKey", "sourceHash", "title", "chapterId",
        "position", "status", "freePreview", "estimatedMinutes"
      )
      SELECT l.id, l.slug, l."sourceKey", l."sourceHash", l.title, l."chapterId",
        l.position, l.status::public."ContentStatus", true, l."estimatedMinutes"
      FROM payload AS p
      CROSS JOIN LATERAL jsonb_to_record(p.data->'lesson') AS l(
        id text, slug text, "sourceKey" text, "sourceHash" text, title text,
        "chapterId" text, position integer, status text, "estimatedMinutes" integer
      )
      ON CONFLICT ("sourceKey") DO NOTHING
      RETURNING id
    ), inserted_blocks AS (
      INSERT INTO public."LessonBlock" ("id", "position", "stepPosition", "kind", "text", "lessonId")
      SELECT b.id, b.position, b."stepPosition", b.kind, b.text, l.id
      FROM payload AS p CROSS JOIN inserted_lesson AS l
      CROSS JOIN LATERAL jsonb_to_recordset(p.data->'blocks') AS b(
        id text, position integer, "stepPosition" integer, kind text, text text
      )
      RETURNING id
    ), inserted_questions AS (
      INSERT INTO public."Question" (
        "id", "position", "stepPosition", "kind", "prompt", "content",
        "explanation", "explanationContent", "letterBank", "lessonId"
      )
      SELECT q.id, q.position, q."stepPosition", q.kind::public."QuestionKind",
        q.prompt, q.content, q.explanation, q."explanationContent", q."letterBank", l.id
      FROM payload AS p CROSS JOIN inserted_lesson AS l
      CROSS JOIN LATERAL jsonb_to_recordset(p.data->'questions') AS q(
        id text, position integer, "stepPosition" integer, kind text, prompt text,
        content text, explanation text, "explanationContent" text, "letterBank" text
      )
      RETURNING id
    ), inserted_options AS (
      INSERT INTO public."AnswerOption" ("id", "text", "content", "isCorrect", "position", "questionId")
      SELECT o.id, o.text, o.content, o."isCorrect", o.position, COALESCE(q.id, o."questionId")
      FROM payload AS p CROSS JOIN inserted_lesson AS l
      CROSS JOIN LATERAL jsonb_to_recordset(p.data->'options') AS o(
        id text, text text, content text, "isCorrect" boolean, position integer, "questionId" text
      )
      LEFT JOIN inserted_questions AS q ON q.id = o."questionId"
      RETURNING id
    ), inserted_references AS (
      INSERT INTO public."LessonReference" (
        "id", "position", "sourceId", "title", "citation", "url", "locator",
        "kind", "reviewNote", "lessonId", "blockId"
      )
      SELECT r.id, r.position, r."sourceId", r.title, r.citation, r.url, r.locator,
        r.kind, r."reviewNote", l.id, COALESCE(b.id, r."blockId")
      FROM payload AS p CROSS JOIN inserted_lesson AS l
      CROSS JOIN LATERAL jsonb_to_recordset(p.data->'references') AS r(
        id text, position integer, "sourceId" text, title text, citation text,
        url text, locator text, kind text, "reviewNote" text, "blockId" text
      )
      LEFT JOIN inserted_blocks AS b ON b.id = r."blockId"
      RETURNING id
    ), inserted_audit AS (
      INSERT INTO public."AuditLog" ("id", "action", "entityId")
      SELECT p.data->>'auditId', 'GERMAN_CURRICULUM_IMPORT', l.id
      FROM payload AS p CROSS JOIN inserted_lesson AS l
      RETURNING id
    )
    SELECT EXISTS(SELECT 1 FROM inserted_lesson) AS imported
  `);
  if (rows.length !== 1 || typeof rows[0].imported !== "boolean")
    throw new Error("LESSON_IMPORT_RESULT_INVALID.");
  return rows[0].imported;
};
