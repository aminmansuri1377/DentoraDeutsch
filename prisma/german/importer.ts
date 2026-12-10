import type { PrismaClient } from "@prisma/client";
import type { ImportDatabaseOperation } from "./database-retry";
import type { LessonWriter } from "./lesson-statement";
import {
  type GermanPlan,
  type PlannedAsset,
  resolveAssetUrls,
  stableId,
} from "./plan";

type ImportOptions = {
  publish: boolean;
  cleanup: boolean;
  log?: (message: string) => void;
  uploadConcurrency?: number;
  run?: ImportDatabaseOperation;
  transactionTimeoutMs?: number;
  progressEvery?: number;
  writeLesson?: LessonWriter;
};
/** A lesson and all its children commit together. Existing lessons are never replaced. */
export async function importGermanPlan(
  db: PrismaClient,
  plan: GermanPlan,
  upload: (asset: PlannedAsset) => Promise<string>,
  options: ImportOptions,
) {
  const log = options.log ?? (() => {});
  const run: ImportDatabaseOperation =
    options.run ?? ((operation) => operation(db));
  const transactionTimeoutMs = options.transactionTimeoutMs ?? 60000;
  const progressEvery = options.progressEvery ?? 25;
  if (
    !Number.isInteger(transactionTimeoutMs) ||
    transactionTimeoutMs < 1000 ||
    transactionTimeoutMs > 300000
  )
    throw new Error("Ungültiges Zeitlimit für die Import-Transaktion.");
  if (!Number.isInteger(progressEvery) || progressEvery < 1)
    throw new Error("Ungültiges Intervall für die Fortschrittsanzeige.");
  const concurrency = options.uploadConcurrency ?? 4;
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 4)
    throw new Error("Upload-Parallelität muss zwischen 1 und 4 liegen.");
  const sourceKeys = plan.topics.flatMap((topic) =>
    topic.chapters.flatMap((chapter) =>
      chapter.lessons.map((lesson) => lesson.sourceKey),
    ),
  );
  // Keep query parameters/results bounded on slow or unreliable network paths.
  const batches = Array.from(
    { length: Math.ceil(sourceKeys.length / 200) },
    (_, i) => sourceKeys.slice(i * 200, (i + 1) * 200),
  );
  const existing: { sourceKey: string | null; sourceHash: string | null }[] =
    [];
  for (const [index, keys] of batches.entries()) {
    existing.push(
      ...(await run(
        (db) =>
          db.lesson.findMany({
            where: {
              sourceKey: { in: keys },
            },
            select: { sourceKey: true, sourceHash: true },
          }),
        {
          stage: "read-existing-lessons",
          total: plan.summary.lessons,
          batch: index + 1,
          batches: batches.length,
        },
      )),
    );
  }
  const existingKeys = new Map(
    existing.map((lesson) => [lesson.sourceKey, lesson.sourceHash]),
  );
  const pending = plan.topics
    .flatMap((topic) => topic.chapters.flatMap((chapter) => chapter.lessons))
    .filter((lesson) => !existingKeys.has(lesson.sourceKey));
  const changedSources = plan.topics
    .flatMap((topic) => topic.chapters.flatMap((chapter) => chapter.lessons))
    .filter(
      (lesson) =>
        existingKeys.has(lesson.sourceKey) &&
        existingKeys.get(lesson.sourceKey) !== lesson.sourceHash,
    )
    .map((lesson) => lesson.sourceKey);
  const requiredAssets = new Set(pending.flatMap((lesson) => lesson.assets));
  log(
    `IMPORT_RESUME ${JSON.stringify({ existing: existingKeys.size, pending: pending.length, total: plan.summary.lessons })}`,
  );
  const urls = new Map<string, string>();
  const assetQueue = [...requiredAssets];
  let nextAsset = 0,
    uploadFailed = false;
  if (assetQueue.length)
    log(`Bilder: 0/${assetQueue.length}; parallele Uploads: ${concurrency}.`);
  const transfers = await Promise.allSettled(
    Array.from(
      { length: Math.min(concurrency, assetQueue.length) },
      async () => {
        while (!uploadFailed && nextAsset < assetQueue.length) {
          const digest = assetQueue[nextAsset++];
          try {
            const asset = plan.assets.get(digest);
            if (!asset) throw new Error("Ein geplantes Kursbild fehlt.");
            const url = await upload(asset);
            if (!url.startsWith("https://"))
              throw new Error(
                "Kursbilder benötigen eine öffentliche HTTPS-Adresse.",
              );
            urls.set(digest, url);
            if (
              urls.size === 1 ||
              urls.size % 25 === 0 ||
              urls.size === requiredAssets.size
            )
              log(`Bilder: ${urls.size}/${requiredAssets.size}`);
          } catch (error) {
            uploadFailed = true;
            throw error;
          }
        }
      },
    ),
  );
  const failedTransfer = transfers.find(
    (result) => result.status === "rejected",
  );
  if (failedTransfer?.status === "rejected") throw failedTransfer.reason;
  const specialtyIds = new Map<string, string>();
  const courseIds: string[] = [];
  let created = 0,
    skipped = 0;
  for (const [index, topic] of plan.topics.entries()) {
    const maxPosition = await run(
      (db) =>
        db.specialty.aggregate({
          _max: { position: true },
        }),
      { stage: "read-specialty-position", topicKey: topic.key },
    );
    const specialty = await run(
      (db) =>
        db.specialty.upsert({
          where: { slug: topic.slug },
          create: {
            id: stableId(topic.key, "specialty"),
            slug: topic.slug,
            title: topic.title,
            description: `Lernpfad für ${topic.title}`,
            position: Math.max(
              1000 + index,
              (maxPosition._max.position ?? 0) + 1,
            ),
          },
          update: {},
        }),
      { stage: "ensure-specialty", topicKey: topic.key },
    );
    specialtyIds.set(topic.key, specialty.id);
    const course = await run(
      (db) =>
        db.course.upsert({
          where: { slug: topic.slug },
          create: {
            id: stableId(topic.key, "course"),
            slug: topic.slug,
            title: topic.title,
            description: `Schritt für Schritt durch ${topic.title}.`,
            specialtyId: specialty.id,
            status: options.publish ? "PUBLISHED" : "DRAFT",
            access: "FREE",
          },
          update: {},
        }),
      { stage: "ensure-course", topicKey: topic.key },
    );
    courseIds.push(course.id);
    for (const chapter of topic.chapters) {
      await run(
        (db) =>
          db.chapter.upsert({
            where: { id: chapter.id },
            create: {
              id: chapter.id,
              courseId: course.id,
              title: chapter.title,
              position: chapter.position,
            },
            update: {},
          }),
        { stage: "ensure-chapter", topicKey: topic.key, chapterId: chapter.id },
      );
      for (const lesson of chapter.lessons) {
        if (existingKeys.has(lesson.sourceKey)) {
          skipped++;
          continue;
        }
        const imported = await run(
          (db) =>
            options.writeLesson
              ? options.writeLesson(db, lesson, urls, options.publish)
              : db.$transaction(
                  async (tx) => {
                    if (
                      await tx.lesson.findUnique({
                        where: { sourceKey: lesson.sourceKey },
                        select: { id: true },
                      })
                    )
                      return false;
                    await tx.lesson.create({
                      data: {
                        id: lesson.id,
                        slug: lesson.slug,
                        sourceKey: lesson.sourceKey,
                        sourceHash: lesson.sourceHash,
                        title: lesson.title,
                        chapterId: chapter.id,
                        position: lesson.position,
                        status: options.publish ? "PUBLISHED" : "DRAFT",
                        freePreview: true,
                        estimatedMinutes: Math.min(
                          60,
                          Math.max(
                            3,
                            Math.ceil(
                              (lesson.blocks.length * 60 +
                                lesson.questions.length * 30) /
                                60,
                            ),
                          ),
                        ),
                      },
                    });
                    if (lesson.blocks.length)
                      await tx.lessonBlock.createMany({
                        data: lesson.blocks.map((block) => ({
                          ...block,
                          lessonId: lesson.id,
                          text: resolveAssetUrls(block.text, urls)!,
                        })),
                      });
                    await tx.question.createMany({
                      data: lesson.questions.map(
                        ({ options: _options, ...question }) => ({
                          ...question,
                          lessonId: lesson.id,
                          content: resolveAssetUrls(question.content, urls),
                          explanationContent: resolveAssetUrls(
                            question.explanationContent,
                            urls,
                          ),
                        }),
                      ),
                    });
                    await tx.answerOption.createMany({
                      data: lesson.questions.flatMap((question) =>
                        question.options.map((option) => ({
                          ...option,
                          questionId: question.id,
                          content: resolveAssetUrls(option.content, urls),
                        })),
                      ),
                    });
                    await tx.lessonReference.createMany({
                      data: lesson.references.map((reference) => ({
                        ...reference,
                        lessonId: lesson.id,
                      })),
                    });
                    await tx.auditLog.create({
                      data: {
                        action: "GERMAN_CURRICULUM_IMPORT",
                        entityId: lesson.id,
                      },
                    });
                    return true;
                  },
                  { maxWait: 15000, timeout: transactionTimeoutMs },
                ),
          {
            stage: "import-lesson",
            topicKey: topic.key,
            chapterId: chapter.id,
            lessonId: lesson.id,
            completed: created + skipped,
            total: plan.summary.lessons,
          },
        );
        if (imported) created++;
        else skipped++;
        if ((created + skipped) % progressEvery === 0)
          log(
            `Lektionen: ${created} neu, ${skipped} vorhanden; ${created + skipped}/${plan.summary.lessons} verarbeitet`,
          );
      }
    }
    log(
      `${topic.title}: ${topic.chapters.reduce((sum, chapter) => sum + chapter.lessons.length, 0)} Lektionen vollständig verarbeitet.`,
    );
  }
  let total = 0;
  for (const [index, keys] of batches.entries()) {
    total += await run(
      (db) =>
        db.lesson.count({
          where: {
            sourceKey: { in: keys },
          },
        }),
      {
        stage: "count-lessons",
        completed: created + skipped,
        total: plan.summary.lessons,
        batch: index + 1,
        batches: batches.length,
      },
    );
  }
  if (total !== plan.summary.lessons)
    throw new Error(
      "Der Import ist unvollständig. Bitte denselben Befehl erneut ausführen.",
    );
  let cleanup = {
    archivedCourses: 0,
    deletedSpecialties: 0,
    additionalSpecialties: 0,
  };
  if (options.cleanup)
    cleanup = await run(
      (db) =>
        cleanupLegacyCurriculum(
          db,
          specialtyIds,
          courseIds,
          transactionTimeoutMs,
        ),
      {
        stage: "archive-legacy",
        completed: created + skipped,
        total: plan.summary.lessons,
      },
    );
  return {
    created,
    skipped,
    uploadedImages: urls.size,
    changedSources,
    ...cleanup,
  };
}

