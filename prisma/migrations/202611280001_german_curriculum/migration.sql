-- Additive migration: existing content, answers and user progress are retained.
ALTER TABLE "Lesson" ADD COLUMN IF NOT EXISTS "sourceKey" TEXT;
ALTER TABLE "Lesson" ADD COLUMN IF NOT EXISTS "sourceHash" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Lesson_sourceKey_key" ON "Lesson"("sourceKey");
ALTER TABLE "LessonBlock" ADD COLUMN IF NOT EXISTS "stepPosition" INTEGER;
ALTER TABLE "Question" ADD COLUMN IF NOT EXISTS "stepPosition" INTEGER;
ALTER TABLE "Question" ADD COLUMN IF NOT EXISTS "content" TEXT;
ALTER TABLE "Question" ADD COLUMN IF NOT EXISTS "explanationContent" TEXT;
ALTER TABLE "Question" ADD COLUMN IF NOT EXISTS "letterBank" TEXT;
ALTER TABLE "AnswerOption" ADD COLUMN IF NOT EXISTS "content" TEXT;
CREATE TABLE IF NOT EXISTS "LessonReference" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "position" INTEGER NOT NULL,
    "sourceId" TEXT,
    "title" TEXT NOT NULL,
    "citation" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "locator" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT 'textbook',
    "reviewNote" TEXT NOT NULL DEFAULT '',
    "lessonId" TEXT NOT NULL REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "blockId" TEXT REFERENCES "LessonBlock"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "LessonReference_lessonId_position_idx" ON "LessonReference"("lessonId", "position");
CREATE INDEX IF NOT EXISTS "LessonReference_blockId_idx" ON "LessonReference"("blockId");
