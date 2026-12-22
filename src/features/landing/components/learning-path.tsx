"use client";

import Image from "next/image";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  replay,
  rovingKeyTarget,
  useCompactLayout,
  useDocumentVisible,
  useMediaQuery,
} from "../hooks";

type Step = {
  title: string;
  text: string;
  brief: string;
  icon: ReactNode;
};

const STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

const STEPS: Step[] = [
  {
    title: "Fachgebiet wählen",
    text: "Starte mit der Zahnanatomie oder spring direkt in Parodontologie, Prothetik oder Radiologie.",
    brief: "Wählen",
    icon: (
      <path d="M3 6h7a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H3zM21 6h-7a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h7z" />
    ),
  },
  {
    title: "Lesen & markieren",
    text: "Markiere Kernaussagen auf Lernkarten, sieh dir Abbildungen und Quellen an und speichere Lektionen für später.",
    brief: "Lesen",
    icon: <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />,
  },
  {
    title: "Fragen beantworten",
    text: "Teste dein Wissen mit drei Fragetypen. Für jede Lektion erhältst du 20 XP, für jede richtige Antwort 5 XP extra.",
    brief: "Üben",
    icon: <path d="M20 6 9 17l-5-5" />,
  },
];

const TOUR_INTERVAL = 7500;