/** Archive known bootstrap paths; move their retained records under the 14 real
 * specialties before deleting empty categories. Attempts, purchases and XP survive. */
export async function cleanupLegacyCurriculum(
  db: PrismaClient,
  specialtyIds: Map<string, string>,
  courseIds: string[],
  transactionTimeoutMs = 60000,
) {
  const legacyTopics = [
    "endodontics",
    "restorative",
    "periodontics",
    "pediatric-dentistry",
    "orthodontics",
    "implant-surgery",
    "implant-prosthetics",
    "fixed-prosthodontics",
    "oral-maxillofacial-radiology",
    "oral-maxillofacial-surgery",
    "dentcast",
    "dental-emergencies-systemic-diseases",
    "local-anesthesia",
    "isolation-rubber-dam",
    "dentcast",
    "fixed-prosthodontics",
    "endodontics",
  ];
  return db.$transaction(
    async (tx) => {
      let archivedCourses = 0;
      for (const course of await tx.course.findMany({
        where: { id: { notIn: courseIds } },
        select: { id: true, slug: true },
      })) {
        const numbered = /^(?:fachgebiet-|\w+-path-)(\d+)$/.exec(course.slug);
        const alias = (
          { zahnaufbau: "restorative", lernmethodik: "dentcast" } as Record<
            string,
            string
          >
        )[course.slug];
        const key = numbered
          ? legacyTopics[Number(numbered[1]) - 1]
          : (alias ??
            (course.slug.includes("endodontologie")
              ? "endodontics"
              : undefined));
        const specialtyId = key ? specialtyIds.get(key) : undefined;
        if (!specialtyId) continue;
        await tx.course.update({
          where: { id: course.id },
          data: { status: "ARCHIVED", specialtyId },
        });
        archivedCourses++;
      }
      const targets = [...specialtyIds.values()];
      const removed = await tx.specialty.deleteMany({
        where: { id: { notIn: targets }, courses: { none: {} } },
      });
      return {
        archivedCourses,
        deletedSpecialties: removed.count,
        additionalSpecialties: await tx.specialty.count({
          where: { id: { notIn: targets } },
        }),
      };
    },
    { maxWait: 15000, timeout: transactionTimeoutMs },
  );
}
