"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/provider";
import { Button } from "@/components/ui/button";
import { Loading, ErrorNotice } from "@/components/ui/feedback";
import type { PanelModel, PanelRecord } from "./types";
import { RecordEditor } from "./record-editor";
import { DeleteDialog } from "./delete-dialog";
import { contentText, parseContent } from "@/features/learning/content-tree";
import { enumLabels } from "./labels";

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
  const tree = useQuery(api.panel.curriculum.queryOptions());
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
      <div className="curriculum-selects">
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
              </option>
            ))}
          </select>
        </label>
      </div>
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
