import { afterEach, expect, it } from "vitest";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { externalCurriculumSource } from "../prisma/german/source-path";
import { findCurriculumSources } from "../scripts/check-deploy-content.mjs";

const folders: string[] = [];
async function workspace() {
  const root = await mkdtemp(join(tmpdir(), "dentora-boundary-"));
  folders.push(root);
  const app = join(root, "app");
  const data = join(root, "dentora-data");
  await mkdir(app);
  await mkdir(data);
  return { root, app, data };
}
afterEach(async () => {
  for (const folder of folders.splice(0))
    await rm(folder, { recursive: true, force: true });
});

it("imports from an existing sibling data folder and rejects data inside the app", async () => {
  const { app, data } = await workspace();
  expect(await externalCurriculumSource(data, app)).toBe(data);
  await expect(externalCurriculumSource(app, app)).rejects.toThrow("außerhalb");
  const nested = join(app, "data");
  await mkdir(nested);
  await expect(externalCurriculumSource(nested, app)).rejects.toThrow(
    "außerhalb",
  );
});

it("resolves symlinks so a source outside the app cannot alias an internal folder", async () => {
  const { root, app } = await workspace();
  await mkdir(join(app, "copied-data"));
  await symlink(join(app, "copied-data"), join(root, "alias"), "dir");
  await expect(
    externalCurriculumSource(join(root, "alias"), app),
  ).rejects.toThrow("außerhalb");
});

it("allows a content-free app but blocks copied datasets, raw lessons and linked datasets", async () => {
  const { app, data } = await workspace();
  await mkdir(join(app, "src"));
  await writeFile(
    join(app, "src", "screen.ts"),
    "export const title = 'Lernen';",
  );
  await mkdir(join(app, "node_modules", "ignored"), { recursive: true });
  await writeFile(join(app, "node_modules", "ignored", "lesson.json"), "{}");
  expect(await findCurriculumSources(app)).toEqual([]);
  await mkdir(join(app, "dentora-data-master"));
  await writeFile(join(app, "src", "lesson.json"), "{}");
  await symlink(data, join(app, "linked-data"), "dir");
  expect((await findCurriculumSources(app)).sort()).toEqual(
    ["dentora-data-master", "linked-data", join("src", "lesson.json")].sort(),
  );
});
