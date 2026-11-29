import sharp from "sharp";
import { createHash } from "node:crypto";

export const MAX_COURSE_UPLOAD_BYTES = 4 * 1024 * 1024;
export function courseStorageSettings() {
  const raw = process.env.SUPABASE_URL;
  const key =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_COURSE_BUCKET || "coursepics";
  if (!raw || !key)
    throw new Error(
      "SUPABASE_URL und ein serverseitiger Supabase-Schlüssel fehlen.",
    );
  const url = new URL(raw);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    !/^[a-z0-9-]+$/.test(bucket)
  )
    throw new Error("Ungültige Kursbild-Konfiguration.");
  const headers: Record<string, string> = { apikey: key };
  if (!key.startsWith("sb_secret_")) headers.Authorization = `Bearer ${key}`;
  return { base: `${url.origin}/storage/v1`, bucket, headers };
}
export async function prepareCourseImage(input: Buffer, allowSvg = false) {
  if (!input.length || input.length > 12 * 1024 * 1024)
    throw new Error("Bild ist leer oder zu groß.");
  const image = sharp(input, {
    limitInputPixels: 32_000_000,
    animated: false,
    failOn: "error",
  });
  const meta = await image.metadata();
  if (
    !["jpeg", "png", "webp", ...(allowSvg ? ["svg"] : [])].includes(
      meta.format ?? "",
    ) ||
    (meta.pages ?? 1) > 1
  )
    throw new Error("Bitte JPG, PNG oder WebP ohne Animation verwenden.");
  return image
    .rotate()
    .resize(2400, 2400, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 92 })
    .toBuffer();
}
export async function ensureCourseBucket() {
  const settings = courseStorageSettings();
  const endpoint = `${settings.base}/bucket`;
  const existing = await fetch(`${endpoint}/${settings.bucket}`, {
    headers: settings.headers,
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  if (existing.ok) {
    const bucket = await existing.json();
    if (!bucket.public)
      throw new Error(
        "Der Kursbild-Bucket muss in Supabase als Public markiert sein.",
      );
    return;
  }
  const detail = await existing.json().catch(() => ({}));
  if (existing.status !== 404 && String(detail.statusCode) !== "404")
    throw new Error(
      `Kursbild-Bucket konnte nicht geprüft werden (HTTP ${existing.status}).`,
    );
  const created = await fetch(endpoint, {
    method: "POST",
    headers: { ...settings.headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      id: settings.bucket,
      name: settings.bucket,
      public: true,
      file_size_limit: 12582912,
      allowed_mime_types: ["image/webp", "image/png", "image/jpeg"],
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!created.ok)
    throw new Error(
      `Kursbild-Bucket konnte nicht erstellt werden (HTTP ${created.status}).`,
    );
}
export async function uploadCourseImage(bytes: Buffer) {
  const settings = courseStorageSettings();
  const digest = createHash("sha256").update(bytes).digest("hex");
  const key = `curriculum/${digest}.webp`;
  const encoded = key.split("/").map(encodeURIComponent).join("/");
  const publicUrl = `${settings.base}/object/public/${settings.bucket}/${encoded}`;
  // Content-addressed keys make retries safe and preserve every earlier image URL.
  for (let attempt = 0; attempt < 3; attempt++) {
    let response: Response | undefined;
    try {
      response = await fetch(
        `${settings.base}/object/${settings.bucket}/${encoded}`,
        {
          method: "POST",
          headers: {
            ...settings.headers,
            "Content-Type": "image/webp",
            "x-upsert": "true",
            "Cache-Control": "max-age=31536000",
          },
          body: new Uint8Array(bytes),
          signal: AbortSignal.timeout(12000),
          cache: "no-store",
        },
      );
    } catch {
      /* Retry bounded network failures; never expose provider payloads or credentials. */
    }
    if (response?.ok) {
      await response.body?.cancel();
      return publicUrl;
    }
    const status = response?.status;
    await response?.body?.cancel();
    if (status && ![408, 429, 500, 502, 503, 504].includes(status))
      throw new Error(
        `Der Bildspeicher hat den Upload abgelehnt (HTTP ${status}).`,
      );
    if (attempt < 2)
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
  }
  throw new Error(
    "Der Bildspeicher ist nicht erreichbar. Bitte den Upload erneut versuchen.",
  );
}
