import {
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  expect,
  it,
  vi,
} from "vitest";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { PrismaClient } from "@prisma/client";
import { hash, type GermanPlan } from "../prisma/german/plan";
import {
  externalMediaOutput,
  prepareGermanMedia,
  readMediaManifest,
  validateMediaManifest,
  existingImageResolver,
  mediaForPlan,
  type MediaManifest,
} from "../prisma/german/media-bundle";
import {
  publicCourseStorageLocation,
  verifyPreuploadedMedia,
} from "../prisma/german/preuploaded-media";
import { importGermanPlan } from "../prisma/german/importer";
import { readLessonContent } from "@/server/services/lesson-content";

let folder: string, project: string, output: string, imageFile: string;
let plan: GermanPlan, manifest: MediaManifest, engine: PGlite, db: PrismaClient;
const storage = { origin: "https://storage.example", bucket: "coursepics" };
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "dentora-manual-media-"));
  project = join(folder, "app");
  await mkdir(project);
  output = await externalMediaOutput(join(folder, "prepared", "new"), project);
  const bytes = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "#752bd7" },
  })
    .png()
    .toBuffer();
  imageFile = join(folder, "source.png");
  await writeFile(imageFile, bytes);
  const sourceDigest = hash(bytes);
  const rich = JSON.stringify([
    { tag: "img", src: `asset:${sourceDigest}`, alt: "Fixture" },
  ]);
  plan = {
    assets: new Map([
      [sourceDigest, { digest: sourceDigest, file: imageFile }],
    ]),
    summary: {
      specialties: 1,
      chapters: 1,
      lessons: 1,
      blocks: 1,
      questions: 1,
      letterQuestions: 0,
      references: 1,
      images: 1,
    },
    topics: [
      {
        key: "fixture",
        title: "Fixture course",
        slug: "german-fixture",
        chapters: [
          {
            id: "manual-chapter",
            title: "Fixture chapter",
            position: 1,
            lessons: [
              {
                id: "manual-lesson",
                slug: "manual-lesson",
                sourceKey: "manual:1",
                sourceHash: hash("fixture"),
                chapterId: "manual-chapter",
                title: "Fixture lesson",
                position: 1,
                assets: [sourceDigest],
                blocks: [
                  {
                    id: "manual-block",
                    position: 1,
                    stepPosition: 1,
                    kind: "RICH_CONTENT",
                    text: rich,
                  },
                ],
                questions: [
                  {
                    id: "manual-question",
                    position: 1,
                    stepPosition: 2,
                    kind: "SINGLE_CHOICE",
                    prompt: "Fixture question",
                    content: rich,
                    explanation: "Fixture explanation",
                    explanationContent: rich,
                    letterBank: null,
                    options: [
                      {
                        id: "manual-correct",
                        position: 1,
                        text: "Correct",
                        content: rich,
                        isCorrect: true,
                      },
                      {
                        id: "manual-wrong",
                        position: 2,
                        text: "Wrong",
                        content: null,
                        isCorrect: false,
                      },
                    ],
                  },
                ],
                references: [
                  {
                    id: "manual-reference",
                    position: 1,
                    sourceId: "fixture-book",
                    title: "Fixture source",
                    citation: "Fixture citation",
                    url: "https://publisher.example/book",
                    locator: "Chapter 1",
                    kind: "textbook",
                    reviewNote: "Fixture",
                    blockId: "manual-block",
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
  const prepared = await prepareGermanMedia(plan, output);
  manifest = await readMediaManifest(prepared.manifest);
  engine = new PGlite();
  for (const migration of (await readdir("prisma/migrations"))
    .filter((name) => /^\d/.test(name))
    .sort())
    await engine.exec(
      await readFile(
        join("prisma/migrations", migration, "migration.sql"),
        "utf8",
      ),
    );
  await engine.exec(
    `CREATE SCHEMA storage; CREATE TABLE storage.buckets (id text PRIMARY KEY, public boolean NOT NULL); CREATE TABLE storage.objects (id text PRIMARY KEY, bucket_id text, name text, metadata jsonb);`,
  );
  db = new PrismaClient({ adapter: new PrismaPGlite(engine) });
});
beforeEach(async () => {
  await engine.exec(
    "TRUNCATE storage.objects; DELETE FROM storage.buckets; INSERT INTO storage.buckets VALUES ('coursepics', true);",
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
afterAll(async () => {
  await db?.$disconnect();
  await engine?.close();
  await rm(folder, { recursive: true, force: true });
});
async function registerImage(
  size = manifest.entries[0].bytes,
  mime = "image/webp",
) {
  await db.$executeRaw`INSERT INTO storage.objects(id, bucket_id, name, metadata) VALUES ('current', 'coursepics', ${manifest.entries[0].objectPath}, ${JSON.stringify({ size, mimetype: mime })}::jsonb)`;
}

it("prepares valid content-addressed WebP files offline without a database, keys or HTTP", async () => {
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SECRET_KEY", "");
  vi.stubEnv("DATABASE_URL", "");
  const http = vi.fn(() => {
    throw new Error("unexpected HTTP");
  });
  vi.stubGlobal("fetch", http);
  const again = await prepareGermanMedia(plan, output);
  expect(again).toMatchObject({ assets: 1, files: 1 });
  const entry = manifest.entries[0];
  const bytes = await readFile(join(output, ...entry.objectPath.split("/")));
  expect(hash(bytes)).toBe(entry.sha256);
  expect((await sharp(bytes).metadata()).format).toBe("webp");
  expect(bytes.length).toBe(entry.bytes);
  expect(http).not.toHaveBeenCalled();
  expect(await readdir(project)).toEqual([]);
});

it("rejects output inside the app, including through an existing symlink parent", async () => {
  await expect(
    externalMediaOutput(join(project, "new", "images"), project),
  ).rejects.toThrow("EXTERNAL");
  await symlink(project, join(folder, "app-alias"), "dir");
  await expect(
    externalMediaOutput(join(folder, "app-alias", "new-images"), project),
  ).rejects.toThrow("EXTERNAL");
});

it("rejects malformed paths, duplicate source hashes and incomplete manifests", () => {
  const entry = manifest.entries[0];
  expect(() =>
    validateMediaManifest({
      ...manifest,
      entries: [{ ...entry, objectPath: "../wrong.webp" }],
    }),
  ).toThrow("INVALID");
  expect(() =>
    validateMediaManifest({
      ...manifest,
      summary: { ...manifest.summary, images: 2 },
      entries: [entry, entry],
    }),
  ).toThrow("INVALID");
  expect(() =>
    mediaForPlan(plan, {
      ...manifest,
      summary: { images: 0, lessons: 1 },
      entries: [],
    }),
  ).toThrow("MISSING");
});

it("reports missing or incorrectly sized files before curriculum writes", async () => {
  const missing = await verifyPreuploadedMedia(db, plan, manifest, storage);
  expect(missing).toMatchObject({
    ok: false,
    missing: [manifest.entries[0].objectPath],
  });
  await expect(
    importGermanPlan(db, plan, existingImageResolver(missing.urls), {
      publish: true,
      cleanup: false,
    }),
  ).rejects.toThrow("MISSING");
  expect(await db.lesson.count()).toBe(0);
  await registerImage(manifest.entries[0].bytes + 1);
  const wrong = await verifyPreuploadedMedia(db, plan, manifest, storage);
  expect(wrong).toMatchObject({
    ok: false,
    invalid: [manifest.entries[0].objectPath],
  });
  expect(await db.lesson.count()).toBe(0);
});

it("imports images into lesson pages, questions, options and explanations with zero HTTP uploads", async () => {
  await registerImage();
  const http = vi.fn(() => {
    throw new Error("unexpected HTTP upload");
  });
  vi.stubGlobal("fetch", http);
  const verified = await verifyPreuploadedMedia(db, plan, manifest, storage);
  expect(verified).toMatchObject({
    ok: true,
    expectedAssets: 1,
    expectedFiles: 1,
    matchedAssets: 1,
  });
  const result = await importGermanPlan(
    db,
    plan,
    existingImageResolver(verified.urls),
    { publish: true, cleanup: false },
  );
  expect(result.created).toBe(1);
  const expected = `https://storage.example/storage/v1/object/public/coursepics/${manifest.entries[0].objectPath}`;
  const lesson = await readLessonContent(db, { id: "manual-lesson" });
  expect(lesson.blocks[0].text).toContain(expected);
  expect(lesson.questions[0].content).toContain(expected);
  expect(lesson.questions[0].options[0].content).toContain(expected);
  expect(
    (await db.question.findUniqueOrThrow({ where: { id: "manual-question" } }))
      .explanationContent,
  ).toContain(expected);
  expect(lesson.references[0].url).toBe("https://publisher.example/book");
  expect(JSON.stringify(lesson)).not.toContain("asset:");
  expect(http).not.toHaveBeenCalled();
  await db.lesson.update({
    where: { id: "manual-lesson" },
    data: { title: "Edited by administrator" },
  });
  expect(
    (
      await importGermanPlan(db, plan, existingImageResolver(verified.urls), {
        publish: true,
        cleanup: false,
      })
    ).skipped,
  ).toBe(1);
  expect(
    (await db.lesson.findUniqueOrThrow({ where: { id: "manual-lesson" } }))
      .title,
  ).toBe("Edited by administrator");
});

it("rejects private or missing buckets and safely binds the requested bucket name", async () => {
  await engine.exec("UPDATE storage.buckets SET public = false;");
  await expect(
    verifyPreuploadedMedia(db, plan, manifest, storage),
  ).rejects.toThrow("NOT_PUBLIC");
  await expect(
    verifyPreuploadedMedia(db, plan, manifest, {
      ...storage,
      bucket: "coursepics' OR true --",
    }),
  ).rejects.toThrow("BUCKET_MISSING");
});

it("checks only the current object version when Storage version metadata exists", async () => {
  await engine.exec(
    "ALTER TABLE storage.objects ADD COLUMN archived_at timestamptz;",
  );
  await registerImage();
  await db.$executeRaw`INSERT INTO storage.objects(id,bucket_id,name,metadata,archived_at) VALUES ('old','coursepics',${manifest.entries[0].objectPath},'{"size":1,"mimetype":"wrong"}'::jsonb,now())`;
  expect((await verifyPreuploadedMedia(db, plan, manifest, storage)).ok).toBe(
    true,
  );
  expect(
    (await engine.query("SELECT * FROM storage.objects")).rows,
  ).toHaveLength(2);
});

it("constructs URLs without a Storage secret and catches known cross-project database settings", () => {
  const projectA = "a".repeat(20),
    projectB = "b".repeat(20);
  expect(
    publicCourseStorageLocation({
      SUPABASE_URL: `https://${projectA}.supabase.co`,
      DATABASE_URL: `postgresql://postgres.${projectA}:fixture@aws-1-eu-west-3.pooler.supabase.com:5432/postgres`,
    }).bucket,
  ).toBe("coursepics");
  expect(() =>
    publicCourseStorageLocation({
      SUPABASE_URL: `https://${projectA}.supabase.co`,
      DATABASE_URL: `postgresql://postgres.${projectB}:fixture@aws-1-eu-west-3.pooler.supabase.com:5432/postgres`,
    }),
  ).toThrow("MISMATCH");
});
