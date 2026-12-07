"use client";
import { useState } from "react";
import Image from "next/image";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Pencil, Search } from "lucide-react";
import { useTRPC } from "@/trpc/provider";
import { useDebounced } from "@/hooks/use-debounced";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Empty, ErrorNotice, Loading } from "@/components/ui/feedback";

const statuses = ["OPEN", "IN_REVIEW", "RESOLVED", "REJECTED"] as const;
type Status = (typeof statuses)[number];
const statusLabels: Record<Status, string> = {
  OPEN: "Offen",
  IN_REVIEW: "In Prüfung",
  RESOLVED: "Erledigt",
  REJECTED: "Abgelehnt",
};
const targetLabels: Record<string, string> = {
  LESSON_BLOCK: "Lerninhalt",
  QUESTION: "Frage",
  LESSON_GENERAL: "Lektion allgemein",
};

function formatDate(value: string | Date) {
  return new Date(value).toLocaleString("de-DE", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

type Reporter = { email: string | null; username: string | null; name: string | null };
function reporter(user: Reporter) {
  return user.username ? `@${user.username}` : (user.email ?? user.name ?? "Unbekannt");
}

export function ReportsManager() {
  const api = useTRPC(),
    cache = useQueryClient();
  const [status, setStatus] = useState<Status | "">(""),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(0),
    [detail, setDetail] = useState<string | null>(null),
    [note, setNote] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const debounced = useDebounced(search);
  const list = useQuery(
    api.panel.reports.queryOptions({
      page,
      status: status || undefined,
      search: debounced,
    }),
  );
  const current = useQuery({
    ...api.panel.report.queryOptions({ id: detail ?? "" }),
    enabled: !!detail,
  });
  const update = useMutation(api.panel.updateReport.mutationOptions());
  async function save(id: string, next: Status) {
    setBusy(true);
    setError("");
    try {
      await update.mutateAsync({ id, status: next, adminNote: note.trim() });
      await cache.invalidateQueries();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Die Meldung konnte nicht gespeichert werden.",
      );
    } finally {
      setBusy(false);
    }
  }
  const report = current.data;
  return (
    <div className="panel-content">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">LERNINHALTE</span>
          <h1>Meldungen</h1>
          <p>Hinweise von Lernenden zu Texten und Fragen prüfen und bearbeiten.</p>
        </div>
      </div>
      <section className="panel-data-card">
        <div className="panel-table-toolbar">
          <label>
            <Search size={18} />
            <input
              aria-label="Meldungen durchsuchen"
              placeholder="Meldungen durchsuchen …"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
              }}
            />
          </label>
          <select
            aria-label="Nach Status filtern"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as Status | "");
              setPage(0);
            }}
          >
            <option value="">Alle Status</option>
            {statuses.map((value) => (
              <option key={value} value={value}>
                {statusLabels[value]}
              </option>
            ))}
          </select>
          <span>{list.data?.total ?? 0} Meldungen</span>
        </div>
        {error && <ErrorNotice message={error} />}
        {list.isPending ? (
          <Loading />
        ) : list.error && !list.data ? (
          <ErrorNotice message={list.error.message} />
        ) : !list.data?.rows.length ? (
          <Empty
            title="Keine Meldungen"
            description="Für diesen Filter liegen keine Hinweise vor."
          />
        ) : (
          <div className="panel-table-scroll">
            <table className="panel-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Lektion</th>
                  <th>Betrifft</th>
                  <th>Hinweis</th>
                  <th>Gemeldet von</th>
                  <th>Datum</th>
                  <th className="actions-cell">Aktionen</th>
                </tr>
              </thead>
              <tbody>
                {list.data.rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <span className="table-badge" data-status={row.status}>
                        {statusLabels[row.status as Status]}
                      </span>
                    </td>
                    <td>
                      <span className="cell-text">{row.lesson.title}</span>
                    </td>
                    <td>{targetLabels[row.targetType] ?? row.targetType}</td>
                    <td>
                      <span className="cell-text">{row.message}</span>
                    </td>
                    <td>{reporter(row.user)}</td>
                    <td>{formatDate(row.createdAt)}</td>
                    <td className="actions-cell">
                      <div className="row-actions">
                        <button
                          type="button"
                          aria-label="Details anzeigen"
                          onClick={() => {
                            setNote(row.adminNote ?? "");
                            setDetail(row.id);
                          }}
                        >
                          <Search size={16} />
                        </button>
                        <a
                          className="icon-button"
                          aria-label="Seite in der App öffnen"
                          href={row.appUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink size={16} />
                        </a>
                        <a
                          className="icon-button"
                          aria-label="Im Panel bearbeiten"
                          href={row.panelTargetPath ?? row.panelLessonPath}
                        >
                          <Pencil size={16} />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="panel-pagination">
          <span>
            Seite {page + 1} von {Math.max(1, list.data?.pages ?? 1)}
          </span>
          <div>
            <Button
              variant="secondary"
              disabled={!page}
              onClick={() => setPage((value) => value - 1)}
            >
              Zurück
            </Button>
            <Button
              variant="secondary"
              disabled={!list.data || page + 1 >= list.data.pages}
              onClick={() => setPage((value) => value + 1)}
            >
              Weiter
            </Button>
          </div>
        </div>
      </section>
      {detail && (
        <Dialog title="Meldung" onClose={() => setDetail(null)}>
          {current.isPending ? (
            <Loading />
          ) : current.error || !report ? (
            <ErrorNotice message={current.error?.message} />
          ) : (
            <div className="report-detail">
              <dl>
                <div>
                  <dt>Status</dt>
                  <dd>
                    <span className="table-badge" data-status={report.status}>
                      {statusLabels[report.status as Status]}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Gemeldet von</dt>
                  <dd>{reporter(report.user)}</dd>
                </div>
                <div>
                  <dt>Kurs / Kapitel / Lektion</dt>
                  <dd>
                    {report.lesson.chapter.course.title} ·{" "}
                    {report.lesson.chapter.title} · {report.lesson.title}
                  </dd>
                </div>
                <div>
                  <dt>Betrifft</dt>
                  <dd>
                    {targetLabels[report.targetType] ?? report.targetType}
                    {report.stepPosition ? ` · Schritt ${report.stepPosition}` : ""}
                  </dd>
                </div>
                <div>
                  <dt>Lektionsversion</dt>
                  <dd>
                    {report.lessonVersion} (aktuell {report.lesson.version})
                    {report.changedSinceReport && (
                      <span className="table-badge">Lektion geändert</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Gemeldet am</dt>
                  <dd>{formatDate(report.createdAt)}</dd>
                </div>
                {report.targetDeleted && (
                  <div>
                    <dt>Hinweis</dt>
                    <dd>
                      Der gemeldete Inhalt wurde inzwischen gelöscht. Bearbeite
                      stattdessen die Lektion im Panel.
                    </dd>
                  </div>
                )}
              </dl>
              <div className="report-target">
                <h3>Gemeldeter Inhalt</h3>
                <p>
                  {report.question?.prompt ??
                    report.lessonBlock?.text ??
                    "Allgemeine Rückmeldung zur Lektion."}
                </p>
              </div>
              <div className="report-message">
                <h3>Nachricht</h3>
                <p>{report.message}</p>
              </div>
              {report.screenshotPath &&
                (report.screenshotUrl ? (
                  <a
                    className="report-screenshot"
                    href={report.screenshotUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span className="report-screenshot-image">
                      <Image
                        src={report.screenshotUrl}
                        alt="Screenshot der Meldung"
                        fill
                        sizes="(max-width: 820px) 90vw, 700px"
                      />
                    </span>
                    <span>In neuem Tab vergrößern ↗</span>
                  </a>
                ) : (
                  <p className="notice">Der Screenshot ist gerade nicht abrufbar.</p>
                ))}
              <div className="report-actions">
                <a
                  className="button primary"
                  href={report.links.appUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={16} /> Seite in der App öffnen
                </a>
                {report.links.panelTargetPath ? (
                  <a className="button secondary" href={report.links.panelTargetPath}>
                    <Pencil size={16} /> Im Panel bearbeiten
                  </a>
                ) : (
                  <a className="button secondary" href={report.links.panelLessonPath}>
                    <Pencil size={16} /> Lektion im Panel bearbeiten
                  </a>
                )}
              </div>
              <label className="report-note" htmlFor="report-note">
                Interne Notiz
                <textarea
                  id="report-note"
                  value={note}
                  maxLength={2000}
                  onChange={(event) => setNote(event.target.value)}
                />
              </label>
              <div className="report-actions">
                {statuses.map((value) => (
                  <Button
                    key={value}
                    variant={value === report.status ? "primary" : "secondary"}
                    disabled={busy || value === report.status}
                    onClick={() => save(report.id, value)}
                  >
                    {statusLabels[value]}
                  </Button>
                ))}
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => save(report.id, report.status as Status)}
                >
                  Notiz speichern
                </Button>
              </div>
            </div>
          )}
        </Dialog>
      )}
    </div>
  );
}
