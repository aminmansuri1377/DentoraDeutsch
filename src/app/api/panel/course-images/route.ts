import { panelIdentity } from "@/server/panel/session";
import { isTrustedMutation } from "@/server/security/request-origin";
import {
  MAX_COURSE_UPLOAD_BYTES,
  prepareCourseImage,
  uploadCourseImage,
} from "@/server/media/course-storage";
export const runtime = "nodejs";
export const maxDuration = 60;
const error = (message: string, status: number) =>
  Response.json({ message }, { status });
export async function POST(request: Request) {
  if (!isTrustedMutation(request)) return error("Anfrage nicht erlaubt.", 403);
  if (!(await panelIdentity()))
    return error("Bitte im Verwaltungsbereich anmelden.", 401);
  const reader = request.body?.getReader();
  if (!reader) return error("Bild fehlt.", 400);
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.length;
    if (length > MAX_COURSE_UPLOAD_BYTES + 65536) {
      await reader.cancel();
      return error("Maximal 4 MB pro Bild.", 413);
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
  if (!(file instanceof File) || file.size > MAX_COURSE_UPLOAD_BYTES)
    return error("Bitte ein Bild mit maximal 4 MB auswählen.", 400);
  let bytes: Buffer;
  try {
    bytes = await prepareCourseImage(Buffer.from(await file.arrayBuffer()));
  } catch {
    return error(
      "Bitte ein gültiges JPG-, PNG- oder WebP-Bild auswählen (maximal 4 MB, 32 Megapixel).",
      400,
    );
  }
  try {
    return Response.json(
      { url: await uploadCourseImage(bytes) },
      { status: 201 },
    );
  } catch (failure) {
    return error(
      failure instanceof Error ? failure.message : "Bildupload fehlgeschlagen.",
      503,
    );
  }
}
