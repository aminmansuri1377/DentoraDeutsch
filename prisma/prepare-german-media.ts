import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { externalCurriculumSource } from "./german/source-path";
import { planGermanImport } from "./german/plan";
import { externalMediaOutput, prepareGermanMedia } from "./german/media-bundle";

const { values } = parseArgs({
  options: { source: { type: "string" }, output: { type: "string" } },
  strict: true,
});
try {
  if (!values.source || !values.output)
    throw new Error("--source und --output angeben.");
  const project = fileURLToPath(new URL("../", import.meta.url));
  const source = await externalCurriculumSource(values.source, project);
  const output = await externalMediaOutput(values.output, project);
  const plan = await planGermanImport(source);
  console.log("GERMAN_PLAN", JSON.stringify(plan.summary));
  const result = await prepareGermanMedia(plan, output, console.log);
  console.log("GERMAN_MEDIA_READY", JSON.stringify(result));
} catch (error) {
  const code = (error as { code?: unknown }).code;
  console.error(
    code
      ? "MEDIA_PREPARE_FAILED. Prüfe Quell- und Ausgabeordner."
      : error instanceof Error && error.constructor === Error
        ? error.message
        : "MEDIA_PREPARE_FAILED.",
  );
  process.exitCode = 1;
}
