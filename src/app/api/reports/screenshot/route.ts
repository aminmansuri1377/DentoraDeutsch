import { randomUUID } from "node:crypto";
import { auth } from "@/server/auth";
import { limit } from "@/server/rate-limit";
import { isTrustedMutation } from "@/server/security/request-origin";
import {
  MAX_REPORT_BYTES,
  prepareReportImage,
  reportObjectKey,
  uploadReportImage,
} from "@/server/media/report-storage";

export const runtime = "nodejs";
export const maxDuration = 60;

const error = (message: string, status: number) =>
  Response.json({ message }, { status });

export async function POST(request: Request) {
  if (!isTrustedMutation(request)) return error("Anfrage nicht erlaubt.", 403);
  const userId = (await auth())?.user?.id;
  if (!userId) return error("Bitte melde dich an.", 401);
  if (!(await limit(`report-image:${userId}`, 10, 3600)))
    return error("Zu viele Uploads. Bitte versuche es später erneut.", 429);
  // Bound the stream itself, not the forgeable Content-Length header.
  const reader = request.body?.getReader();
  if (!reader) return error("Bild fehlt.", 400);
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.length;
    if (length > MAX_REPORT_BYTES + 65536) {
      // Drain instead of cancelling: an aborted body write surfaces as an
      // unhandled stream error in Node while the response is already sent.
      while (!(await reader.read()).done) {
        /* Discard the remainder of the oversized upload. */
      }
      return error("Maximal 5 MB pro Bild.", 413);
    }
    chunks.push(part.value);
  }
  let file: FormDataEntryValue | null;
  try {
    file = (
      await new Response(Buffer.concat(chunks), {
        headers: { "Content-Type": request.headers.get("content-type") ?? "" },
      }).formData()
    ).get("file");
  } catch {
    return error("Ungültiger Upload.", 400);
  }
  if (!(file instanceof File) || file.size > MAX_REPORT_BYTES)
    return error("Bitte wähle ein Bild mit maximal 5 MB.", 400);
  let bytes: Buffer;
  try {
    bytes = await prepareReportImage(Buffer.from(await file.arrayBuffer()));
  } catch {
    return error(
      "Bitte wähle ein gültiges JPG-, PNG- oder WebP-Bild (maximal 5 MB).",
      400,
    );
  }
  const path = reportObjectKey(userId, randomUUID());
  try {
    await uploadReportImage(path, bytes);
  } catch (failure) {
    return error(
      failure instanceof Error ? failure.message : "Bildupload fehlgeschlagen.",
      503,
    );
  }
  return Response.json({ path }, { status: 201 });
}
