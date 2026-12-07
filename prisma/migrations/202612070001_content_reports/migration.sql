-- Additive migration: learner content problem reports. The social "Report" table is untouched.
CREATE TYPE "ContentReportTarget" AS ENUM ('LESSON_BLOCK', 'QUESTION', 'LESSON_GENERAL');
CREATE TYPE "ContentReportStatus" AS ENUM ('OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED');

CREATE TABLE "ContentReport" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "targetType" "ContentReportTarget" NOT NULL,
    "lessonBlockId" TEXT,
    "questionId" TEXT,
    "stepPosition" INTEGER,
    "lessonVersion" INTEGER NOT NULL,
    "pagePath" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "screenshotPath" TEXT,
    "status" "ContentReportStatus" NOT NULL DEFAULT 'OPEN',
    "adminNote" TEXT,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentReport_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ContentReport_status_createdAt_idx" ON "ContentReport"("status", "createdAt");
CREATE INDEX "ContentReport_lessonId_idx" ON "ContentReport"("lessonId");
CREATE INDEX "ContentReport_userId_idx" ON "ContentReport"("userId");

ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_lessonBlockId_fkey" FOREIGN KEY ("lessonBlockId") REFERENCES "LessonBlock"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Targeted content is mutually exclusive. A deleted target (ON DELETE SET NULL)
-- intentionally leaves targetType pointing at the kind of content that is gone.
ALTER TABLE "ContentReport" ADD CONSTRAINT "content_report_single_target" CHECK (
  ("targetType" = 'LESSON_GENERAL' AND "lessonBlockId" IS NULL AND "questionId" IS NULL)
  OR ("targetType" = 'LESSON_BLOCK' AND "questionId" IS NULL)
  OR ("targetType" = 'QUESTION' AND "lessonBlockId" IS NULL)
);
ALTER TABLE "ContentReport" ADD CONSTRAINT "content_report_message_length" CHECK (char_length("message") BETWEEN 10 AND 2000);
ALTER TABLE "ContentReport" ADD CONSTRAINT "content_report_note_length" CHECK ("adminNote" IS NULL OR char_length("adminNote") <= 2000);

-- Defense in depth: the Data API receives no access; Prisma uses the server-only role.
DO $$ BEGIN
  EXECUTE 'ALTER TABLE public."ContentReport" ENABLE ROW LEVEL SECURITY';
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE 'REVOKE ALL ON TABLE public."ContentReport" FROM anon'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE 'REVOKE ALL ON TABLE public."ContentReport" FROM authenticated'; END IF;
END $$;
