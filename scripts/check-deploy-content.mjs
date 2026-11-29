import { readdir, realpath, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, relative, join } from "node:path";

const ignored = new Set([
  ".git",
  "node_modules",
  ".next",
  ".local-database",
  ".import-reports",
  "coverage",
]);
const sourceFolder =
  /^(?:dentora-data(?:[-_].*)?|deutsch traslate|output-(?:endodontics|restorative|periodontics|pediatric-dentistry|orthodontics|implant-surgery|implant-prosthetics|fixed-prosthodontics|oral-maxillofacial-radiology|oral-maxillofacial-surgery|dentcast|dental-emergencies-systemic-diseases|local-anesthesia|isolation-rubber-dam))$/i;

export async function findCurriculumSources(root) {
  const found = [];
  async function visit(folder) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (ignored.has(entry.name)) continue;
      const path = join(folder, entry.name);
      if (
        sourceFolder.test(entry.name) ||
        /^lesson\.(json|html)$/i.test(entry.name)
      ) {
        found.push(relative(root, path));
        continue;
      }
      if (entry.isDirectory()) await visit(path);
      else if (entry.isSymbolicLink()) {
        // A linked data folder is still an accidental deployment dependency.
        const target = await realpath(path).catch(() => null);
        if (target && sourceFolder.test(target.split(/[\\/]/).at(-1)))
          found.push(relative(root, path));
      }
    }
  }
  await visit(root);
  return found;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const root = process.cwd();
  if (!(await stat(join(root, "package.json")).catch(() => null)))
    throw new Error("Bitte im App-Projekt ausführen.");
  const found = await findCurriculumSources(root);
  if (found.length) {
    console.error(
      "DEPLOY_CONTENT_BLOCKED: Lernquellen außerhalb des App-Projekts ablegen:",
    );
    for (const path of found.slice(0, 20)) console.error(`  ${path}`);
    process.exitCode = 1;
  } else
    console.log(
      "DEPLOY_CONTENT_OK: Keine importierten Quelldaten im App-Projekt.",
    );
}
