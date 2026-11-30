import "../scripts/load-env";
import { parseArgs } from "node:util";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { databaseConfig } from "../src/server/database/config";
import {
  ensureCourseBucket,
  prepareCourseImage,
  uploadCourseImage,
  courseStorageSettings,
  type CourseStorageOptions,
} from "../src/server/media/course-storage";
import { planGermanImport, type PlannedAsset } from "./german/plan";
import { importGermanPlan } from "./german/importer";
import { externalCurriculumSource } from "./german/source-path";
import { curlStorageRequest } from "./german/upload-transport";
import { cachedCourseUploader } from "./german/upload-cache";

const { values } = parseArgs({
  options: {
    source: { type: "string" },
    apply: { type: "boolean", default: false },
    publish: { type: "boolean", default: false },
    "keep-legacy": { type: "boolean", default: false },
    "upload-concurrency": { type: "string", default: "1" },
    "upload-timeout-ms": { type: "string", default: "60000" },
    "upload-attempts": { type: "string", default: "5" },
    "upload-transport": { type: "string" },
    "no-image-cache": { type: "boolean", default: false },
    report: {
      type: "string",
      default: ".import-reports/german-curriculum.json",
    },
  },
  strict: true,
});
let db: PrismaClient | undefined;
try {
  if (!values.source)
    throw new Error(
      'Bitte --source "../dentora-data" angeben. Ohne --apply wird nur geprüft.',
    );
  const source = await externalCurriculumSource(
    values.source,
    fileURLToPath(new URL("../", import.meta.url)),
  );
  const plan = await planGermanImport(source);
  console.log("GERMAN_PLAN", JSON.stringify(plan.summary));
  let result: unknown;
  if (values.apply) {
    const concurrency = Number(values["upload-concurrency"]);
    const timeoutMs = Number(values["upload-timeout-ms"]);
    const attempts = Number(values["upload-attempts"]);
    const transport =
      values["upload-transport"] ??
      (process.platform === "win32" ? "curl" : "fetch");
    if (
      !Number.isInteger(concurrency) ||
      concurrency < 1 ||
      concurrency > 4 ||
      !Number.isInteger(timeoutMs) ||
      timeoutMs < 1000 ||
      timeoutMs > 180000 ||
      !Number.isInteger(attempts) ||
      attempts < 1 ||
      attempts > 8 ||
      !["fetch", "curl"].includes(transport)
    )
      throw new Error(
        "Ungültige Upload-Optionen: parallel 1–4, Zeitlimit 1000–180000 ms, Versuche 1–8, Transport fetch oder curl.",
      );
    const uploadOptions: CourseStorageOptions = {
      timeoutMs,
      attempts,
      onRetry: console.log,
      ...(transport === "curl"
        ? { request: curlStorageRequest(timeoutMs) }
        : {}),
    };
    console.log(
      `COURSE_UPLOAD_CONFIG: Transport=${transport}; parallel=${concurrency}; Zeitlimit=${timeoutMs}ms; Versuche=${attempts}.`,
    );
    await ensureCourseBucket(uploadOptions);
    db = new PrismaClient({
      adapter: new PrismaPg({ ...databaseConfig(), max: 2 }),
    });
    const transfer = async (asset: PlannedAsset) =>
      uploadCourseImage(
        await prepareCourseImage(
          asset.file ? await readFile(asset.file) : Buffer.from(asset.svg!),
          !!asset.svg,
        ),
        uploadOptions,
      );
    const cache = values["no-image-cache"]
      ? undefined
      : await cachedCourseUploader(
          dirname(resolve(values.report!)),
          courseStorageSettings(),
          transfer,
          console.log,
        );
    result = await importGermanPlan(db, plan, cache?.upload ?? transfer, {
      publish: values.publish,
      cleanup: !values["keep-legacy"],
      log: console.log,
      uploadConcurrency: concurrency,
    });
    if (cache)
      console.log("COURSE_IMAGE_CACHE_RESULT", JSON.stringify(cache.stats));
    console.log("GERMAN_IMPORT_OK", JSON.stringify(result));
  } else
    console.log(
      "DRY_RUN_OK: Keine Datenbank- oder Storage-Änderungen. Zum Import --apply --publish ergänzen.",
    );
  const report = resolve(values.report!);
  await mkdir(dirname(report), { recursive: true });
  await writeFile(
    report,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        mode: values.apply ? "apply" : "dry-run",
        summary: plan.summary,
        result,
        topics: plan.topics.map((topic) => ({
          title: topic.title,
          chapters: topic.chapters.length,
          lessons: topic.chapters.reduce(
            (sum, chapter) => sum + chapter.lessons.length,
            0,
          ),
        })),
      },
      null,
      2,
    ) + "\n",
  );
} catch (error) {
  // Prisma/driver errors can contain connection details. Only our own validation
  // messages are printed verbatim, never arbitrary database/provider payloads.
  const code = (error as { code?: string }).code;
  if (code)
    console.error(
      `GERMAN_IMPORT_FAILED (${String(code)
        .replace(/[^A-Za-z0-9_]/g, "")
        .slice(
          0,
          30,
        )}). Prüfe Migrationen und Verbindung; derselbe Befehl setzt den Import fort.`,
    );
  else
    console.error(
      error instanceof Error && error.constructor === Error
        ? error.message
        : "GERMAN_IMPORT_FAILED. Prüfe Migrationen, Quellpfad und Verbindung.",
    );
  process.exitCode = 1;
} finally {
  await db?.$disconnect();
}
