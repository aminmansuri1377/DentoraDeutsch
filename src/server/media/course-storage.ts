import sharp from "sharp";
import { createHash } from "node:crypto";

export const MAX_COURSE_UPLOAD_BYTES = 4 * 1024 * 1024;
export type CourseStorageRequest = (
  url: string,
  init: RequestInit,
) => Promise<Response>;
export type CourseStorageOptions = {
  timeoutMs?: number;
  attempts?: number;
  request?: CourseStorageRequest;
  onRetry?: (message: string) => void;
};

const networkCodes = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ETIMEDOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "EPIPE",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_SOCKET",
  "CERT_HAS_EXPIRED",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "CURL_UNAVAILABLE",
  "CURL_DNS",
  "CURL_CONNECT",
  "CURL_TIMEOUT",
  "CURL_TLS",
  "CURL_CERTIFICATE",
  "CURL_SEND",
  "CURL_RECEIVE",
  "CURL_NETWORK",
]);
const providerCodes = new Set([
  "DatabaseTimeout",
  "SlowDown",
  "InternalError",
  "InternalServerError",
  "LockTimeout",
  "AccessDenied",
  "InvalidJWT",
  "InvalidSignature",
  "NoSuchBucket",
  "EntityTooLarge",
  "InvalidMimeType",
  "InvalidRequest",
  "ResourceLocked",
  "DatabaseError",
  "InvalidKey",
]);
function networkCode(error: unknown): string {
  const pending: unknown[] = [error];
  for (let count = 0; pending.length && count < 12; count++) {
    const value = pending.shift();
    if (!value || typeof value !== "object") continue;
    const entry = value as {
      code?: unknown;
      name?: unknown;
      cause?: unknown;
      errors?: unknown;
    };
    if (typeof entry.code === "string" && networkCodes.has(entry.code))
      return entry.code;
    if (entry.name === "TimeoutError" || entry.name === "AbortError")
      return "TIMEOUT";
    if (entry.cause) pending.push(entry.cause);
    if (Array.isArray(entry.errors)) pending.push(...entry.errors);
  }
  return "NETWORK_ERROR";
}
async function storageRequest(
  url: string,
  init: RequestInit,
  options: CourseStorageOptions,
  allowMissing = false,
) {
  const attempts = options.attempts ?? 3;
  const timeoutMs = options.timeoutMs ?? 12000;
  if (
    !Number.isInteger(attempts) ||
    attempts < 1 ||
    attempts > 8 ||
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1000 ||
    timeoutMs > 180000
  )
    throw new Error("Ungültige Upload-Zeitlimits oder Wiederholungen.");
  let detail = "NETWORK_ERROR";
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let response: Response | undefined;
    let retryAfter = 0;
    let transient = true;
    try {
      response = await (options.request ?? fetch)(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      detail = networkCode(error);
      transient = ![
        "CURL_UNAVAILABLE",
        "CURL_CERTIFICATE",
        "CERT_HAS_EXPIRED",
        "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
        "SELF_SIGNED_CERT_IN_CHAIN",
        "DEPTH_ZERO_SELF_SIGNED_CERT",
        "ERR_TLS_CERT_ALTNAME_INVALID",
      ].includes(detail);
    }
    if (response?.ok) return response;
    if (response) {
      const after = response.headers.get("retry-after");
      if (after) {
        const seconds = Number(after);
        const ms = Number.isFinite(seconds)
          ? seconds * 1000
          : Date.parse(after) - Date.now();
        if (Number.isFinite(ms)) retryAfter = Math.max(0, Math.min(30000, ms));
      }
      const body: unknown = await response.json().catch(() => null);
      const info =
        body && typeof body === "object"
          ? (body as Record<string, unknown>)
          : {};
      const nestedStatus = Number(info.statusCode);
      const status =
        Number.isInteger(nestedStatus) &&
        nestedStatus >= 400 &&
        nestedStatus <= 599
          ? nestedStatus
          : response.status;
      if (allowMissing && status === 404)
        return Response.json(info, { status: 404 });
      const code =
        typeof info.code === "string" && providerCodes.has(info.code)
          ? info.code
          : undefined;
      detail = `HTTP ${response.status}${status !== response.status ? ` / Storage ${status}` : ""}${code ? ` / ${code}` : ""}`;
      transient = [408, 425, 429].includes(status) || status >= 500;
      await response.body?.cancel().catch(() => {});
    }
    if (!transient || attempt === attempts)
      throw new Error(
        `COURSE_STORAGE_FAILED (${detail}); Versuche: ${attempt}/${attempts}.`,
      );
    const delay = Math.max(
      retryAfter,
      Math.min(10000, 1000 * 2 ** (attempt - 1)),
    );
    options.onRetry?.(
      `COURSE_STORAGE_RETRY ${attempt}/${attempts}: ${detail}; erneut in ${Math.ceil(delay / 1000)}s.`,
    );
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  throw new Error(`COURSE_STORAGE_FAILED (${detail}).`);
}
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
export async function ensureCourseBucket(options: CourseStorageOptions = {}) {
  const settings = courseStorageSettings();
  const endpoint = `${settings.base}/bucket`;
  const existing = await storageRequest(
    `${endpoint}/${settings.bucket}`,
    {
      headers: settings.headers,
      cache: "no-store",
    },
    { timeoutMs: 15000, ...options },
    true,
  );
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
  const created = await storageRequest(
    endpoint,
    {
      method: "POST",
      headers: { ...settings.headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        id: settings.bucket,
        name: settings.bucket,
        public: true,
        file_size_limit: 12582912,
        allowed_mime_types: ["image/webp", "image/png", "image/jpeg"],
      }),
    },
    { timeoutMs: 15000, ...options },
  );
  if (!created.ok)
    throw new Error(
      `Kursbild-Bucket konnte nicht erstellt werden (HTTP ${created.status}).`,
    );
}
export async function uploadCourseImage(
  bytes: Buffer,
  options: CourseStorageOptions = {},
) {
  const settings = courseStorageSettings();
  const digest = createHash("sha256").update(bytes).digest("hex");
  const key = `curriculum/${digest}.webp`;
  const encoded = key.split("/").map(encodeURIComponent).join("/");
  const publicUrl = `${settings.base}/object/public/${settings.bucket}/${encoded}`;
  // Content-addressed keys make retries safe and preserve every earlier image URL.
  const response = await storageRequest(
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
      cache: "no-store",
    },
    options,
  );
  await response.body?.cancel();
  return publicUrl;
}
