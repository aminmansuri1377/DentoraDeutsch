"use client";
import { useContext, useRef, useState } from "react";
import { CourseUploadState } from "./upload-state";
import { safeContentUrl } from "@/features/learning/content-tree";
export function CourseImageUpload({
  value,
  onChange,
  preview = true,
}: {
  value?: string;
  onChange: (url: string) => void;
  preview?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const trackUpload = useContext(CourseUploadState);
  return (
    <div className="course-image-upload">
      {preview && safeContentUrl(value) && (
        <img src={safeContentUrl(value)} alt="Bildvorschau" />
      )}
      <label className="button secondary">
        {busy
          ? "Bild wird hochgeladen …"
          : value
            ? "Bild ersetzen"
            : "Bild hochladen"}
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          aria-label="Kursbild hochladen"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            setError("");
            if (file.size > 4 * 1024 * 1024) {
              setError("Maximal 4 MB pro Bild.");
              return;
            }
            setBusy(true);
            trackUpload?.(1);
            try {
              const data = new FormData();
              data.set("file", file);
              const response = await fetch("/api/panel/course-images", {
                method: "POST",
                body: data,
                credentials: "same-origin",
              });
              const result = await response.json();
              if (!response.ok || typeof result.url !== "string")
                throw new Error(result.message || "Bildupload fehlgeschlagen.");
              onChange(result.url);
            } catch (failure) {
              setError(
                failure instanceof Error
                  ? failure.message
                  : "Bildupload fehlgeschlagen.",
              );
            } finally {
              setBusy(false);
              trackUpload?.(-1);
              if (input.current) input.current.value = "";
            }
          }}
        />
      </label>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
    </div>
  );
}
