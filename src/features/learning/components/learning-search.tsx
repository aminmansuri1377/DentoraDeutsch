"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronRight, LockKeyhole, Search, X } from "lucide-react";
import { useTRPC } from "@/trpc/provider";
import { useDebounced } from "@/hooks/use-debounced";
import { searchActive, searchHref, searchTerm } from "../search";
import styles from "./learning-search.module.css";

export type SearchPick = {
  courseId?: string;
  chapterId?: string;
  lessonId?: string;
};

/** Search bar of the learner home. The term lives in `?q=`. */
export function LearningSearch({
  onPick,
  prefix = "",
}: {
  onPick: (pick: SearchPick) => void;
  prefix?: string;
}) {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const params = useSearchParams();
  const api = useTRPC();
  const paramTerm = searchTerm(params.get("q"));
  const [term, setTerm] = useState(paramTerm);
  // Clear and back/forward skip the debounce delay for the request.
  const [instant, setInstant] = useState<{ term: string } | null>(null);
  // Back/forward only changes the query string, never the stored state.
  // Our own writes keep the same trimmed term, so the input stays untouched.
  const lastParam = useRef(paramTerm);
  useEffect(() => {
    if (lastParam.current === paramTerm) return;
    lastParam.current = paramTerm;
    setTerm(paramTerm);
    setInstant({ term: paramTerm });
  }, [paramTerm]);

  // One debounced value drives both the request and the URL write.
  const debounced = useDebounced(term.trim(), 300);
  const query = instant?.term === term.trim() ? instant.term : debounced;
  const enabled = searchActive(query);
  const hits = useQuery({
    ...api.learning.search.queryOptions({ query }),
    enabled,
    retry: 0,
    // Keep the old hits on screen while the next term loads.
    placeholderData: keepPreviousData,
  });

  // The URL follows the debounced term, so typing adds no history entries.
  useEffect(() => {
    if (debounced === lastParam.current) return;
    lastParam.current = debounced;
    routerRef.current.replace(searchHref(debounced), { scroll: false });
  }, [debounced]);

  function update(value: string) {
    setInstant(null);
    setTerm(value);
  }
  // Clearing applies at once, without waiting for the debounce.
  function clear() {
    setTerm("");
    setInstant({ term: "" });
    lastParam.current = "";
    routerRef.current.replace(searchHref(""), { scroll: false });
  }
  function choose(pick: SearchPick, href?: string) {
    clear();
    if (href) router.push(href);
    else onPick(pick);
  }

  const groups = hits.data
    ? [
        {
          key: "courses",
          title: "Kurse",
          items: hits.data.courses.map((course) => ({
            id: course.id,
            title: course.title,
            crumb: course.specialtyTitle,
            badge: course.locked ? "Zugang nötig" : undefined,
            onChoose: () => choose({ courseId: course.id }),
          })),
        },
        {
          key: "chapters",
          title: "Kapitel",
          items: hits.data.chapters.map((chapter) => ({
            id: chapter.id,
            title: chapter.title,
            crumb: `${chapter.specialtyTitle} › ${chapter.courseTitle}`,
            badge: undefined,
            onChoose: () =>
              choose({ courseId: chapter.courseId, chapterId: chapter.id }),
          })),
        },
        {
          key: "lessons",
          title: "Lektionen",
          items: hits.data.lessons.map((lesson) => ({
            id: lesson.id,
            title: lesson.title,
            crumb: `${lesson.specialtyTitle} › ${lesson.courseTitle} › ${lesson.chapterTitle}`,
            badge: lesson.available ? undefined : "In Vorbereitung",
            onChoose: () =>
              lesson.available
                ? choose(
                    { lessonId: lesson.id },
                    `${prefix}/lektion/${lesson.id}`,
                  )
                : undefined,
          })),
        },
      ].filter((group) => group.items.length)
    : [];

  return (
    <div className={styles.search}>
      <form
        role="search"
        className={styles.field}
        onSubmit={(event) => event.preventDefault()}
      >
        <Search size={17} aria-hidden="true" />
        <input
          type="search"
          value={term}
          aria-label="Kurs, Kapitel oder Lektion suchen"
          placeholder="Kurs, Kapitel oder Lektion suchen …"
          onChange={(event) => update(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") clear();
          }}
        />
        {term && (
          <button
            type="button"
            className={styles.clear}
            aria-label="Suche löschen"
            onClick={clear}
          >
            <X size={16} />
          </button>
        )}
      </form>
      {enabled && (
        <div className={styles.results} aria-live="polite">
          {hits.isPending ? (
            <p className={styles.state}>Suche läuft …</p>
          ) : hits.error ? (
            <p className={styles.state} role="alert">
              Die Suche ist gerade nicht möglich. Bitte versuche es erneut.
            </p>
          ) : !groups.length ? (
            <p className={styles.state}>Keine Treffer für „{query}“</p>
          ) : (
            groups.map((group) => (
              <section key={group.key} aria-label={group.title}>
                <h2 className={styles.groupTitle}>{group.title}</h2>
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={styles.hit}
                    onClick={item.onChoose}
                    disabled={group.key === "lessons" && Boolean(item.badge)}
                  >
                    <span className={styles.hitText}>
                      <strong>{item.title}</strong>
                      <small>{item.crumb}</small>
                    </span>
                    {item.badge ? (
                      <span className={styles.badge}>
                        {group.key === "lessons" ? (
                          <LockKeyhole size={12} aria-hidden="true" />
                        ) : null}
                        {item.badge}
                      </span>
                    ) : (
                      <ChevronRight size={16} aria-hidden="true" />
                    )}
                  </button>
                ))}
              </section>
            ))
          )}
        </div>
      )}
    </div>
  );
}
