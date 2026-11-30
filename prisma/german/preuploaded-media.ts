import { Prisma, type PrismaClient } from "@prisma/client";
import type { GermanPlan } from "./plan";
import { mediaForPlan, type MediaManifest } from "./media-bundle";

export function publicCourseStorageLocation(
  env: Record<string, string | undefined> = process.env,
) {
  if (!env.SUPABASE_URL) throw new Error("SUPABASE_URL fehlt.");
  const url = new URL(env.SUPABASE_URL);
  const bucket = env.SUPABASE_COURSE_BUCKET || "coursepics";
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    !/^[a-z0-9-]+$/.test(bucket)
  )
    throw new Error("Ungültige öffentliche Kursbild-Adresse.");
  const publicRef = /^([a-z0-9]{20})\.supabase\.co$/.exec(url.hostname)?.[1];
  if (publicRef && env.DATABASE_URL) {
    const db = new URL(env.DATABASE_URL);
    const dbRef =
      /^db\.([a-z0-9]{20})\.supabase\.co$/.exec(db.hostname)?.[1] ??
      (db.hostname.endsWith(".pooler.supabase.com")
        ? /\.([a-z0-9]{20})$/.exec(decodeURIComponent(db.username))?.[1]
        : undefined);
    if (dbRef && publicRef !== dbRef)
      throw new Error(
        "SUPABASE_PROJECT_MISMATCH: Datenbank und SUPABASE_URL gehören nicht zum selben Projekt.",
      );
  }
  return { origin: url.origin, bucket };
}

/** One read-only database query, no Storage upload or HTTP requests. */
export async function verifyPreuploadedMedia(
  db: Pick<PrismaClient, "$queryRaw">,
  plan: GermanPlan,
  manifest: MediaManifest,
  storage: { origin: string; bucket: string },
) {
  const required = mediaForPlan(plan, manifest);
  const rows = await db.$queryRaw<
    { public: boolean; name: string | null; metadata: unknown }[]
  >(Prisma.sql`
    SELECT b.public, o.name, o.metadata
    FROM storage.buckets AS b
    LEFT JOIN storage.objects AS o
      ON o.bucket_id = b.id AND o.name LIKE 'curriculum/%'
      AND (to_jsonb(o)->>'archived_at') IS NULL
    WHERE b.id = ${storage.bucket}
  `);
  if (!rows.length) throw new Error("PREUPLOADED_BUCKET_MISSING.");
  if (!rows[0].public) throw new Error("PREUPLOADED_BUCKET_NOT_PUBLIC.");
  const objects = new Map(
    rows.filter((row) => row.name).map((row) => [row.name!, row.metadata]),
  );
  const missing = new Set<string>();
  const invalid = new Set<string>();
  const urls = new Map<string, string>();
  for (const [sourceDigest, entry] of required) {
    if (!objects.has(entry.objectPath)) {
      missing.add(entry.objectPath);
      continue;
    }
    const value = objects.get(entry.objectPath);
    const metadata =
      value && typeof value === "object"
        ? (value as Record<string, unknown>)
        : {};
    const mime =
      typeof metadata.mimetype === "string"
        ? metadata.mimetype.split(";")[0].trim().toLowerCase()
        : "";
    if (Number(metadata.size) !== entry.bytes || mime !== "image/webp") {
      invalid.add(entry.objectPath);
      continue;
    }
    urls.set(
      sourceDigest,
      `${storage.origin}/storage/v1/object/public/${storage.bucket}/${entry.objectPath}`,
    );
  }
  return {
    ok: !missing.size && !invalid.size,
    expectedAssets: required.size,
    expectedFiles: new Set(
      [...required.values()].map((entry) => entry.objectPath),
    ).size,
    matchedAssets: urls.size,
    missing: [...missing],
    invalid: [...invalid],
    urls,
  };
}
