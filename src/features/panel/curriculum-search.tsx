"use client";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useTRPC } from "@/trpc/provider";
import { useDebounced } from "@/hooks/use-debounced";
import { Loading, ErrorNotice } from "@/components/ui/feedback";
import type { CurriculumHit } from "@/server/panel/curriculum";

const typeLabels: Record<CurriculumHit["type"], string> = {
  Specialty: "Fachgebiet",
  Course: "Kurs",
  Chapter: "Kapitel",
  Lesson: "Lektion",
};

function breadcrumb(hit: CurriculumHit) {
  const parts =
    hit.type === "Lesson"
      ? [hit.specialtyTitle, hit.courseTitle, hit.chapterTitle]
      : hit.type === "Chapter"
        ? [hit.specialtyTitle, hit.courseTitle]
        : hit.type === "Course"
          ? [hit.specialtyTitle]
          : [];
  return parts.filter(Boolean).join(" › ");
}

/** Server-side search over courses, chapters and lessons, hidden items included. */
export function CurriculumSearch({
  onSelect,
}: {
  onSelect: (hit: CurriculumHit) => void;
}) {
  const api = useTRPC();
  const [term, setTerm] = useState("");
  const query = useDebounced(term.trim(), 300);
  const enabled = query.length >= 2;
  const hits = useQuery({
    ...api.panel.curriculumSearch.queryOptions({ query }),
    enabled,
    placeholderData: keepPreviousData,
  });

  return (
    <section className="panel-data-card curriculum-search">
      <h2>Im Lehrplan suchen</h2>
      <label className="curriculum-search-input">
        <Search size={18} />
        <input
          type="search"
          aria-label="Kurse, Kapitel und Lektionen suchen"
          placeholder="Kurs, Kapitel oder Lektion suchen …"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
        />
      </label>
      <p className="curriculum-search-hint">
        Findet auch versteckte Einträge und Entwürfe. Mindestens 2 Zeichen.
      </p>
      {!enabled ? null : hits.isPending ? (
        <Loading />
      ) : hits.error ? (
        <ErrorNotice message={hits.error.message} />
      ) : !hits.data.length ? (
        <p className="curriculum-search-empty">Keine Treffer</p>
      ) : (
        <ul className="curriculum-search-results">
          {hits.data.map((hit) => (
            <li key={`${hit.type}-${hit.id}`}>
              <button
                type="button"
                onClick={() => {
                  onSelect(hit);
                  setTerm("");
                }}
              >
                <span className="curriculum-search-main">
                  <strong>{hit.title}</strong>
                  <small>
                    {breadcrumb(hit) || "Lehrplan"} · {typeLabels[hit.type]}
                  </small>
                </span>
                <span className="curriculum-search-badges">
                  {hit.status && hit.status !== "PUBLISHED" && (
                    <span className="table-badge">Entwurf</span>
                  )}
                  {!hit.isVisible && (
                    <span className="table-badge">Versteckt</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
