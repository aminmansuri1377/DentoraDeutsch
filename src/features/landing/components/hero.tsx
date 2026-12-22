"use client";

import Image from "next/image";
import { useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { QUIZ, QUIZ_OPTIONS } from "../content";
import { rovingKeyTarget } from "../hooks";
import { useReview } from "../review";

type Feedback = { kind: "ok" | "no"; text: string } | null;

/** Hero with the interactive sample question and the pulpa micrograph dialog. */
export function Hero() {
  return (
    <section className="hero">
      <div className="wrap hero-grid">
        <HeroCopy />
        <HeroStage />
      </div>
    </section>
  );
}

function HeroCopy() {
  return (
    <div className="hero-copy">
      <span className="eyebrow rv">
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m2 9 10-5 10 5-10 5zm4 2v6q6 4 12 0v-6m4-2v7" />
        </svg>
        DEIN WISSEN. DEIN TEMPO.
      </span>
      <h1 className="rv">
        Zahnmedizin.
        <br />
        Jeden Tag ein
        <br />
        <span className="hl">
          Stück{" "}
          <span>
            besser.
            <svg viewBox="0 0 240 22" preserveAspectRatio="none" aria-hidden="true">
              <path
                d="M4 14Q94 -4 229 8Q257 16 219 15Q110 10 9 22Q-4 22 4 14"
                fill="#77dfc0"
              />
            </svg>
          </span>
        </span>
        <span className="hero-sparks" aria-hidden="true">
          <svg>
            <use href="#sparkle" />
          </svg>
          <svg>
            <use href="#sparkle" />
          </svg>
        </span>
      </h1>
      <p className="lead rv">
        <span className="short-lead">
          Kurze Lektionen und echte Prüfungsfragen aus 17 Fachgebieten.
        </span>
        <span className="long-lead">
          Kurze Lektionen, echte Prüfungsfragen und ein Lernpfad durch 17
          Fachgebiete – von der Endodontologie bis zur Kieferorthopädie.
        </span>
      </p>
      <div className="hero-ctas rv">
        <a href="/anmelden" className="btn btn-primary">
          Kostenlos starten
          <svg className="icon" aria-hidden="true">
            <use href="#arrow" />
          </svg>
        </a>
        <a href="/demo" className="btn btn-ghost" aria-label="Demo ansehen">
          <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M6 4.5a1 1 0 0 1 1.5-.87l13 7.5a1 1 0 0 1 0 1.74l-13 7.5a1 1 0 0 1-1.5-.87z"
              fill="currentColor"
            />
          </svg>
          <span>
            Demo<span className="demo-long"> ansehen</span>
          </span>
        </a>
      </div>
      <p className="hero-note rv">
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" />
          <path d="m7.5 12 3 3 6-6" />
        </svg>
        Nur mit deiner E-Mail, ohne Passwort.
      </p>
    </div>
  );
}

function HeroStage() {
  return (
    <div className="stage" role="region" aria-label="Interaktive Beispielfrage">
      <StageArt />
      <div className="chip" aria-label="Beispiel: 7 Tage Serie">
        <svg aria-hidden="true">
          <use href="#fire" />
        </svg>
        7 Tage Serie
      </div>
      <div className="guide-note" aria-hidden="true">
        Probier’s aus!
        <svg
          viewBox="0 0 70 44"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M66 5Q21 0 10 38M3 24l6 15 16-6" />
        </svg>
      </div>
      <Image
        className="rabbit"
        src="/landing/img/guide.webp"
        width={465}
        height={800}
        sizes="(max-width: 959px) 120px, 220px"
        priority
        alt=""
      />
      <SampleQuiz />
    </div>
  );
}

function StageArt() {
  return (
    <svg className="stage-art" viewBox="0 0 760 610" aria-hidden="true">
      <path
        fill="#e8dcfc"
        d="M87 220C148 4 499 4 628 139S722 469 550 539 137 579 80 422Q48 325 87 220"
      />
      <path
        d="M73 328C-6 163 222-26 445 37S809 361 648 485 193 692 67 402"
        fill="none"
        stroke="#c9adef"
        strokeDasharray="7 10"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <g fill="#ac80ec">
        <use href="#sparkle" x="44" y="105" width="38" height="44" />
        <use href="#sparkle" x="27" y="140" width="16" height="16" />
        <use href="#sparkle" x="690" y="276" width="29" height="29" />
      </g>
      <g fill="#63d9b6">
        <use href="#sparkle" x="57" y="432" width="29" height="33" />
        <use href="#sparkle" x="619" y="151" width="37" height="40" />
      </g>
      <g
        transform="translate(653 59) rotate(21)"
        stroke="#b69ae8"
        strokeWidth="1.6"
        fill="none"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <use href="#tooth" width="51" height="51" />
      </g>
      <circle cx="21" cy="373" r="6" fill="#c3a6f3" />
      <circle cx="671" cy="176" r="6" fill="#b49be6" />
    </svg>
  );
}

function SampleQuiz() {
  const review = useReview();
  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [hearts, setHearts] = useState(5);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const checkRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const correct = feedback?.kind === "ok";
  const progress = checked && correct ? 80 : 60;

  function selectOption(index: number) {
    if (checked) return;
    setSelected(index);
    optionRefs.current[index]?.focus({ preventScroll: true });
  }

  function onOptionKeyDown(event: KeyboardEvent, index: number) {
    const target = rovingKeyTarget(event, index, QUIZ_OPTIONS.length);
    if (target === null) return;
    event.preventDefault();
    selectOption(target);
  }

  function onCheck() {
    if (checked) {
      setSelected(null);
      setChecked(false);
      setFeedback(null);
      if (hearts === 0) setHearts(5);
      optionRefs.current[0]?.focus({ preventScroll: true });
      return;
    }
    if (selected === null) return;
    setChecked(true);
    if (QUIZ_OPTIONS[selected].correct) {
      setFeedback({
        kind: "ok",
        text: "Richtig! +5 XP. Odontoblasten bilden das Dentin.",
      });
    } else {
      setFeedback({
        kind: "no",
        text: "Richtig ist B: Odontoblasten. Die Frage ist jetzt in deiner Wiederholung.",
      });
      setHearts((value) => Math.max(0, value - 1));
      review.show(0, true);
    }
    requestAnimationFrame(() => {
      const button = checkRef.current;
      if (button && button.getBoundingClientRect().bottom > window.innerHeight)
        button.scrollIntoView({ block: "nearest" });
    });
  }

  const openMicrograph = () => dialogRef.current?.showModal();

  const closeOnBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog || event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    )
      dialog.close();
  };

  return (
    <>
      <div className="quiz">
        <div className="app-top">
          <span>Frage 3/5</span>
          <div
            className="bar"
            role="progressbar"
            aria-label="Lektionsfortschritt"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
          >
            <span style={{ transform: `scaleX(${progress / 100})` }} />
          </div>
          <span
            className="hearts"
            role="img"
            aria-label={hearts === 1 ? "1 Herz" : `${hearts} Herzen`}
          >
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 21S1.5 14.6 1.5 8.5A5.8 5.8 0 0 1 12 5a5.8 5.8 0 0 1 10.5 3.5C22.5 14.6 12 21 12 21Z" />
            </svg>
            <span>{hearts}</span>
          </span>
        </div>
        <div className="q-wrap">
          <div className="question">
            <div>
              <span className="q-kind">ENDODONTOLOGIE</span>
              <p id="quiz-title" className="q-title">
                {QUIZ.title}
              </p>
            </div>
            <button
              className="q-img"
              aria-label="Mikroskopbild der Pulpa vergrößern"
              aria-haspopup="dialog"
              aria-controls="micrograph"
              onClick={openMicrograph}
            >
              <ToothMicrograph />
              <span className="zoom">
                <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="10" cy="10" r="7" />
                  <path d="m16 16 5 5M7 10h6m-3-3v6" />
                </svg>
              </span>
            </button>
          </div>
          <div
            className="options"
            role="radiogroup"
            aria-labelledby="quiz-title"
            id="opts"
          >
            {QUIZ_OPTIONS.map((option, index) => {
              const isSelected = selected === index;
              const classes = [
                "opt",
                isSelected ? "sel" : "",
                checked && option.correct ? "right" : "",
                checked && isSelected && !option.correct ? "wrong" : "",
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <button
                  key={option.key}
                  ref={(element) => {
                    optionRefs.current[index] = element;
                  }}
                  className={classes}
                  role="radio"
                  aria-checked={isSelected}
                  disabled={checked}
                  tabIndex={isSelected || (selected === null && index === 0) ? 0 : -1}
                  onClick={() => selectOption(index)}
                  onKeyDown={(event) => onOptionKeyDown(event, index)}
                >
                  <span className="k">{option.key}</span>
                  {option.label}
                </button>
              );
            })}
          </div>
          <div className="q-foot">
            <div className="feedback" id="fb" role="status" aria-live="polite">
              {feedback && (
                <>
                  {feedback.text}
                  {feedback.kind === "no" && (
                    <a
                      className="review-link"
                      href="#wiederholung"
                      onClick={() => review.show(0, true)}
                    >
                      Zur Wiederholung
                    </a>
                  )}
                </>
              )}
            </div>
            <button
              ref={checkRef}
              className={`check${selected !== null && !checked ? " ready" : ""}`}
              disabled={selected === null && !checked}
              onClick={onCheck}
            >
              {checked
                ? hearts === 0
                  ? "Vorschau neu starten"
                  : "Noch einmal versuchen"
                : "Prüfen"}
            </button>
          </div>
        </div>
        <div
          className={`xp-pop${checked && correct ? " show" : ""}`}
          aria-hidden="true"
        >
          +5 XP
        </div>
      </div>

      <dialog
        ref={dialogRef}
        id="micrograph"
        aria-labelledby="micro-title"
        onClick={closeOnBackdrop}
      >
        <header>
          <h2 id="micro-title">Die Zonen der Pulpa</h2>
          <form method="dialog">
            <button aria-label="Schließen">×</button>
          </form>
        </header>
        <Image
          src="/landing/img/pulp-zones.webp"
          width={400}
          height={220}
          sizes="(max-width: 960px) 90vw, 400px"
          alt="Mikroskopaufnahme mit Beschriftung der Pulpazonen"
        />
        <p>Betrachte die Schichten vom Dentin bis zum Pulpakern.</p>
      </dialog>
    </>
  );
}

