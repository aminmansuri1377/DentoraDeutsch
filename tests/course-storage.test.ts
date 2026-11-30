import { afterEach, expect, it, vi } from "vitest";
import {
  courseStorageSettings,
  uploadCourseImage,
  ensureCourseBucket,
} from "@/server/media/course-storage";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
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

function storageEnv() {
  vi.stubEnv("SUPABASE_URL", "https://storage.example");
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_do_not_log");
}
it("retries a nested connect timeout and preserves content-addressed upload paths", async () => {
  storageEnv();
  vi.useFakeTimers();
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(
      new TypeError("sensitive-provider-text", {
        cause: { code: "UND_ERR_CONNECT_TIMEOUT" },
      }),
    )
    .mockResolvedValueOnce(Response.json({}));
  vi.stubGlobal("fetch", fetcher);
  const retry = vi.fn();
  const uploaded = uploadCourseImage(Buffer.from("same"), {
    timeoutMs: 60000,
    attempts: 5,
    onRetry: retry,
  });
  await vi.runAllTimersAsync();
  await expect(uploaded).resolves.toContain("/curriculum/");
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls[0][0]).toBe(fetcher.mock.calls[1][0]);
  expect(retry.mock.calls[0][0]).toContain("UND_ERR_CONNECT_TIMEOUT");
  expect(retry.mock.calls[0][0]).not.toContain("sensitive-provider-text");
});
it("reports safe DNS diagnostics and never prints request credentials or provider payloads", async () => {
  storageEnv();
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockRejectedValue(
        new TypeError("sb_secret_do_not_log", {
          cause: { code: "ENOTFOUND", message: "sensitive-url" },
        }),
      ),
  );
  const message = await uploadCourseImage(Buffer.from("same"), {
    attempts: 1,
  }).catch((error: Error) => error.message);
  expect(message).toContain("ENOTFOUND");
  expect(message).not.toContain("sb_secret_do_not_log");
  expect(message).not.toContain("sensitive-url");
});
it("does not retry permanent authorization errors or expose their response bodies", async () => {
  storageEnv();
  const fetcher = vi
    .fn()
    .mockResolvedValue(
      Response.json(
        { message: "sb_secret_do_not_log", code: "AccessDenied" },
        { status: 403 },
      ),
    );
  vi.stubGlobal("fetch", fetcher);
  const message = await uploadCourseImage(Buffer.from("same"), {
    attempts: 5,
  }).catch((error: Error) => error.message);
  expect(message).toContain("HTTP 403 / AccessDenied");
  expect(message).not.toContain("sb_secret_do_not_log");
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("honors rate-limit retry delays and retries provider 5xx codes wrapped in HTTP 400", async () => {
  storageEnv();
  vi.useFakeTimers();
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({}, { status: 429, headers: { "retry-after": "2" } }),
    )
    .mockResolvedValueOnce(
      Response.json(
        { statusCode: "503", code: "SlowDown", message: "sensitive" },
        { status: 400 },
      ),
    )
    .mockResolvedValueOnce(Response.json({}));
  vi.stubGlobal("fetch", fetcher);
  const retry = vi.fn();
  const uploaded = uploadCourseImage(Buffer.from("same"), {
    attempts: 3,
    onRetry: retry,
  });
  await vi.runAllTimersAsync();
  await uploaded;
  expect(retry.mock.calls[0][0]).toContain("erneut in 2s");
  expect(retry.mock.calls[1][0]).toContain("HTTP 400 / Storage 503 / SlowDown");
});
it("still creates a missing bucket and never mistakes a forbidden response for a missing bucket", async () => {
  storageEnv();
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ statusCode: "404" }, { status: 400 }),
    )
    .mockResolvedValueOnce(Response.json({}));
  vi.stubGlobal("fetch", fetcher);
  await ensureCourseBucket();
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls[1][1].method).toBe("POST");
  fetcher.mockReset().mockResolvedValue(Response.json({}, { status: 401 }));
  await expect(ensureCourseBucket()).rejects.toThrow("HTTP 401");
  expect(fetcher).toHaveBeenCalledTimes(1);
});