/** "Dein Lernpfad" section: tabbed steps, auto tour and the lesson previews. */
export function LearningPath() {
  const [stepIndex, setStepIndex] = useState(0);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [inView, setInView] = useState(false);
  const [canTour, setCanTour] = useState(true);
  const compact = useCompactLayout();
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const visible = useDocumentVisible();

  const gridRef = useRef<HTMLDivElement>(null);
  const stepsRef = useRef<HTMLDivElement>(null);
  const infoRef = useRef<HTMLParagraphElement>(null);
  const tourRef = useRef<HTMLButtonElement>(null);
  const stepButtons = useRef<Array<HTMLButtonElement | null>>([]);
  const panels = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid || !("IntersectionObserver" in window)) {
      setCanTour(false);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => setInView(entries[0].intersectionRatio >= 0.55),
      { threshold: 0.55 },
    );
    observer.observe(grid);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (reduced) setAutoAdvance(false);
  }, [reduced]);

  useEffect(() => {
    if (!autoAdvance || !inView || compact || reduced || !visible) return;
    const timer = window.setTimeout(
      () => setStepIndex((value) => (value + 1) % STEPS.length),
      TOUR_INTERVAL,
    );
    return () => window.clearTimeout(timer);
  }, [autoAdvance, inView, compact, reduced, visible, stepIndex]);

  useEffect(() => {
    stepsRef.current?.style.setProperty(
      "--step",
      String(stepIndex / (STEPS.length - 1)),
    );
    replay(panels.current[stepIndex]);
    replay(infoRef.current);
  }, [stepIndex]);

  function selectStep(
    index: number,
    options: { focus?: boolean; scroll?: boolean } = {},
  ) {
    setStepIndex(index);
    if (options.focus) stepButtons.current[index]?.focus({ preventScroll: true });
    if (options.scroll) gridRef.current?.scrollIntoView({ block: "nearest" });
  }

  function onStepKeyDown(event: KeyboardEvent, index: number) {
    const target = rovingKeyTarget(event, index, STEPS.length);
    if (target === null) return;
    event.preventDefault();
    selectStep(target, { focus: true });
  }

  // Any interaction inside the path stops the automatic tour, except on its button.
  function pauseOnInteraction(event: { target: EventTarget | null }) {
    const target = event.target as Node | null;
    if (target && tourRef.current?.contains(target)) return;
    setAutoAdvance(false);
  }

  return (
    <section className="block" id="lernpfad">
      <div className="wrap">
        <div className="sh">
          <span className="eyebrow">
            <i />
            DEIN LERNPFAD
          </span>
          <h2>
            Von außen nach innen.
            <br />
            Schritt für Schritt.
          </h2>
          <p>
            Wähle ein Fachgebiet und arbeite dich in kurzen Lektionen durch die
            Kapitel. Jede abgeschlossene Lektion schaltet die nächste frei.
          </p>
        </div>
        <div
          ref={gridRef}
          className="path-grid"
          onFocus={(event) => pauseOnInteraction(event)}
          onPointerDown={(event) => pauseOnInteraction(event)}
          onClick={(event) => pauseOnInteraction(event)}
        >
          <div
            ref={stepsRef}
            className="steps"
            role="tablist"
            aria-label="Lernschritte"
            aria-orientation={compact ? "horizontal" : "vertical"}
          >
            {STEPS.map((step, index) => (
              <button
                key={step.title}
                ref={(element) => {
                  stepButtons.current[index] = element;
                }}
                id={`steps-tab-${index}`}
                className="step"
                role="tab"
                aria-selected={stepIndex === index}
                aria-controls={`p${index}`}
                tabIndex={stepIndex === index ? 0 : -1}
                onClick={() => selectStep(index)}
                onKeyDown={(event) => onStepKeyDown(event, index)}
              >
                <span className="si">
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    strokeWidth="2.4"
                    aria-hidden="true"
                    {...STROKE}
                  >
                    {step.icon}
                  </svg>
                </span>
                <span className="step-copy">
                  <strong>{step.title}</strong>
                  <span>{step.text}</span>
                </span>
                <span className="brief">{step.brief}</span>
              </button>
            ))}
          </div>

          <div className="path-visual">
            <button
              ref={tourRef}
              className="tour"
              aria-label="Lernschritte automatisch wechseln"
              aria-pressed={autoAdvance}
              hidden={!canTour}
              onClick={() => setAutoAdvance((value) => !value)}
            >
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
                <path className="pause" d="M6 5h3v14H6zM15 5h3v14h-3z" />
                <path className="play" d="M7 5v14l11-7z" />
              </svg>
            </button>
            <p ref={infoRef} className="step-info">
              {STEPS[stepIndex].text}
            </p>

            <div
              ref={(element) => {
                panels.current[0] = element;
              }}
              className={`path-panel${stepIndex === 0 ? " active" : ""}`}
              id="p0"
              role="tabpanel"
              hidden={stepIndex !== 0}
              aria-labelledby="steps-tab-0"
            >
              <ChapterPanel onOpenLesson={() => selectStep(1, { focus: true, scroll: true })} />
            </div>

            <div
              ref={(element) => {
                panels.current[1] = element;
              }}
              className={`path-panel${stepIndex === 1 ? " active" : ""}`}
              id="p1"
              role="tabpanel"
              hidden={stepIndex !== 1}
              aria-labelledby="steps-tab-1"
            >
              <ReadPanel onNext={() => selectStep(2, { focus: true, scroll: true })} />
            </div>

            <div
              ref={(element) => {
                panels.current[2] = element;
              }}
              className={`path-panel${stepIndex === 2 ? " active" : ""}`}
              id="p2"
              role="tabpanel"
              hidden={stepIndex !== 2}
              aria-labelledby="steps-tab-2"
            >
              <ResultPanel />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function ChapterPanel({ onOpenLesson }: { onOpenLesson: () => void }) {
  return (
    <>
      <div className="unit">
        <span>
          <small>KAPITEL 1 · ZAHNANATOMIE</small>
          <strong>Den Zahn verstehen</strong>
        </span>
        <svg
          width="26"
          height="26"
          viewBox="0 0 24 24"
          strokeWidth="2.2"
          aria-hidden="true"
          {...STROKE}
        >
          <path d="M3 6h7a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H3zM21 6h-7a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h7z" />
        </svg>
      </div>
      <div className="nodes" aria-label="Lektionen im Kapitel">
        {[0, 1].map((key) => (
          <span key={key} className="node done" aria-label="Abgeschlossen">
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              strokeWidth="3"
              aria-hidden="true"
              {...STROKE}
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </span>
        ))}
        <button
          className="node current"
          aria-label="Aktuelle Lektion öffnen"
          onClick={onOpenLesson}
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M8 5v14l11-7z" />
          </svg>
        </button>
        {[0, 1].map((key) => (
          <span key={key} className="node" aria-label="Gesperrt">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              strokeWidth="2.6"
              aria-hidden="true"
              {...STROKE}
            >
              <rect x="5" y="11" width="14" height="10" rx="2" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
          </span>
        ))}
        <svg className="connection" viewBox="0 0 260 370" aria-hidden="true">
          <path d="M130 33C30 120 4 217 170 337" pathLength={1} />
          <path d="M130 33Q59 97 50 185" pathLength={1} />
        </svg>
        <span className="start-tag">START</span>
      </div>
      <Image
        className="path-rabbit"
        src="/landing/img/course.webp"
        width={310}
        height={413}
        sizes="(max-width: 960px) 70vw, 310px"
        loading="lazy"
        alt=""
      />
    </>
  );
}

function ReadPanel({ onNext }: { onNext: () => void }) {
  const [highlighted, setHighlighted] = useState(true);
  const [bookmarked, setBookmarked] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);

  return (
    <div className="read-card">
      <span className="tag">LEKTION 3 · PULPA</span>
      <h4>Die Zonen der Pulpa</h4>
      <p>
        Von außen nach innen: Die
        <mark className={highlighted ? undefined : "off"}>
          Odontoblastenschicht
        </mark>{" "}
        liegt direkt am Dentin, gefolgt von der zellarmen Zone, der zellreichen
        Zone und dem Pulpakern.
      </p>
      <Image
        src="/landing/img/pulp-zones.webp"
        loading="lazy"
        width={400}
        height={220}
        sizes="(max-width: 960px) 90vw, 400px"
        alt="Mikroskopaufnahme der vier Zonen der Pulpa"
      />
      <div className="tools">
        <button
          aria-pressed={highlighted}
          onClick={() => setHighlighted((value) => !value)}
        >
          {highlighted ? "Markiert" : "Markieren"}
        </button>
        <button
          aria-pressed={bookmarked}
          onClick={() => setBookmarked((value) => !value)}
        >
          {bookmarked ? "Gespeichert" : "Speichern"}
        </button>
        <button
          aria-expanded={sourcesOpen}
          aria-controls="source-info"
          onClick={() => setSourcesOpen((value) => !value)}
        >
          Quellen
        </button>
      </div>
      <p id="source-info" hidden={!sourcesOpen}>
        In der Lektion findest du hier die Quellen zum Nachlesen. Die Vorschau
        enthält keine Quellenangaben.
      </p>
      <button className="next-step" onClick={onNext}>
        Zum Ergebnis
        <svg className="icon" aria-hidden="true">
          <use href="#arrow" />
        </svg>
      </button>
    </div>
  );
}

const RESULT_STATS = [
  { label: "XP", value: "+35" },
  { label: "RICHTIG", value: "100%" },
  { label: "SERIE", value: "8 Tage" },
];

function ResultPanel() {
  return (
    <div className="result" style={{ marginTop: "auto", marginBottom: "auto" }}>
      <Image
        src="/landing/img/pro.webp"
        alt=""
        width={540}
        height={304}
        sizes="(max-width: 960px) 90vw, 420px"
        loading="lazy"
      />
      <h4>Gut gemacht!</h4>
      <p>Lektion abgeschlossen. Die nächste ist freigeschaltet.</p>
      <div className="stats">
        {RESULT_STATS.map((stat, index) => (
          <div
            key={stat.label}
            style={{ "--item-delay": `${130 + index * 65}ms` } as CSSProperties}
          >
            <small>{stat.label}</small>
            {stat.value}
          </div>
        ))}
      </div>
      <a className="btn btn-primary" href="#uebung">
        Fragen ausprobieren
      </a>
    </div>
  );
}
