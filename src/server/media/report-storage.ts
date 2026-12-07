import "server-only";
import sharp from "sharp";

export const MAX_REPORT_BYTES = 5 * 1024 * 1024;

function settings() {
  const raw = process.env.SUPABASE_URL;
  const key =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.REPORT_BUCKET || "report";
  if (!raw || !key)
    throw new Error(
      "Der Screenshot-Upload ist noch nicht eingerichtet. Bitte kontaktiere den Support.",
    );
  const url = new URL(raw);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    !/^[a-z0-9-]+$/.test(bucket)
  )
    throw new Error("Ungültige Storage-Konfiguration.");
  const headers: Record<string, string> = { apikey: key };
  if (!key.startsWith("sb_secret_")) headers.Authorization = `Bearer ${key}`;
  return { origin: url.origin, base: `${url.origin}/storage/v1`, bucket, headers };
}

/** Only server-generated keys reach the bucket. Reports are grouped by reporter. */
export function reportObjectKey(userId: string, id: string) {
  return `${userId}/${id}.webp`;
}

export async function prepareReportImage(input: Buffer) {
  if (!input.length || input.length > MAX_REPORT_BYTES)
    throw new Error("Bitte wähle ein Bild mit maximal 5 MB.");
  const image = sharp(input, {
    limitInputPixels: 24_000_000,
    animated: false,
    failOn: "error",
  });
  const meta = await image.metadata();
  if (
    !["jpeg", "png", "webp"].includes(meta.format ?? "") ||
    (meta.pages ?? 1) > 1
  )
    throw new Error("Erlaubt sind JPG, PNG und WebP ohne Animation.");
  // Re-encoding strips EXIF/GPS; the client MIME type and filename are ignored.
  const result = await image
    .rotate()
    .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
  if (result.length > MAX_REPORT_BYTES)
    throw new Error("Das Bild ist zu groß. Bitte wähle ein kleineres Bild.");
  return result;
}

export async function uploadReportImage(key: string, bytes: Buffer) {
  const s = settings();
  const encoded = key.split("/").map(encodeURIComponent).join("/");
  const retryable = new Set([408, 429, 500, 502, 503, 504]);
  for (let attempt = 1; attempt <= 3; attempt++) {
    let status: number | undefined;
    try {
      const response = await fetch(`${s.base}/object/${s.bucket}/${encoded}`, {
        method: "POST",
        headers: {
          ...s.headers,
          "Content-Type": "image/webp",
          "x-upsert": "true",
        },
        body: new Uint8Array(bytes),
        signal: AbortSignal.timeout(12000),
        cache: "no-store",
      });
      status = response.status;
      await response.body?.cancel();
      if (response.ok) return;
    } catch (error) {
      // Never log urls, credentials, response bodies or arbitrary messages.
      const rawCode = error instanceof Error ? error.name : "UNKNOWN";
      console.warn("[report:storage-upload]", { attempt, code: rawCode });
    }
    if (status !== undefined) {
      console.warn("[report:storage-upload]", { attempt, status });
      if (!retryable.has(status))
        throw new Error(
          "Der Bildspeicher hat den Upload abgelehnt. Bitte prüfe die Storage-Konfiguration.",
        );
    }
    if (attempt < 3)
      await new Promise((resolve) => setTimeout(resolve, attempt * 400));
  }
  throw new Error(
    "Der Bildspeicher ist momentan nicht erreichbar. Bitte versuche den Upload erneut.",
  );
}

/** Short-lived signed URL for the private bucket; nothing is ever public. */
export async function signedReportUrl(path: string, expiresIn = 300) {
  const s = settings();
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(`${s.base}/object/sign/${s.bucket}/${encoded}`, {
    method: "POST",
    headers: { ...s.headers, "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Signierter Bildlink nicht verfügbar.");
  }
  const body: unknown = await response.json();
  const signed =
    body && typeof body === "object" && "signedURL" in body
      ? String((body as { signedURL: unknown }).signedURL)
      : "";
  if (!signed.startsWith("/")) throw new Error("Signierter Bildlink ungültig.");
  // Supabase returns the signed path relative to `/storage/v1`
  // (`/object/sign/<bucket>/<path>?token=…`), not relative to the origin.
  return new URL(`/storage/v1${signed}`, s.origin).toString();
}
