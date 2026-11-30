import { appendFile, mkdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import type { PlannedAsset } from "./plan";

/** A small append-only receipt for successful uploads. Contains public URLs, no keys. */
export async function cachedCourseUploader(
  folder: string,
  target: { base: string; bucket: string },
  upload: (asset: PlannedAsset) => Promise<string>,
  log: (line: string) => void,
) {
  const prefix = `${target.base}/object/public/${target.bucket}/curriculum/`;
  const scope = createHash("sha256").update(prefix).digest("hex").slice(0, 20);
  const file = join(folder, `german-images-${scope}.jsonl`);
  const entries = new Map<string, string>();
  const valid = (digest: unknown, url: unknown): digest is string =>
    typeof digest === "string" &&
    /^[a-f0-9]{64}$/.test(digest) &&
    typeof url === "string" &&
    url.startsWith(prefix) &&
    /^[a-f0-9]{64}\.webp$/.test(url.slice(prefix.length));
  let content = "";
  try {
    content = await readFile(file, "utf8");
  } catch (error) {
    if ((error as { code?: string }).code !== "ENOENT")
      throw new Error("COURSE_IMAGE_CACHE_READ_FAILED.");
  }
  for (const line of content.split("\n")) {
    try {
      const entry: unknown = JSON.parse(line);
      if (entry && typeof entry === "object") {
        const { digest, url } = entry as Record<string, unknown>;
        if (valid(digest, url)) entries.set(digest, url as string);
      }
    } catch {
      /* An interrupted final line is never treated as a completed upload. */
    }
  }
  await mkdir(folder, { recursive: true });
  // Separate an interrupted tail from the next complete record without losing old receipts.
  if (content && !content.endsWith("\n"))
    await appendFile(file, "\n", { mode: 0o600 });
  log(
    `COURSE_IMAGE_CACHE: ${entries.size} erfolgreiche Bild-Uploads gespeichert.`,
  );
  let writer: Promise<void> = Promise.resolve();
  const stats = { reused: 0, uploaded: 0 };
  return {
    stats,
    async upload(asset: PlannedAsset) {
      const existing = entries.get(asset.digest);
      if (existing) {
        stats.reused++;
        return existing;
      }
      const url = await upload(asset);
      if (!valid(asset.digest, url))
        throw new Error("COURSE_IMAGE_CACHE_INVALID_URL.");
      writer = writer.then(() =>
        appendFile(file, JSON.stringify({ digest: asset.digest, url }) + "\n", {
          mode: 0o600,
        }),
      );
      try {
        await writer;
      } catch {
        throw new Error(
          "COURSE_IMAGE_CACHE_WRITE_FAILED. Der Bild-Upload ist gespeichert; bitte denselben Befehl erneut ausführen.",
        );
      }
      entries.set(asset.digest, url);
      stats.uploaded++;
      return url;
    },
  };
}
