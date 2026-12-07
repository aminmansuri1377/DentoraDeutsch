"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useMutation } from "@tanstack/react-query";
import { ImagePlus, Trash2 } from "lucide-react";
import { useTRPC } from "@/trpc/provider";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

const MAX_BYTES = 5 * 1024 * 1024;

export function ContentReportDialog({
  lessonId,
  lessonTitle,
  targetType,
  lessonBlockId,
  questionId,
  stepPosition,
  summary,
  onSent,
  onClose,
}: {
  lessonId: string;
  lessonTitle: string;
  targetType: "LESSON_BLOCK" | "QUESTION" | "LESSON_GENERAL";
  lessonBlockId?: string;
  questionId?: string;
  stepPosition?: number;
  summary: string;
  onSent: () => void;
  onClose: () => void;
}) {
  const api = useTRPC();
  const create = useMutation(api.report.create.mutationOptions());
  const [message, setMessage] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);
  function clearScreenshot() {
    setFile(null);
    setPreview("");
    if (input.current) input.current.value = "";
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 10) {
      setError("Bitte beschreibe das Problem mit mindestens 10 Zeichen.");
      return;
    }
    if (trimmed.length > 2000) {
      setError("Bitte kürze deinen Hinweis auf höchstens 2000 Zeichen.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      let screenshotPath: string | undefined;
      if (file) {
        const data = new FormData();
        data.set("file", file);
        const response = await fetch("/api/reports/screenshot", {
          method: "POST",
          body: data,
          credentials: "same-origin",
        });
        const result: unknown = await response.json().catch(() => null);
        const path =
          result && typeof result === "object" && "path" in result
            ? (result as { path: unknown }).path
            : undefined;
        const reason =
          result && typeof result === "object" && "message" in result
            ? String((result as { message: unknown }).message)
            : "Screenshot konnte nicht hochgeladen werden.";
        if (!response.ok || typeof path !== "string")
          throw new Error(reason);
        screenshotPath = path;
      }
      await create.mutateAsync({
        lessonId,
        targetType,
        lessonBlockId,
        questionId,
        message: trimmed,
        screenshotPath,
      });
      onSent();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Der Hinweis konnte nicht gesendet werden.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title="Problem melden" onClose={onClose}>
      <form className="delete-body" onSubmit={submit}>
        <div className="report-summary">
          <span className="eyebrow">DEINE MELDUNG BETRIFFT</span>
          <p>
            <strong>{lessonTitle}</strong>
          </p>
          <p className="muted small">{summary}</p>
        </div>
        <label htmlFor="content-report-message">Was ist dir aufgefallen?</label>
        <textarea
          id="content-report-message"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          minLength={10}
          maxLength={2000}
          required
          aria-describedby="content-report-hint"
          disabled={busy}
        />
        <p id="content-report-hint" className="field-help">
          10 bis 2000 Zeichen. Bitte beschreibe, was falsch, unklar oder
          unpassend ist.
        </p>
        <div className="report-screenshot-picker">
          <label className="button secondary">
            <ImagePlus size={16} /> Screenshot hinzufügen
            <input
              ref={input}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              aria-label="Screenshot auswählen"
              onChange={(event) => {
                const selected = event.target.files?.[0];
                if (!selected) return;
                setError("");
                if (selected.size > MAX_BYTES) {
                  clearScreenshot();
                  setError("Maximal 5 MB pro Bild.");
                  return;
                }
                if (!["image/jpeg", "image/png", "image/webp"].includes(selected.type)) {
                  clearScreenshot();
                  setError("Erlaubt sind JPG, PNG und WebP.");
                  return;
                }
                if (preview) URL.revokeObjectURL(preview);
                setFile(selected);
                setPreview(URL.createObjectURL(selected));
              }}
            />
          </label>
          {preview && (
            <div className="report-screenshot-preview">
              <span className="report-screenshot-preview-image">
                <Image
                  src={preview}
                  alt="Vorschau des Screenshots"
                  fill
                  sizes="(max-width: 480px) 90vw, 640px"
                  unoptimized
                />
              </span>
              <button
                type="button"
                className="icon-button"
                onClick={clearScreenshot}
                disabled={busy}
                aria-label="Screenshot entfernen"
              >
                <Trash2 size={18} />
              </button>
            </div>
          )}
          <p className="field-help">
            Optional. Screenshots werden privat gespeichert und nur der
            Redaktion angezeigt.
          </p>
        </div>
        {error && (
          <p role="alert" className="notice error">
            {error}
          </p>
        )}
        <footer className="dialog-actions">
          <Button variant="secondary" type="button" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button disabled={busy} loading={busy}>
            Hinweis senden
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}
