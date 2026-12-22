"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  PUZZLE_LETTERS,
  PUZZLE_WORD,
  QUIZ,
  SINGLE_CHOICE_ANSWERS,
  TRUE_FALSE_ANSWERS,
} from "../content";
import { replay, rovingKeyTarget } from "../hooks";
import { useReview } from "../review";

type DemoKind = "tf" | "lo" | "single";

const TABS: ReadonlyArray<{ id: DemoKind; label: string }> = [
  { id: "tf", label: "Richtig / Falsch" },
  { id: "lo", label: "Buchstaben\u00ADrätsel" },
  { id: "single", label: "Einfach\u00ADauswahl" },
];

const HINT = "Tippe die Buchstaben in der richtigen Reihenfolge.";

/** "Drei Fragetypen" card with a live demo for each question type. */
export function QuestionTypesDemo() {
  const [kind, setKind] = useState<DemoKind>("tf");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const demoRef = useRef<HTMLDivElement>(null);
  const activeIndex = TABS.findIndex((tab) => tab.id === kind);

  useEffect(() => {
    replay(demoRef.current);
  }, [kind]);

  function select(index: number, focus = false) {
    setKind(TABS[index].id);
    if (focus) tabRefs.current[index]?.focus({ preventScroll: true });
  }

  function onTabKeyDown(event: KeyboardEvent, index: number) {
    const target = rovingKeyTarget(event, index, TABS.length);
    if (target === null) return;
    event.preventDefault();
    select(target, true);
  }

  return (
    <article
      className="card c-wide rv"
      id="uebung"
      style={{ "--delay": "0ms" } as CSSProperties}
    >
      <h3>Drei Fragetypen. Null Langeweile.</h3>
      <p>
        Übe für deine Prüfung. Erkennst du die richtige Antwort auch, wenn du
        den Begriff selbst zusammensetzen musst?
      </p>
      <div className="types" role="tablist" aria-label="Fragetypen">
        {TABS.map((tab, index) => (
          <button
            key={tab.id}
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            id={`types-tab-${index}`}
            role="tab"
            aria-selected={kind === tab.id}
            aria-controls="tdemo"
            tabIndex={kind === tab.id ? 0 : -1}
            onClick={() => select(index)}
            onKeyDown={(event) => onTabKeyDown(event, index)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div
        ref={demoRef}
        className="type-demo"
        id="tdemo"
        role="tabpanel"
        tabIndex={0}
        aria-labelledby={`types-tab-${activeIndex}`}
      >
        {kind === "lo" ? <PuzzleDemo /> : <ChoiceDemo single={kind === "single"} />}
      </div>
    </article>
  );
}

function ChoiceDemo({ single }: { single: boolean }) {
  const review = useReview();
  const [chosen, setChosen] = useState<number | null>(null);
  const [message, setMessage] = useState<{
    kind: "" | "ok" | "no";
    text: string;
  }>({ kind: "", text: "Wähle eine Antwort." });
  const question = single ? QUIZ.title : QUIZ.statement;
  const answers = single ? SINGLE_CHOICE_ANSWERS : TRUE_FALSE_ANSWERS;
  const wrongCard = single ? 0 : 1;

  function choose(index: number) {
    setChosen(index);
    if (index === 1) {
      setMessage({
        kind: "ok",
        text: "Richtig! +5 XP. Die Odontoblasten liegen direkt am Dentin.",
      });
    } else {
      setMessage({
        kind: "no",
        text: "Noch nicht ganz. Die Frage ist in deiner Wiederholung. Versuch es noch einmal.",
      });
      review.show(wrongCard, true);
    }
  }

  return (
    <>
      <p className="qq">{question}</p>
      <div className={`tf${single ? " single" : ""}`}>
        {answers.map((answer, index) => (
          <button
            key={answer}
            className={chosen === index ? (index === 1 ? "right" : "wrong") : ""}
            onClick={() => choose(index)}
          >
            {answer}
          </button>
        ))}
      </div>
      <DemoMessage kind={message.kind} text={message.text}>
        {message.kind === "no" && <ReviewLink card={wrongCard} />}
      </DemoMessage>
    </>
  );
}

function PuzzleDemo() {
  const review = useReview();
  const [picks, setPicks] = useState<number[]>([]);
  const letterRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const built = picks.map((index) => PUZZLE_LETTERS[index]);
  const complete = picks.length === PUZZLE_WORD.length;
  const solved = complete && built.join("") === PUZZLE_WORD;
  const failed = complete && !solved;

  let kind: "" | "ok" | "no" = "";
  let text = built.join(" ");
  if (picks.length === 0) text = HINT;
  if (solved) {
    kind = "ok";
    text = "Perfekt! PULPA ist richtig. +5 XP";
  }
  if (failed) text = "Fast! Setz das Rätsel zurück und versuch es noch einmal.";

  function pick(index: number, event: MouseEvent<HTMLButtonElement>) {
    if (picks.includes(index) || complete) return;
    const next = [...picks, index];
    setPicks(next);
    const word = next.map((value) => PUZZLE_LETTERS[value]).join("");
    if (next.length === PUZZLE_WORD.length && word !== PUZZLE_WORD)
      review.show(2, true);
    if (event.detail !== 0) return;
    // Keyboard activation: keep focus inside the letter bank.
    if (next.length < PUZZLE_WORD.length) {
      const nextEnabled = PUZZLE_LETTERS.findIndex(
        (_, position) => !next.includes(position),
      );
      letterRefs.current[nextEnabled]?.focus({ preventScroll: true });
    } else {
      letterRefs.current[PUZZLE_LETTERS.length]?.focus({ preventScroll: true });
    }
  }

  function reset() {
    setPicks([]);
    letterRefs.current[0]?.focus({ preventScroll: true });
  }

  return (
    <>
      <p className="qq">{QUIZ.puzzle}</p>
      <div className={`slots${solved ? " solved" : ""}`} aria-hidden="true">
        {PUZZLE_LETTERS.map((_, slot) => (
          <span
            key={slot}
            className={`slot${slot < built.length ? " filled" : ""}`}
          >
            {built[slot] ?? ""}
          </span>
        ))}
      </div>
      <div className="letters">
        {PUZZLE_LETTERS.map((letter, index) => (
          <button
            key={index}
            ref={(element) => {
              letterRefs.current[index] = element;
            }}
            className="letter"
            disabled={picks.includes(index)}
            onClick={(event) => pick(index, event)}
          >
            {letter}
          </button>
        ))}
        <button
          ref={(element) => {
            letterRefs.current[PUZZLE_LETTERS.length] = element;
          }}
          className="letter"
          data-r=""
          onClick={reset}
        >
          Zurücksetzen
        </button>
      </div>
      <DemoMessage kind={kind} text={text}>
        {failed && <ReviewLink card={2} />}
      </DemoMessage>
    </>
  );
}

function DemoMessage({
  kind,
  text,
  children,
}: {
  kind: "" | "ok" | "no";
  text: string;
  children?: ReactNode;
}) {
  return (
    <p className={`demo-msg${kind ? ` ${kind}` : ""}`} role="status">
      {text}
      {children}
    </p>
  );
}

function ReviewLink({ card }: { card: number }) {
  const review = useReview();
  return (
    <a
      className="review-link"
      href="#wiederholung"
      onClick={() => review.show(card, true)}
    >
      Zur Wiederholung
    </a>
  );
}
