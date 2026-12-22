"use client";

import { useRef, type ReactNode, type WheelEvent } from "react";
import { SUBJECTS } from "../content";

const ICONS: ReactNode[] = [
  <>
    <use href="#tooth" />
    <path d="M8 8q4 7 8 0m-4 3v4" />
  </>,
  <>
    <use href="#tooth" />
    <path d="M2 12q5-3 10 0 5-3 10 0" />
  </>,
  <>
    <rect x="3" y="5" width="18" height="14" rx="5" />
    <path d="M1 12h22M8 5v14m8-14v14" />
    <rect x="10" y="10" width="4" height="4" rx="1" />
  </>,
  <>
    <use href="#tooth" />
    <path d="M9 8v.5m6-.5v.5m-5 2q2 2 4 0" />
  </>,
  <path d="M6 9 4 5Q4 1 12 3q8-2 8 2l-2 4ZM8 9l3 13h2l3-13m-9 5 10-2m-9 6 8-2" />,
  <path d="m3 6 9-4 9 4-9 4Zm2 2v9l7 4 7-4V8m-7 2v11" />,
  <use href="#tooth" />,
];

function Track({
  trackRef,
  hidden,
}: {
  trackRef?: React.Ref<HTMLDivElement>;
  hidden?: boolean;
}) {
  return (
    <div className="track" ref={trackRef} aria-hidden={hidden || undefined}>
      {SUBJECTS.map((subject, index) => (
        <span key={subject}>
          <svg className="icon" aria-hidden="true" viewBox="0 0 24 24">
            {ICONS[index % ICONS.length]}
          </svg>
          {subject}
        </span>
      ))}
    </div>
  );
}

/** Horizontally scrolling subject ticker that switches to manual scroll on interaction. */
export function SubjectMarquee() {
  const sectionRef = useRef<HTMLElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  function browse() {
    const section = sectionRef.current;
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    if (!section || !scroller || !track) return;
    if (section.classList.contains("manual")) return;
    const offset =
      scroller.getBoundingClientRect().left - track.getBoundingClientRect().left;
    section.classList.add("manual");
    scroller.scrollLeft = offset;
  }

  const onWheel = (event: WheelEvent) => {
    if (event.deltaX || event.shiftKey) browse();
  };

  return (
    <section
      ref={sectionRef}
      className="marquee"
      id="fachgebiete"
      aria-label="Fachgebiete"
    >
      <p>17 FACHGEBIETE · EIN LERNPFAD</p>
      <div
        ref={scrollerRef}
        className="specialties"
        tabIndex={0}
        role="region"
        aria-label="Alle Fachgebiete, seitlich scrollbar"
        onFocus={browse}
        onPointerDown={browse}
        onWheel={onWheel}
      >
        <Track trackRef={trackRef} />
        <Track hidden />
      </div>
    </section>
  );
}
