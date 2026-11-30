import {
  mkdir,
  readFile,
  realpath,
  rename,
  stat,
  writeFile,
} from "node:fs/promises";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from "node:path";
import { z } from "zod";
import { hash, type GermanPlan, type PlannedAsset } from "./plan";
import { prepareCourseImage } from "../../src/server/media/course-storage";

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const manifestSchema = z.object({
  version: z.literal(1),
  format: z.literal("dentora-course-webp-v1"),
  summary: z.object({
    images: z.number().int().nonnegative(),
    lessons: z.number().int().nonnegative(),
  }),
  entries: z
    .array(
      z.object({
        sourceDigest: digest,
        sha256: digest,
        objectPath: z.string().regex(/^curriculum\/[a-f0-9]{64}\.webp$/),
        bytes: z
          .number()
          .int()
          .positive()
          .max(12 * 1024 * 1024),
      }),
    )
    .max(50000),
});
export type MediaManifest = z.infer<typeof manifestSchema>;

/** Resolve even a not-yet-existing output through its nearest existing parent. */
export async function externalMediaOutput(output: string, projectRoot: string) {
  let ancestor = resolve(output);
  const missing: string[] = [];
  while (true) {
    try {
      ancestor = await realpath(ancestor);
      break;
    } catch (error) {
      if (
        (error as { code?: string }).code !== "ENOENT" ||
        dirname(ancestor) === ancestor
      )
        throw error;
      missing.unshift(basename(ancestor));
      ancestor = dirname(ancestor);
    }
  }
  const destination = resolve(ancestor, ...missing);
  const path = relative(await realpath(projectRoot), destination);
  if (
    !path ||
    (!isAbsolute(path) &&
      path !== ".." &&
      !path.startsWith("../") &&
      !path.startsWith("..\\"))
  )
    throw new Error(
      "MEDIA_OUTPUT_MUST_BE_EXTERNAL: Bilder außerhalb des App-Projekts vorbereiten.",
    );
  return destination;
}

export async function prepareGermanMedia(
  plan: GermanPlan,
  output: string,
  log: (line: string) => void = () => {},
  convert: (
    bytes: Buffer,
    allowSvg: boolean,
  ) => Promise<Buffer> = prepareCourseImage,
) {
  await mkdir(join(output, "curriculum"), { recursive: true });
  const entries: MediaManifest["entries"] = [];
  const files = new Map<string, number>();
  log(`MEDIA_PREPARE: 0/${plan.assets.size}`);
  for (const asset of [...plan.assets.values()].sort((a, b) =>
    a.digest.localeCompare(b.digest),
  )) {
    const input = asset.file
      ? await readFile(asset.file)
      : Buffer.from(asset.svg!);
    if (hash(input) !== asset.digest)
      throw new Error(
        "MEDIA_SOURCE_CHANGED: Eine Quelldatei wurde während der Vorbereitung geändert. Vorbereitung erneut starten.",
      );
    const bytes = await convert(
      input,
      !!asset.svg || /\.svg$/i.test(asset.file ?? ""),
    );
    const sha256 = hash(bytes);
    const objectPath = `curriculum/${sha256}.webp`;
    const file = join(output, ...objectPath.split("/"));
    let existing: Buffer | undefined;
    try {
      existing = await readFile(file);
    } catch (error) {
      if ((error as { code?: string }).code !== "ENOENT") throw error;
    }
    if (existing && hash(existing) !== sha256)
      throw new Error(
        "MEDIA_OUTPUT_CONFLICT: Eine vorhandene vorbereitete Bilddatei wurde verändert.",
      );
    if (!existing) await writeFile(file, bytes, { flag: "wx" });
    files.set(objectPath, bytes.length);
    entries.push({
      sourceDigest: asset.digest,
      sha256,
      objectPath,
      bytes: bytes.length,
    });
    if (
      entries.length === 1 ||
      entries.length % 25 === 0 ||
      entries.length === plan.assets.size
    )
      log(`MEDIA_PREPARE: ${entries.length}/${plan.assets.size}`);
  }
  const manifest: MediaManifest = {
    version: 1,
    format: "dentora-course-webp-v1",
    summary: { images: entries.length, lessons: plan.summary.lessons },
    entries,
  };
  validateMediaManifest(manifest);
  const manifestPath = join(output, "image-manifest.json");
  await writeFile(
    `${manifestPath}.tmp`,
    JSON.stringify(manifest, null, 2) + "\n",
  );
  await rename(`${manifestPath}.tmp`, manifestPath);
  return {
    assets: entries.length,
    files: files.size,
    manifest: manifestPath,
    totalBytes: [...files.values()].reduce((sum, size) => sum + size, 0),
  };
}

export function validateMediaManifest(value: unknown): MediaManifest {
  const parsed = manifestSchema.safeParse(value);
  if (!parsed.success)
    throw new Error(
      "MEDIA_MANIFEST_INVALID: image-manifest.json erneut mit db:prepare:german-media erzeugen.",
    );
  const manifest = parsed.data;
  const seen = new Set<string>();
  const sizes = new Map<string, number>();
  for (const entry of manifest.entries) {
    if (
      seen.has(entry.sourceDigest) ||
      entry.objectPath !== `curriculum/${entry.sha256}.webp` ||
      (sizes.has(entry.objectPath) &&
        sizes.get(entry.objectPath) !== entry.bytes)
    )
      throw new Error(
        "MEDIA_MANIFEST_INVALID: widersprüchliche Bildzuordnung.",
      );
    seen.add(entry.sourceDigest);
    sizes.set(entry.objectPath, entry.bytes);
  }
  if (manifest.summary.images !== manifest.entries.length)
    throw new Error("MEDIA_MANIFEST_INVALID: unvollständige Bildliste.");
  return manifest;
}

export async function readMediaManifest(file: string) {
  if ((await stat(file)).size > 16 * 1024 * 1024)
    throw new Error("MEDIA_MANIFEST_TOO_LARGE.");
  let value: unknown;
  try {
    value = JSON.parse(await readFile(file, "utf8"));
  } catch {
    throw new Error("MEDIA_MANIFEST_INVALID_JSON.");
  }
  return validateMediaManifest(value);
}

export function mediaForPlan(plan: GermanPlan, manifest: MediaManifest) {
  const index = new Map(
    manifest.entries.map((entry) => [entry.sourceDigest, entry]),
  );
  const missing = [...plan.assets.keys()].filter((key) => !index.has(key));
  if (missing.length)
    throw new Error(
      `MEDIA_MANIFEST_MISSING: ${missing.length} Bilder der aktuellen Quelldaten fehlen in der Zuordnung. Bilder erneut vorbereiten.`,
    );
  return new Map([...plan.assets.keys()].map((key) => [key, index.get(key)!]));
}

export function existingImageResolver(urls: Map<string, string>) {
  return async (asset: PlannedAsset) => {
    const url = urls.get(asset.digest);
    if (!url) throw new Error("PREUPLOADED_IMAGE_MISSING.");
    return url;
  };
}
