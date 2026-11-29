import "./load-env";
import { ensureCourseBucket } from "../src/server/media/course-storage";
try {
  await ensureCourseBucket();
  console.log("COURSE_STORAGE_OK: Öffentlicher Kursbild-Bucket vorhanden.");
} catch (error) {
  console.error(
    error instanceof Error
      ? error.message
      : "Kursbildspeicher konnte nicht eingerichtet werden.",
  );
  process.exitCode = 1;
}