function ToothMicrograph() {
  return (
    <svg viewBox="0 0 146 143" aria-hidden="true">
      <defs>
        <linearGradient id="enamel" x2=".85" y2=".8">
          <stop stopColor="#fff" />
          <stop offset=".4" stopColor="#fafcff" />
          <stop offset=".69" stopColor="#e2e6fb" />
          <stop offset="1" stopColor="#adb6e2" />
        </linearGradient>
        <linearGradient id="dentin" x2=".18" y2="1">
          <stop stopColor="#ffc96f" />
          <stop offset=".46" stopColor="#ffedbd" />
          <stop offset="1" stopColor="#f0af60" />
        </linearGradient>
        <linearGradient id="pulp" x2=".4" y2="1">
          <stop stopColor="#ec4e6e" />
          <stop offset=".48" stopColor="#ff9090" />
          <stop offset="1" stopColor="#e33a57" />
        </linearGradient>
        <radialGradient id="shadow">
          <stop stopColor="#7f59c6" stopOpacity=".28" />
          <stop offset="1" stopColor="#7f59c6" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="74" cy="69" r="62" fill="#e9defe" />
      <ellipse fill="url(#shadow)" cx="78" cy="132" rx="55" ry="8" />
      <g
        transform="rotate(10 72 72)"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M71 17C34-1 8 24 23 56c11 21 9 54 23 72 5 7 10 4 12-6 3-20 8-41 15-41 8 0 13 31 15 42 1 9 8 12 14 3 11-16 9-47 21-70 16-32-10-57-44-40q-5 3-8 1Z"
          fill="url(#enamel)"
          stroke="#c8c8e5"
          strokeWidth="1.7"
        />
        <path d="M30 44Q26 13 58 18" stroke="white" strokeWidth="7" fill="none" />
        <path
          d="M72 30c-30-15-45-1-37 20 9 22 8 51 17 72 6-30 10-51 21-51s17 28 21 50c10-26 7-47 17-70 8-19-4-37-35-21Z"
          fill="url(#dentin)"
          stroke="#efb56d"
          strokeWidth="1.7"
        />
        <path
          d="M51 114C52 84 53 61 47 43q-1-7 6-1 17 15 38 1 10-8 6 3c-5 22-3 46-2 69-9-46-10-51-22-51-14 0-15 20-22 50Z"
          fill="url(#pulp)"
          stroke="#e94d67"
          strokeWidth="2"
        />
        <path
          d="M50 130C56 103 48 71 68 58l-8-6m36 78C90 98 100 70 77 57l8-6"
          stroke="#cf2e55"
          strokeWidth="2.5"
          fill="none"
        />
        <path
          d="M54 132C61 93 54 73 71 59m21 72C86 99 92 75 73 59"
          fill="none"
          stroke="#7d78ca"
          strokeWidth="2"
        />
      </g>
      <use href="#sparkle" width="21" height="21" x="8" y="25" fill="#b597ec" />
      <use href="#sparkle" width="15" height="15" x="119" y="82" fill="#ac8ce9" />
    </svg>
  );
}
