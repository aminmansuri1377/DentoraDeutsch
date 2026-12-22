"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { REVIEW_CARDS } from "../content";
import { replay } from "../hooks";
import { useReview } from "../review";

const STROKE_PROPS = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: "2.6",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

const STUDY_TOOLS = [
  {
    label: "Wiederholungskarten",
    icon: (
      <>
        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
        <path d="M3 3v5h5" />
      </>
    ),
  },
  {
    label: "Gespeicherte Fragen",
    icon: <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />,
  },
  {
    label: "Markierungen",
    icon: <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />,
  },
  {
    label: "Volltextsuche",
    icon: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </>
    ),
  },
];

/** "Wiederholen, was zählt" card. Its content is driven by wrong answers in the demos. */
export function ReviewCard() {
  const { index, missed, open, sequence, toggle, next } = useReview();
  const cardRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);
  const card = REVIEW_CARDS[index];

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    replay(cardRef.current);
  }, [sequence]);

  return (
    <article
      className="card c-narrow dark rv"
      id="wiederholung"
      tabIndex={-1}
      style={{ "--delay": "65ms" } as CSSProperties}
    >
      <h3>Wiederholen, was zählt.</h3>
      <p>
        Falsch beantwortete Fragen landen automatisch in deinen
        Wiederholungskarten. So übst du gezielt, was noch nicht sitzt.
      </p>
      <div ref={cardRef} className="review">
        <span aria-live="polite">
          {missed
            ? "Zuletzt falsch beantwortet"
            : `Wiederholung · ${index + 1} von ${REVIEW_CARDS.length}`}
        </span>
        <p>{card.question}</p>
        <button aria-expanded={open} aria-controls="solution" onClick={toggle}>
          {open ? "Antwort ausblenden" : "Antwort zeigen"}
        </button>
        <button
          className="next-review"
          aria-label="Nächste Wiederholungskarte"
          onClick={next}
        >
          <svg className="icon" aria-hidden="true">
            <use href="#arrow" />
          </svg>
        </button>
        <p id="solution" hidden={!open}>
          {card.answer}
        </p>
      </div>
      <details>
        <summary>Weitere Lernhilfen</summary>
        <div className="mini-list">
          {STUDY_TOOLS.map((tool) => (
            <div key={tool.label}>
              <span className="ic">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  {...STROKE_PROPS}
                >
                  {tool.icon}
                </svg>
              </span>
              {tool.label}
            </div>
          ))}
        </div>
      </details>
    </article>
  );
}
