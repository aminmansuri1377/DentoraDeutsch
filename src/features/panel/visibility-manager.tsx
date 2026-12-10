"use client";
import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Search } from "lucide-react";
import { useTRPC } from "@/trpc/provider";
import { Button } from "@/components/ui/button";
import { Loading, ErrorNotice } from "@/components/ui/feedback";
import { VisibilityConfirm } from "./visibility-confirm";

type StatusFilter = "all" | "visible" | "hidden";
type Confirmation =
  | { kind: "one"; id: string; title: string }
  | { kind: "all"; isVisible: boolean };

/**
 * Own page for site visibility: every Fachgebiet with server counts and one
 * switch. The curriculum editor keeps its own switches; both invalidate the
 * other view's query.
 */
export function VisibilityManager() {
  const api = useTRPC();
  const cache = useQueryClient();
  const list = useQuery(api.panel.specialtyVisibility.queryOptions());
  const setOne = useMutation(
    api.panel.setSpecialtyVisibility.mutationOptions(),
  );
  const setAll = useMutation(
    api.panel.setAllSpecialtiesVisibility.mutationOptions(),
  );
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [confirmation, setConfirmation] = useState<Confirmation>();
  // Optimistic overrides keep the switch responsive until the server answers.
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [bulkBusy, setBulkBusy] = useState(false);
  const [error, setError] = useState("");
  const shown = (id: string, fallback: boolean) => overrides[id] ?? fallback;

  async function refresh() {
    await list.refetch();
    await cache.invalidateQueries({
      queryKey: api.panel.curriculum.queryKey(),
    });
  }
  function clearOverride(id: string) {
    setOverrides((current) => {
      const { [id]: done, ...rest } = current;
      void done;
      return rest;
    });
    setBusy((current) => {
      const { [id]: done, ...rest } = current;
      void done;
      return rest;
    });
  }
  async function apply(id: string, next: boolean) {
    setOverrides((current) => ({ ...current, [id]: next }));
    setBusy((current) => ({ ...current, [id]: true }));
    setError("");
    try {
      await setOne.mutateAsync({ id, isVisible: next });
      await refresh();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Sichtbarkeit konnte nicht geändert werden.",
      );
    } finally {
      clearOverride(id);
    }
  }
  async function applyAll(next: boolean) {
    setBulkBusy(true);
    setError("");
    try {
      await setAll.mutateAsync({ isVisible: next });
      setOverrides({});
      await refresh();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Sichtbarkeit konnte nicht geändert werden.",
      );
    } finally {
      setBulkBusy(false);
    }
  }

  if (list.isPending)
    return (
      <div className="panel-content">
        <Loading />
      </div>
    );
  if (list.error)
    return (
      <div className="panel-content">
        <ErrorNotice message={list.error.message} />
      </div>
    );

  const needle = search.trim().toLowerCase();
  const rows = list.data.filter((item) => {
    if (needle && !item.title.toLowerCase().includes(needle)) return false;
    if (status === "visible") return shown(item.id, item.isVisible);
    if (status === "hidden") return !shown(item.id, item.isVisible);
    return true;
  });
  const hiddenCount = list.data.filter(
    (item) => !shown(item.id, item.isVisible),
  ).length;

  return (
    <div className="panel-content visibility-manager">
      <span className="eyebrow">LERNINHALTE</span>
      <h1>Sichtbarkeit</h1>
      <p>
        Lege fest, welche Fachgebiete in der Lernplattform erscheinen.
        Versteckte Inhalte verschwinden nur aus der App: Fortschritt,
        Markierungen und Zertifikate bleiben gespeichert.
      </p>

      <div className="visibility-toolbar">
        <label>
          <Search size={18} />
          <input
            type="search"
            aria-label="Fachgebiete filtern"
            placeholder="Fachgebiet suchen …"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <div
          className="visibility-filters"
          role="group"
          aria-label="Status filtern"
        >
          {(
            [
              ["all", "Alle"],
              ["visible", "Sichtbar"],
              ["hidden", "Versteckt"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => setStatus(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="visibility-bulk">
          <Button
            variant="secondary"
            disabled={bulkBusy}
            onClick={() => setConfirmation({ kind: "all", isVisible: true })}
          >
            Alle anzeigen
          </Button>
          <Button
            variant="secondary"
            disabled={bulkBusy}
            onClick={() => setConfirmation({ kind: "all", isVisible: false })}
          >
            Alle verstecken
          </Button>
        </div>
      </div>
      <p className="visibility-summary">
        {list.data.length} Fachgebiete · {hiddenCount} versteckt ·{" "}
        {list.data.length - hiddenCount} sichtbar
      </p>
      {error && <ErrorNotice message={error} />}

      {rows.length ? (
        <div className="visibility-list">
          {rows.map((item) => {
            const isShown = shown(item.id, item.isVisible);
            return (
              <article
                key={item.id}
                className="visibility-row"
                data-hidden={!isShown}
              >
                <div>
                  <strong>
                    {item.title}
                    {isShown ? "" : " · Versteckt"}
                  </strong>
                  <small>
                    Position {item.position} · {item.counts.courses} Kurse ·{" "}
                    {item.counts.chapters} Kapitel · {item.counts.lessons}{" "}
                    Lektionen ({item.counts.visibleLessons} sichtbar,{" "}
                    {item.counts.hiddenLessons} versteckt)
                  </small>
                  <Link
                    href="/panel/curriculum"
                    className="visibility-link"
                    aria-label={`${item.title} im Lehrplan bearbeiten`}
                  >
                    Im Lehrplan bearbeiten <ArrowUpRight size={13} />
                  </Link>
                </div>
                <div className="content-node-actions">
                  {!isShown && <span className="table-badge">Versteckt</span>}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isShown}
                    aria-label={`${item.title} sichtbar`}
                    className="visibility-switch"
                    disabled={busy[item.id] || bulkBusy}
                    onClick={() => {
                      if (isShown)
                        setConfirmation({
                          kind: "one",
                          id: item.id,
                          title: item.title,
                        });
                      else void apply(item.id, true);
                    }}
                  >
                    <span
                      className="visibility-switch-track"
                      aria-hidden="true"
                    >
                      <span className="visibility-switch-knob" />
                    </span>
                    <span>
                      {busy[item.id]
                        ? "Speichert …"
                        : isShown
                          ? "Sichtbar"
                          : "Versteckt"}
                    </span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="visibility-empty">Keine Fachgebiete gefunden.</p>
      )}

      {confirmation?.kind === "one" &&
        (() => {
          const item = list.data.find((row) => row.id === confirmation.id);
          if (!item) return null;
          return (
            <VisibilityConfirm
              title={`„${item.title}“ verstecken?`}
              busy={busy[item.id]}
              onCancel={() => setConfirmation(undefined)}
              onConfirm={() => {
                const id = item.id;
                setConfirmation(undefined);
                void apply(id, false);
              }}
            >
              {item.counts.courses} Kurse, {item.counts.chapters} Kapitel und{" "}
              {item.counts.lessons} Lektionen verschwinden aus der
              Lernplattform. Es wird nichts gelöscht.
            </VisibilityConfirm>
          );
        })()}
      {confirmation?.kind === "all" && (
        <VisibilityConfirm
          title={
            confirmation.isVisible
              ? "Alle Fachgebiete anzeigen?"
              : "Alle Fachgebiete verstecken?"
          }
          busy={bulkBusy}
          confirmLabel={
            confirmation.isVisible ? "Alle anzeigen" : "Alle verstecken"
          }
          onCancel={() => setConfirmation(undefined)}
          onConfirm={() => {
            const next = confirmation.isVisible;
            setConfirmation(undefined);
            void applyAll(next);
          }}
        >
          {confirmation.isVisible
            ? `Alle ${list.data.length} Fachgebiete erscheinen in der Lernplattform.`
            : `Alle ${list.data.length} Fachgebiete verschwinden aus der Lernplattform. Es wird nichts gelöscht.`}
        </VisibilityConfirm>
      )}
    </div>
  );
}
