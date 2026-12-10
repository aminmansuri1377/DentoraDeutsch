-- Additive and non-destructive: site visibility is separate from ContentStatus.
-- Existing rows stay visible, so nothing disappears after the deploy.
ALTER TABLE "Specialty" ADD COLUMN "isVisible" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Lesson" ADD COLUMN "isVisible" BOOLEAN NOT NULL DEFAULT true;
