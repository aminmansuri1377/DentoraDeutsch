import "../scripts/load-env";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { databaseConfig } from "../src/server/database/config";
import { externalCurriculumSource } from "./german/source-path";
import { planGermanImport } from "./german/plan";
import { importGermanPlan } from "./german/importer";
import { writeLessonStatement } from "./german/lesson-statement";
import {
  createImportDatabaseRunner,
  ImportDatabaseFailure,
  importDatabaseError,
} from "./german/database-retry";
import {
  existingImageResolver,
  readMediaManifest,
} from "./german/media-bundle";
import {
  publicCourseStorageLocation,
  verifyPreuploadedMedia,
} from "./german/preuploaded-media";

const { values } = parseArgs({
  options: {
    source: { type: "string" },
    manifest: { type: "string" },
    apply: { type: "boolean", default: false },
    publish: { type: "boolean", default: false },
    "keep-legacy": { type: "boolean", default: false },
    "db-attempts": { type: "string", default: "3" },
    "db-transaction-timeout-ms": { type: "string", default: "120000" },
    report: {
      type: "string",
      default: ".import-reports/german-preuploaded-check.json",
    },
  },
  strict: true,
});
let database: ReturnType<typeof createImportDatabaseRunner> | undefined;
let stage = "prepare-input";
try {
  if (!values.source || !values.manifest)
    throw new Error("--source und --manifest angeben.");
  const attempts = Number(values["db-attempts"]);
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 8)
    throw new Error("--db-attempts muss zwischen 1 und 8 liegen.");
  const transactionTimeoutMs = Number(values["db-transaction-timeout-ms"]);
  if (
    !Number.isInteger(transactionTimeoutMs) ||
    transactionTimeoutMs < 30000 ||
    transactionTimeoutMs > 300000
  )
    throw new Error(
      "--db-transaction-timeout-ms muss zwischen 30000 und 300000 liegen.",
    );
  const source = await externalCurriculumSource(
    values.source,
    fileURLToPath(new URL("../", import.meta.url)),
  );
  const plan = await planGermanImport(source);
  const manifest = await readMediaManifest(values.manifest);
  const storage = publicCourseStorageLocation();
  console.log("GERMAN_PLAN", JSON.stringify(plan.summary));
  // CLI-only limits for this sequential bulk job. App request limits stay intact.
  const config = {
    ...databaseConfig(),
    max: 1,
    query_timeout: 60000,
    connectionTimeoutMillis: 15000,
    application_name: "dentora-german-import",
  };
  database = createImportDatabaseRunner(
    () => new PrismaClient({ adapter: new PrismaPg(config) }),
    { attempts, log: console.log },
  );
  console.log(
    "DATABASE_IMPORT_CONFIG",
    JSON.stringify({
      connections: 1,
      attempts,
      maxTotalRetries: 20,
      queryTimeoutMs: 60000,
      transactionTimeoutMs,
      lessonWriteMode: "single-statement",
      lessonLockTimeoutMs: 5000,
      existingKeysPerQuery: 200,
    }),
  );
  stage = "verify-media";
  const { urls, ...checked } = await database.run(
    (db) => verifyPreuploadedMedia(db, plan, manifest, storage),
    { stage: "verify-media" },
  );
  stage = "write-verification-report";
  const report = resolve(values.report!);
  await mkdir(dirname(report), { recursive: true });
  await writeFile(
    report,
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        bucket: storage.bucket,
        ...checked,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    checked.ok ? "PREUPLOADED_MEDIA_OK" : "PREUPLOADED_MEDIA_INCOMPLETE",
    JSON.stringify({
      ...checked,
      missing: checked.missing.length,
      invalid: checked.invalid.length,
    }),
  );
  if (!checked.ok)
    throw new Error(
      "PREUPLOADED_MEDIA_INCOMPLETE: Fehlende oder unvollständige Bilddateien zuerst hochladen. Details: .import-reports/german-preuploaded-check.json",
    );
  if (values.apply) {
    stage = "import-curriculum";
    const result = await importGermanPlan(
      database.getClient(),
      plan,
      existingImageResolver(urls),
      {
        publish: values.publish,
        cleanup: !values["keep-legacy"],
        run: database.run,
        transactionTimeoutMs,
        writeLesson: writeLessonStatement,
        progressEvery: 5,
        log: (line) =>
          console.log(
            line
              .replace(/^Bilder:/, "Bildverknüpfungen:")
              .replace("parallele Uploads:", "parallele Verknüpfungen:"),
          ),
      },
    );
    const { uploadedImages: resolvedImages, ...imported } = result;
    console.log(
      "GERMAN_IMPORT_OK",
      JSON.stringify({
        ...imported,
        resolvedImages,
        mediaMode: "preuploaded",
        actualImageUploads: 0,
      }),
    );
  } else
    console.log(
      "DRY_RUN_OK: Storage-Metadaten geprüft; keine Datenbankänderungen und keine Bild-Uploads.",
    );
} catch (error) {
  if (error instanceof ImportDatabaseFailure) {
    console.error(
      "PREUPLOADED_IMPORT_FAILED",
      JSON.stringify(error.diagnostic),
    );
    console.error(
      error.diagnostic.retryable
        ? "Datenbank-Wiederholungen ausgeschöpft. Bereits gespeicherte Lektionen bleiben erhalten. Nach stabiler Verbindung denselben Befehl erneut ausführen."
        : "Die Datenbank hat diesen Schritt abgelehnt. Fehlercode und Schritt oben prüfen; bereits gespeicherte Lektionen bleiben erhalten.",
    );
  } else if (
    error instanceof Error &&
    error.constructor === Error &&
    !(error as { code?: unknown }).code
  )
    console.error(
      "PREUPLOADED_IMPORT_FAILED",
      JSON.stringify({ stage, message: error.message }),
    );
  else
    console.error(
      "PREUPLOADED_IMPORT_FAILED",
      JSON.stringify({ stage, ...importDatabaseError(error) }),
    );
  process.exitCode = 1;
} finally {
  await database?.close();
}
