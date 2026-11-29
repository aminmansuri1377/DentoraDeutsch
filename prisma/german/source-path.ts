import { realpath } from "node:fs/promises";
import { isAbsolute, relative } from "node:path";

/** Resolve symlinks as well as '..': source data must stay outside the app. */
export async function externalCurriculumSource(
  source: string,
  projectRoot: string,
) {
  const [folder, project] = await Promise.all([
    realpath(source),
    realpath(projectRoot),
  ]);
  const path = relative(project, folder);
  if (
    !path ||
    (!isAbsolute(path) &&
      path !== ".." &&
      !path.startsWith("../") &&
      !path.startsWith("..\\"))
  )
    throw new Error(
      "Der Datenordner muss außerhalb des App-Projekts liegen. Bitte --source auf deinen vorhandenen externen dentora-data-Ordner setzen.",
    );
  return folder;
}
