"use client";
import { useState } from "react";
import { usePanelMutations } from "./hooks/use-panel-mutations";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { PanelModel, PanelRecord } from "./types";
import { RecordField } from "./record-field";
import { CourseUploadState } from "./upload-state";
export function RecordEditor({
  model,
  record,
  onClose,
  onSaved,
  initialValues,
}: {
  model: PanelModel;
  record?: PanelRecord;
  onClose: () => void;
  onSaved?: () => void;
  initialValues?: Record<string, unknown>;
}) {
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    record
      ? { ...record.values }
      : {
          ...Object.fromEntries(
            model.fields
              .filter((f) => f.defaultValue !== undefined)
              .map((f) => [f.name, f.defaultValue]),
          ),
          ...initialValues,
        },
  );
  const [dirty, setDirty] = useState<string[]>([]);
  const [uploads, setUploads] = useState(0);
  const { save } = usePanelMutations(
    model,
    () => {
      onSaved?.();
      onClose();
    },
    record,
  );
  const editable = model.fields.filter(
    (f) => !f.readonly && !(record && f.primary),
  );
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (uploads) return;
    const fields = record
      ? dirty
      : editable
          .filter(
            (f) =>
              values[f.name] !== undefined && (!f.secret || values[f.name]),
          )
          .map((f) => f.name);
    const data = Object.fromEntries(
      fields
        .filter(
          (name) =>
            !(
              model.fields.find((f) => f.name === name)?.secret &&
              values[name] === ""
            ),
        )
        .map((name) => [
          name,
          values[name] instanceof Date
            ? (values[name] as Date).toISOString()
            : values[name],
        ]),
    );
    save.mutate({ model: model.name, key: record?.key, data });
  }
  return (
    <Dialog
      title={`${record ? "Datensatz bearbeiten" : "Neuen Datensatz erstellen"} · ${model.label}`}
      onClose={() => {
        if (!save.isPending && !uploads) onClose();
      }}
    >
      <CourseUploadState.Provider
        value={(change) => setUploads((count) => Math.max(0, count + change))}
      >
        <form onSubmit={submit}>
          <p className="panel-form-note">
            Pflichtfelder sind mit * markiert. Leere Standardfelder werden
            automatisch gesetzt. Änderungen wirken direkt auf die Anwendung.
          </p>
          <div className="panel-fields">
            {editable.map((field) => (
              <RecordField
                key={field.name}
                field={field}
                modelName={model.name}
                contentKind={String(values.kind ?? "")}
                value={values[field.name]}
                editing={!!record}
                onChange={(value) => {
                  setValues((v) => ({ ...v, [field.name]: value }));
                  setDirty((d) =>
                    d.includes(field.name) ? d : [...d, field.name],
                  );
                }}
              />
            ))}
          </div>
          {save.error && (
            <p role="alert" className="notice error">
              {save.error.message}
            </p>
          )}
          <footer className="dialog-actions">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={save.isPending || uploads > 0}
            >
              Abbrechen
            </Button>
            <Button
              disabled={save.isPending || uploads > 0}
              loading={save.isPending}
            >
              {save.isPending ? "Wird gespeichert …" : "Änderungen speichern"}
            </Button>
          </footer>
        </form>
      </CourseUploadState.Provider>
    </Dialog>
  );
}
