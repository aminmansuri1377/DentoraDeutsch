"use client";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/provider";
import { Button } from "@/components/ui/button";
import { Loading, ErrorNotice } from "@/components/ui/feedback";
import type { PanelModel, PanelRecord } from "./types";
import { RecordEditor } from "./record-editor";
import { DeleteDialog } from "./delete-dialog";
import { contentText, parseContent } from "@/features/learning/content-tree";
import { enumLabels } from "./labels";
import { CurriculumSearch } from "./curriculum-search";
import { VisibilityConfirm } from "./visibility-confirm";
import type { CurriculumHit } from "@/server/panel/curriculum";

function recordLabel(record: PanelRecord) {
  if (record.values.kind === "CONTENT_TREE")
    return (
      contentText(
        parseContent(String(record.values.text ?? "")) ?? [],
      ).trim() || "Lernseite mit Abbildung"
    );
  if (record.values.kind === "STUDY_CARD") {
    try {
      return String(JSON.parse(String(record.values.text)).title);
    } catch {
      /* Plain text fallback below. */
    }
  }
  return String(
    record.values.title ??
      record.values.prompt ??
      record.values.citation ??
      record.values.text ??
      "Eintrag",
  );
}

export function CurriculumManager({ models }: { models: PanelModel[] }) {
  const api = useTRPC();
  const cache = useQueryClient();
  const tree = useQuery(api.panel.curriculum.queryOptions());
  const selects = useRef<HTMLDivElement>(null);
  const [specialtyId, setSpecialty] = useState(""),
    [courseId, setCourse] = useState(""),
    [chapterId, setChapter] = useState(""),
    [lessonId, setLesson] = useState("");
  const [tab, setTab] = useState<"blocks" | "questions" | "references">(
    "blocks",
  );
  const [questionId, setQuestion] = useState("");
  const [editor, setEditor] = useState<{
    model: string;
    record?: PanelRecord;
    initial?: Record<string, unknown>;
  }>();
  const [deletion, setDeletion] = useState<{
    model: string;
    record: PanelRecord;
  }>();
  const setVisibility = useMutation(
    api.panel.setLessonVisibility.mutationOptions(),
  );
  const setSpecialtyVisibility = useMutation(
    api.panel.setSpecialtyVisibility.mutationOptions(),
  );
  // Optimistic overrides keep the switch responsive until the server answers.
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [visibilityError, setVisibilityError] = useState("");
  const [confirmSpecialty, setConfirmSpecialty] = useState<string>();
  const visible = (id: string, fallback: boolean) => overrides[id] ?? fallback;
  async function applyVisibility(
    kind: "Specialty" | "Lesson",
    id: string,
    next: boolean,
  ) {
    setOverrides((current) => ({ ...current, [id]: next }));
    setBusy((current) => ({ ...current, [id]: true }));
    setVisibilityError("");
    try {
      if (kind === "Specialty")
        await setSpecialtyVisibility.mutateAsync({ id, isVisible: next });
      else await setVisibility.mutateAsync({ id, isVisible: next });
      await tree.refetch();
      // The Sichtbarkeit page shows the same state in its own query.
      await cache.invalidateQueries({
        queryKey: api.panel.specialtyVisibility.queryKey(),
      });
    } catch (error) {
      setOverrides((current) => {
        const { [id]: reverted, ...rest } = current;
        void reverted;
        return rest;
      });
      setVisibilityError(
        error instanceof Error
          ? error.message
          : "Sichtbarkeit konnte nicht geändert werden.",
      );
    } finally {
      setBusy((current) => {
        const { [id]: done, ...rest } = current;
        void done;
        return rest;
      });
    }
  }
  const specialty =
    tree.data?.find((item) => item.id === specialtyId) ?? tree.data?.[0];
  const course =
    specialty?.courses.find((item) => item.id === courseId) ??
    specialty?.courses[0];
  const chapter =
    course?.chapters.find((item) => item.id === chapterId) ??
    course?.chapters[0];
  const lesson =
    chapter?.lessons.find((item) => item.id === lessonId) ??
    chapter?.lessons[0];
  const confirmation = tree.data?.find((item) => item.id === confirmSpecialty);
  const content = useQuery(
    api.panel.curriculumLesson.queryOptions(
      { id: lesson?.id ?? "" },
      { enabled: !!lesson },
    ),
  );
  const question =
    content.data?.questions.find(
      (item) => item.record.values.id === questionId,
    ) ?? content.data?.questions[0];
  function selectHit(hit: CurriculumHit) {
    setSpecialty(hit.specialtyId ?? "");
    setCourse(hit.courseId ?? "");
    setChapter(hit.chapterId ?? "");
    setLesson(hit.type === "Lesson" ? hit.id : "");
    requestAnimationFrame(() =>
      selects.current?.scrollIntoView({ behavior: "smooth", block: "center" }),
    );
  }
  const edit = (model: string, record: PanelRecord) =>
    setEditor({ model, record });
  const nextPosition = (rows: PanelRecord[], field = "position") =>
    Math.max(0, ...rows.map((row) => Number(row.values[field] ?? 0))) + 1;
  const stepPosition = nextPosition(
    [
      ...(content.data?.blocks ?? []),
      ...(content.data?.questions.map((item) => item.record) ?? []),
    ],
    "stepPosition",
  );
  function rowList(model: string, rows: PanelRecord[]) {
    return (
      <div className="curriculum-records">
        {rows.length ? (
          rows.map((record) => (
            <article key={String(record.values.id)}>
              <div>
                <strong>
                  {String(
                    record.values.stepPosition ?? record.values.position ?? "",
                  )}{" "}
                  · {recordLabel(record).slice(0, 180)}
                </strong>
                <small>
                  {enumLabels[String(record.values.kind)] ??
                    (
                      {
                        CONTENT_TREE: "Lernseite",
                        STUDY_CARD: "Lernkarte",
                        TEXT: "Text",
                      } as Record<string, string>
                    )[String(record.values.kind)] ??
                    String(record.values.kind ?? "")}
                  {record.values.isCorrect === true
                    ? " · Richtige Antwort"
                    : ""}
                </small>
              </div>
              <div className="content-node-actions">
                <Button variant="secondary" onClick={() => edit(model, record)}>
                  Bearbeiten
                </Button>
                {model === "Question" && (
                  <Button
                    variant="secondary"
                    onClick={() => setQuestion(String(record.values.id))}
                  >
                    Antworten
                  </Button>
                )}
                <Button
                  variant="ghost"
                  onClick={() => setDeletion({ model, record })}
                >
                  Löschen
                </Button>
              </div>
            </article>
          ))
        ) : (
          <p>Noch keine Einträge.</p>
        )}
      </div>
    );
  }
  if (tree.isPending) return <Loading />;
  if (tree.error) return <ErrorNotice message={tree.error.message} />;
  return (
    <div className="panel-content curriculum-manager">
      <span className="eyebrow">LERNINHALTE</span>
      <h1>Lehrplan bearbeiten</h1>
      <p>
        Fachgebiet, Kapitel und Lektion auswählen. Die Änderungen erscheinen
        nach dem Speichern in der Lernplattform.
      </p>
      <CurriculumSearch onSelect={selectHit} />
      <div className="curriculum-selects" ref={selects}>
        <label>
          Fachgebiet
          <select
            value={specialty?.id ?? ""}
            onChange={(event) => {
              setSpecialty(event.target.value);
              setCourse("");
              setChapter("");
              setLesson("");
            }}
          >
            {tree.data.map((item) => (
              <option value={item.id} key={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Kurs
          <select
            value={course?.id ?? ""}
            onChange={(event) => {
              setCourse(event.target.value);
              setChapter("");
              setLesson("");
            }}
          >
            {specialty?.courses.map((item) => (
              <option value={item.id} key={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Kapitel
          <select
            value={chapter?.id ?? ""}
            onChange={(event) => {
              setChapter(event.target.value);
              setLesson("");
            }}
          >
            {course?.chapters.map((item) => (
              <option value={item.id} key={item.id}>
                {item.position}. {item.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Lektion
          <select
            value={lesson?.id ?? ""}
            onChange={(event) => setLesson(event.target.value)}
          >
            {chapter?.lessons.map((item) => (
              <option value={item.id} key={item.id}>
                {item.position}. {item.title}
                {visible(item.id, item.isVisible) ? "" : " · Versteckt"}
              </option>
            ))}
          </select>
        </label>
      </div>
      {/* <section className="panel-data-card">
        <h2>Sichtbarkeit der Fachgebiete</h2>
        <p>
          Versteckte Inhalte verschwinden aus der Lernplattform. Es wird nichts
          gelöscht: Fortschritt, Markierungen und Zertifikate bleiben
          gespeichert und kommen beim Einblenden zurück.
        </p>
        {visibilityError && <ErrorNotice message={visibilityError} />}
        <div className="curriculum-records">
          {tree.data.map((item) => {
            const shown = visible(item.id, item.isVisible);
            return (
              <article
                key={item.id}
                style={shown ? undefined : { opacity: 0.55 }}
              >
                <div>
                  <strong>
                    {item.title}
                    {shown ? "" : " · Versteckt"}
                  </strong>
                  <small>
                    {item.impact.courses} Kurse · {item.impact.chapters} Kapitel
                    · {item.impact.lessons} Lektionen
                  </small>
                </div>
                <div className="content-node-actions">
                  {!shown && <span className="table-badge">Versteckt</span>}
                  <Button
                    variant="secondary"
                    disabled={busy[item.id]}
                    aria-pressed={!shown}
                    onClick={() => {
                      if (shown) setConfirmSpecialty(item.id);
                      else void applyVisibility("Specialty", item.id, true);
                    }}
                  >
                    {busy[item.id]
                      ? "Speichert …"
                      : shown
                        ? "Verstecken"
                        : "Sichtbar machen"}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      </section> */}
      {confirmation && (
        <VisibilityConfirm
          title={`„${confirmation.title}“ verstecken?`}
          busy={busy[confirmation.id]}
          onCancel={() => setConfirmSpecialty(undefined)}
          onConfirm={() => {
            const id = confirmation.id;
            setConfirmSpecialty(undefined);
            void applyVisibility("Specialty", id, false);
          }}
        >
          {confirmation.impact.courses} Kurse, {confirmation.impact.chapters}{" "}
          Kapitel und {confirmation.impact.lessons} Lektionen verschwinden aus
          der Lernplattform. Es wird nichts gelöscht.
        </VisibilityConfirm>
      )}
      {chapter && (
        <section className="panel-data-card">
          <h2>Lektionen in „{chapter.title}“</h2>
          {!chapter.lessons.length && <p>Noch keine Lektionen.</p>}
          <div className="curriculum-records">
            {chapter.lessons.map((item) => {
              const shown = visible(item.id, item.isVisible);
              return (
                <article
                  key={item.id}
                  style={shown ? undefined : { opacity: 0.55 }}
                >
                  <div>
                    <strong>
                      {item.position}. {item.title}
                      {shown ? "" : " · Versteckt"}
                    </strong>
                    <small>{shown ? "Sichtbar" : "Versteckt"}</small>
                  </div>
                  <div className="content-node-actions">
                    <Button
                      variant="secondary"
                      onClick={() => setLesson(item.id)}
                    >
                      Öffnen
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={busy[item.id]}
                      aria-pressed={!shown}
                      onClick={() =>
                        void applyVisibility("Lesson", item.id, !shown)
                      }
                    >
                      {busy[item.id]
                        ? "Speichert …"
                        : shown
                          ? "Verstecken"
                          : "Sichtbar machen"}
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
      <div className="content-node-actions">
        {specialty && (
          <Button
            variant="secondary"
            onClick={() => edit("Specialty", specialty.record)}
          >
            Fachgebiet bearbeiten
          </Button>
        )}
        {course && (
          <>
            <Button
              variant="secondary"
              onClick={() => edit("Course", course.record)}
            >
              Kurs bearbeiten
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                setEditor({
                  model: "Chapter",
                  initial: {
                    courseId: course.id,
                    position:
                      Math.max(
                        0,
                        ...course.chapters.map((item) => item.position),
                      ) + 1,
                  },
                })
              }
            >
              Neues Kapitel
            </Button>
          </>
        )}
        {chapter && (
          <>
            <Button
              variant="secondary"
              onClick={() => edit("Chapter", chapter.record)}
            >
              Kapitel bearbeiten
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                setEditor({
                  model: "Lesson",
                  initial: {
                    chapterId: chapter.id,
                    position:
                      Math.max(
                        0,
                        ...chapter.lessons.map((item) => item.position),
                      ) + 1,
                    status: "DRAFT",
                  },
                })
              }
            >
              Neue Lektion
            </Button>
          </>
        )}
        {lesson && (
          <Button
            variant="secondary"
            onClick={() =>
              edit("Lesson", content.data?.record ?? lesson.record)
            }
          >
            Lektion bearbeiten
          </Button>
        )}
      </div>
      {lesson && (
        <section className="panel-data-card curriculum-content">
          <h2>{lesson.title}</h2>
          <p>
            Status:{" "}
            {enumLabels[
              String(
                content.data?.record.values.status ??
                  lesson.record.values.status,
              )
            ] ?? "Entwurf"}
            . Zur Freigabe den Status unter „Lektion bearbeiten“ auf
            „Veröffentlicht“ setzen.
          </p>
          <div
            className="content-node-actions"
            role="tablist"
            aria-label="Lektionsinhalte"
          >
            {(
              [
                ["blocks", "Lernseiten"],
                ["questions", "Fragen"],
                ["references", "Literaturquellen"],
              ] as const
            ).map(([key, title]) => (
              <Button
                key={key}
                role="tab"
                aria-selected={tab === key}
                variant={tab === key ? "primary" : "secondary"}
                onClick={() => setTab(key)}
              >
                {title}
              </Button>
            ))}
          </div>
          {content.isPending ? (
            <Loading />
          ) : content.error ? (
            <ErrorNotice message={content.error.message} />
          ) : (
            content.data && (
              <>
                {tab === "blocks" && (
                  <>
                    <Button
                      onClick={() =>
                        setEditor({
                          model: "LessonBlock",
                          initial: {
                            lessonId: lesson.id,
                            position: nextPosition(content.data.blocks),
                            stepPosition,
                            kind: "CONTENT_TREE",
                            text: JSON.stringify([
                              {
                                tag: "p",
                                children: [
                                  { tag: "text", text: "Neuer Lerninhalt" },
                                ],
                              },
                            ]),
                          },
                        })
                      }
                    >
                      Lernseite ergänzen
                    </Button>
                    {rowList("LessonBlock", content.data.blocks)}
                  </>
                )}
                {tab === "questions" && (
                  <>
                    <Button
                      onClick={() =>
                        setEditor({
                          model: "Question",
                          initial: {
                            lessonId: lesson.id,
                            position: nextPosition(
                              content.data.questions.map((item) => item.record),
                            ),
                            stepPosition,
                            kind: "SINGLE_CHOICE",
                          },
                        })
                      }
                    >
                      Frage ergänzen
                    </Button>
                    {rowList(
                      "Question",
                      content.data.questions.map((item) => item.record),
                    )}
                    {question && (
                      <section className="curriculum-options">
                        <h3>
                          Antworten: {String(question.record.values.prompt)}
                        </h3>
                        <Button
                          onClick={() =>
                            setEditor({
                              model: "AnswerOption",
                              initial: {
                                questionId: question.record.values.id,
                                position: nextPosition(question.options),
                                isCorrect: false,
                              },
                            })
                          }
                        >
                          Antwort ergänzen
                        </Button>
                        {rowList("AnswerOption", question.options)}
                      </section>
                    )}
                  </>
                )}
                {tab === "references" && (
                  <>
                    <Button
                      onClick={() =>
                        setEditor({
                          model: "LessonReference",
                          initial: {
                            lessonId: lesson.id,
                            position: nextPosition(content.data.references),
                          },
                        })
                      }
                    >
                      Literaturquelle ergänzen
                    </Button>
                    {rowList("LessonReference", content.data.references)}
                  </>
                )}
              </>
            )
          )}
        </section>
      )}
      {editor && (
        <RecordEditor
          model={models.find((model) => model.name === editor.model)!}
          record={editor.record}
          initialValues={editor.initial}
          onClose={() => setEditor(undefined)}
        />
      )}
      {deletion && (
        <DeleteDialog
          model={models.find((model) => model.name === deletion.model)!}
          record={deletion.record}
          onClose={() => setDeletion(undefined)}
        />
      )}
    </div>
  );
}
