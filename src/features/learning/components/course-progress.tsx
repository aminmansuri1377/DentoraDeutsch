import { Progress } from "@/components/ui/progress";
import styles from "./course-progress.module.css";

/** Kept outside the short category selector so it can stick along the full path. */
export function CourseProgress({
  completed,
  total,
  title,
}: {
  completed: number;
  total: number;
  title: string;
}) {
  return (
    <section
      className={styles.stickyProgress}
      aria-label={`Lernfortschritt: ${title}`}
    >
      <Progress
        label="Fortschritt im Fachgebiet"
        value={total ? (completed / total) * 100 : 0}
      />
      <p className={styles.caption}>
        {completed} von {total} Lektionen abgeschlossen
      </p>
    </section>
  );
}
