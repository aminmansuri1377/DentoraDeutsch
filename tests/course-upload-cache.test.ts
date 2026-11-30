import { afterEach, expect, it, vi } from "vitest";
import { mkdtemp, readFile, readdir, rm, appendFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { cachedCourseUploader } from "../prisma/german/upload-cache";

const folders: string[] = [];
const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");
const target = {
  base: "https://storage.example/storage/v1",
  bucket: "coursepics",
  headers: { apikey: "never-save-this-key" },
};
const publicUrl = (value: string, scope = target) =>
  `${scope.base}/object/public/${scope.bucket}/curriculum/${digest(value)}.webp`;
async function folder() {
  const path = await mkdtemp(join(tmpdir(), "dentora-upload-cache-"));
  folders.push(path);
  return path;
}
afterEach(async () => {
  for (const path of folders.splice(0))
    await rm(path, { recursive: true, force: true });
});

it("resumes successful uploads after another image fails and keeps credentials out of the receipt", async () => {
  const path = await folder();
  const first = { digest: digest("source-1"), file: "one.webp" };
  const second = { digest: digest("source-2"), file: "two.webp" };
  const initial = await cachedCourseUploader(
    path,
    target,
    vi
      .fn()
      .mockResolvedValueOnce(publicUrl("image-1"))
      .mockRejectedValueOnce(new Error("network")),
    vi.fn(),
  );
  await initial.upload(first);
  await expect(initial.upload(second)).rejects.toThrow("network");
  const transfer = vi.fn().mockResolvedValue(publicUrl("image-2"));
  const resumed = await cachedCourseUploader(path, target, transfer, vi.fn());
  expect(await resumed.upload(first)).toBe(publicUrl("image-1"));
  expect(await resumed.upload(second)).toBe(publicUrl("image-2"));
  expect(transfer).toHaveBeenCalledTimes(1);
  expect(resumed.stats).toEqual({ reused: 1, uploaded: 1 });
  const receipt = await readFile(join(path, (await readdir(path))[0]), "utf8");
  expect(receipt).not.toContain("never-save-this-key");
});

it("does not reuse receipts from another Storage target and rejects unexpected URL origins", async () => {
  const path = await folder();
  const asset = { digest: digest("source"), file: "one.webp" };
  const initial = await cachedCourseUploader(
    path,
    target,
    async () => publicUrl("image"),
    vi.fn(),
  );
  await initial.upload(asset);
  const other = { ...target, base: "https://other.example/storage/v1" };
  const upload = vi.fn().mockResolvedValue(publicUrl("image", other));
  await (
    await cachedCourseUploader(path, other, upload, vi.fn())
  ).upload(asset);
  expect(upload).toHaveBeenCalledTimes(1);
  const invalid = await cachedCourseUploader(
    path,
    target,
    async () => "https://untrusted.example/image.webp",
    vi.fn(),
  );
  await expect(
    invalid.upload({ digest: digest("new-source") }),
  ).rejects.toThrow("INVALID_URL");
});

it("recovers from a truncated receipt tail without losing earlier completed uploads", async () => {
  const path = await folder();
  const asset = { digest: digest("source"), file: "one.webp" };
  const initial = await cachedCourseUploader(
    path,
    target,
    async () => publicUrl("image"),
    vi.fn(),
  );
  await initial.upload(asset);
  const file = join(path, (await readdir(path))[0]);
  await appendFile(file, '{"digest":"interrupted');
  const resumed = await cachedCourseUploader(
    path,
    target,
    async () => publicUrl("another"),
    vi.fn(),
  );
  expect(await resumed.upload(asset)).toBe(publicUrl("image"));
  const later = { digest: digest("later-source") };
  await resumed.upload(later);
  const upload = vi.fn();
  const reloaded = await cachedCourseUploader(path, target, upload, vi.fn());
  expect(await reloaded.upload(later)).toBe(publicUrl("another"));
  expect(upload).not.toHaveBeenCalled();
});
