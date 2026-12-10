"use client";
import { Button } from "@/components/ui/button";

/** Shared confirmation for hiding content, used by both visibility screens. */
export function VisibilityConfirm({
  title,
  children,
  confirmLabel = "Ausblenden",
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  children: React.ReactNode;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <section
      className="panel-data-card"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <h2>{title}</h2>
      <p>{children}</p>
      <div className="content-node-actions">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Abbrechen
        </Button>
        <Button onClick={onConfirm} disabled={busy}>
          {busy ? "Speichert …" : confirmLabel}
        </Button>
      </div>
    </section>
  );
}
