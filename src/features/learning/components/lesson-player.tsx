"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { Bookmark, Lightbulb, ArrowRight, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ErrorNotice } from "@/components/ui/feedback";
import { LetterAnswer } from "./letter-answer";
import { StudyCard } from "./study-card";
import { lessonSequence, questionBodyContent } from "../content-tree";
import { RichContent } from "./rich-content";
import { LessonReferences, type ReferenceView } from "./lesson-references";
import styles from "./lesson-player.module.css";
type AnswerFeedback = {
  submittedText?: string | null;
  optionId: string;
  correct: boolean;
  explanation: string;
  explanationContent?: string | null;
};
export type LessonSession = {
  id: string;
  answers: (AnswerFeedback & { questionId: string })[];
};
export type LessonContent = {
  id: string;
  title: string;
  blocks: {
    id: string;
    stepPosition?: number | null;
    text: string;
    kind?: string;
    mediaUrl?: string | null;
    sourceUrl?: string | null;
  }[];
  questions: {
    id: string;
    stepPosition?: number | null;
    prompt: string;
    content?: string | null;
    kind?: string;
    letters?: string[];
    hint?: string | null;
    options: { id: string; text: string; content?: string | null }[];
  }[];
  references?: ReferenceView[];
};
export function LessonPlayer({
  lesson,
  onStart,
  onAnswer,
  onFinish,
  onBookmark,
  bookmarked = false,
  bookmarkLoading = false,
  demo = false,
  startPosition,
  renderTools,
}: {
  lesson: LessonContent;
  onStart: () => Promise<string | LessonSession>;
  onAnswer: (
    attemptId: string,
    questionId: string,
    optionId: string,
    submittedText?: string,
  ) => Promise<{
    optionId?: string;
    correct: boolean;
    explanation: string;
    explanationContent?: string | null;
    submittedText?: string | null;
  }>;
  onFinish: (id: string) => Promise<{ score: number; xp: number }>;
  onBookmark: (saved: boolean) => Promise<unknown>;
  bookmarked?: boolean;
  bookmarkLoading?: boolean;
  demo?: boolean;
  startPosition?: number;
  renderTools?: (context: {
    questionId?: string;
    blockId?: string;
    text?: string;
    lessonId: string;
    lessonTitle: string;
    position?: number;
    questionPrompt?: string;
  }) => React.ReactNode;
}) {
  const sequence = lessonSequence(lesson.blocks, lesson.questions);
  const [step, setStep] = useState(() => {
    if (startPosition == null) return 0;
    const index = sequence.findIndex((item) => item.position === startPosition);
    return index > 0 ? index : 0;
  }),
    [attempt, setAttempt] = useState<string>(),
    [word, setWord] = useState(""),
    [selected, setSelected] = useState<string>(),
    [answers, setAnswers] = useState<Record<string, AnswerFeedback>>({}),
    [result, setResult] = useState<{ score: number; xp: number }>(),
    [hint, setHint] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<string>(),
    [savedOverride, setSavedOverride] = useState<boolean | undefined>();
  const saved = savedOverride ?? bookmarked;
  const current = sequence[step];
  const block = current?.type === "block" ? current.item : undefined;
  const question = current?.type === "question" ? current.item : undefined;
  const feedback = question ? answers[question.id] : undefined;
  const bodyContent = question
    ? questionBodyContent(
        question.content,
        question.options.map((option) => option.text),
      )
    : null;
  const chosen = feedback?.optionId ?? selected;
  const acting = useRef(false);
  const total = sequence.length;
  if (!total)
    return (
      <ErrorNotice message="Diese Lektion enthält noch keine Lernschritte." />
    );
  async function ensureAttempt() {
    if (attempt) return attempt;
    const session = await onStart();
    const id = typeof session === "string" ? session : session.id;
    setAttempt(id);
    if (typeof session !== "string") {
      setAnswers(
        Object.fromEntries(
          session.answers.map((answer) => [answer.questionId, answer]),
        ),
      );
    }
    return id;
  }
  async function act(fn: () => Promise<void>) {
    if (acting.current) return;
    acting.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bitte erneut versuchen.");
    } finally {
      acting.current = false;
      setBusy(false);
    }
  }
  function scrollToTop() {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  }
  async function next() {
    await act(async () => {
      const id = await ensureAttempt();
      if (step + 1 === total) {
        setResult(await onFinish(id));
        scrollToTop();
        return;
      }
      setStep(step + 1);
      setSelected(undefined);
      setWord("");
      setHint(false);
      scrollToTop();
    });
  }
  if (result)
    return (
      <Card className="lesson-player result">
        <CheckCircle2 size={64} />
        <span className="eyebrow">DEIN NÄCHSTER SCHRITT IST GESCHAFFT</span>
        <h1>{result.score >= 60 ? "Gut gemacht!" : "Bleib neugierig!"}</h1>
        <p>
          {result.score}% richtig · +{result.xp} XP
        </p>
        <LessonReferences references={lesson.references ?? []} />
        <Link className="button primary" href={demo ? "/demo" : "/lernen"}>
          Zurück zum Lernpfad
        </Link>
      </Card>
    );
  return (
    <div className="lesson-player">
      <Link className="text-link" href={demo ? "/demo" : "/lernen"}>
        ← Zurück zum Lernpfad
      </Link>
      <div className="section-top">
        <h1>{lesson.title}</h1>
        <Button
          variant="ghost"
          aria-label={
            saved ? "Lektion aus Sammlung entfernen" : "Lektion speichern"
          }
          aria-pressed={saved}
          disabled={busy || bookmarkLoading}
          onClick={() =>
            act(async () => {
              const nextSaved = !saved;
              await onBookmark(nextSaved);
              setSavedOverride(nextSaved);
            })
          }
        >
          <Bookmark fill={saved ? "currentColor" : "none"} />
        </Button>
      </div>
      <div className={styles.stickyProgress}>
        <Progress value={(step / total) * 100} label="Lektionsfortschritt" />
        <p className={`muted small ${styles.stepLabel}`}>
          Schritt {step + 1} von {total}
        </p>
      </div>
      <Card>
        {block ? (
          <>
            <span className="eyebrow">WISSEN ENTDECKEN</span>
            <StudyCard
              text={block.text}
              kind={block.kind}
              mediaUrl={block.mediaUrl}
            />
            <LessonReferences
              references={(lesson.references ?? []).filter(
                (reference) =>
                  !reference.blockId || reference.blockId === block.id,
              )}
            />
            {block.sourceUrl && !lesson.references?.length && (
              <a
                className="text-link"
                href={block.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Quelle ansehen ↗
              </a>
            )}
          </>
        ) : question ? (
          <>
            <span className="eyebrow">DEIN WISSENSCHECK</span>
            {bodyContent ? (
              <RichContent value={bodyContent} fallback={question.prompt} />
            ) : (
              <h2>{question.prompt}</h2>
            )}
            {question.kind === "LETTER_ORDER" ? (
              <LetterAnswer
                key={question.id}
                letters={question.letters ?? []}
                disabled={!!feedback || busy}
                savedText={feedback?.submittedText}
                onChange={setWord}
              />
            ) : (
              <div
                className={`answers ${question.kind === "TRUE_FALSE" ? "answers-binary" : ""}`}
              >
                {question.options.map((o, i) => (
                  <button
                    key={o.id}
                    disabled={!!feedback || busy}
                    aria-pressed={chosen === o.id}
                    className={`answer ${chosen === o.id ? "chosen" : ""} ${feedback && chosen === o.id ? (feedback.correct ? "answer-correct" : "answer-incorrect") : ""}`}
                    onClick={() => setSelected(o.id)}
                  >
                    <span aria-hidden="true">
                      {String.fromCharCode(65 + i)}
                    </span>
                    <RichContent value={o.content} fallback={o.text} />
                  </button>
                ))}
              </div>
            )}
            {question.hint && (
              <>
                <Button variant="ghost" onClick={() => setHint(!hint)}>
                  <Lightbulb size={17} />
                  Kleiner Hinweis
                </Button>
                {hint && <p className="notice">{question.hint}</p>}
              </>
            )}
            {feedback && (
              <div
                role="status"
                className={`notice ${feedback.correct ? "success" : "error"}`}
              >
                <strong>
                  {feedback.correct ? "Richtig!" : "Noch nicht ganz."}
                </strong>
                <RichContent
                  value={feedback.explanationContent}
                  fallback={feedback.explanation}
                />
              </div>
            )}
          </>
        ) : null}
      </Card>
      {renderTools?.({
        questionId: question?.id,
        blockId: block?.id,
        text: block?.text,
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        position: current?.position,
        questionPrompt: question?.prompt,
      })}
      {error && <ErrorNotice message={error} />}
      <div className="lesson-actions">
        {step > 0 && block && (
          <Button
            variant="secondary"
            onClick={() => {
              setStep(step - 1);
              scrollToTop();
            }}
          >
            Zurück
          </Button>
        )}
        {question && !feedback ? (
          <Button
            disabled={
              busy ||
              (question.kind === "LETTER_ORDER"
                ? !word || Array.from(word).length !== question.letters?.length
                : !selected)
            }
            loading={busy}
            onClick={() =>
              act(async () => {
                const id = await ensureAttempt();
                const response =
                  question.kind === "LETTER_ORDER"
                    ? await onAnswer(id, question.id, "", word)
                    : await onAnswer(id, question.id, selected!);
                setAnswers((current) => ({
                  ...current,
                  [question.id]: {
                    ...response,
                    optionId: response.optionId ?? selected ?? "",
                  },
                }));
              })
            }
          >
            Antwort prüfen
          </Button>
        ) : (
          <Button disabled={busy} loading={busy} onClick={next}>
            {step + 1 === total ? "Lektion abschließen" : "Weiter"}
            <ArrowRight size={17} />
          </Button>
        )}
      </div>
    </div>
  );
}
