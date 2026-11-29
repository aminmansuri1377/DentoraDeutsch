import { afterEach, expect, it, vi } from "vitest";
import {
  courseStorageSettings,
  uploadCourseImage,
  ensureCourseBucket,
} from "@/server/media/course-storage";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("sends modern secret keys through apikey and retains legacy JWT support", () => {
  vi.stubEnv("SUPABASE_URL", "https://storage.example");
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_for_test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "legacy-for-test");
  expect(courseStorageSettings().headers).toEqual({
    apikey: "sb_secret_for_test",
  });
  vi.stubEnv("SUPABASE_SECRET_KEY", "");
  expect(courseStorageSettings().headers.Authorization).toBe(
    "Bearer legacy-for-test",
  );
});
it("uses content addressed public URLs so retries and replacements preserve prior images", async () => {
  vi.stubEnv("SUPABASE_URL", "https://storage.example");
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_for_test");
  vi.stubEnv("SUPABASE_COURSE_BUCKET", "coursepics");
  const fetcher = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetcher);
  const first = await uploadCourseImage(Buffer.from("same-webp"));
  expect(await uploadCourseImage(Buffer.from("same-webp"))).toBe(first);
  expect(await uploadCourseImage(Buffer.from("replaced-webp"))).not.toBe(first);
  expect(first).toMatch(
    /^https:\/\/storage.example\/storage\/v1\/object\/public\/coursepics\/curriculum\/[a-f0-9]{64}\.webp$/,
  );
});
it("does not silently make a private bucket public", async () => {
  vi.stubEnv("SUPABASE_URL", "https://storage.example");
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_for_test");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ public: false })),
  );
  await expect(ensureCourseBucket()).rejects.toThrow("Public");
});
