import { beforeEach, afterEach, expect, it, vi } from "vitest";
import sharp from "sharp";
const state = vi.hoisted(() => ({ admin: true }));
vi.mock("@/server/panel/session", () => ({
  panelIdentity: async () =>
    state.admin ? { actorId: null, mode: "test" } : null,
}));
vi.mock("@/server/media/course-storage", async (original) => ({
  ...(await original<typeof import("@/server/media/course-storage")>()),
  uploadCourseImage: vi.fn(
    async () =>
      "https://storage.example/storage/v1/object/public/coursepics/image.webp",
  ),
}));
import { POST } from "@/app/api/panel/course-images/route";
import { uploadCourseImage } from "@/server/media/course-storage";
beforeEach(() => {
  state.admin = true;
  vi.clearAllMocks();
  vi.stubEnv("AUTH_URL", "https://dentora.test");
});
afterEach(() => vi.unstubAllEnvs());
function request(bytes: Uint8Array, origin = "https://dentora.test") {
  const form = new FormData();
  form.set(
    "file",
    new File([new Uint8Array(bytes)], "image.png", { type: "image/png" }),
  );
  return new Request("https://dentora.test/api/panel/course-images", {
    method: "POST",
    headers: { origin },
    body: form,
  });
}
it("requires a panel session and trusted origin before accepting a file", async () => {
  expect(
    (await POST(request(new Uint8Array(), "https://foreign.test"))).status,
  ).toBe(403);
  state.admin = false;
  expect((await POST(request(new Uint8Array()))).status).toBe(401);
  expect(uploadCourseImage).not.toHaveBeenCalled();
});
it("re-encodes admin uploads as WebP and returns the public coursepics URL", async () => {
  const original = await sharp({
    create: { width: 30, height: 20, channels: 3, background: "purple" },
  })
    .png()
    .toBuffer();
  const response = await POST(request(original));
  expect(response.status).toBe(201);
  expect((await response.json()).url).toContain("/public/coursepics/");
  expect(
    (await sharp(vi.mocked(uploadCourseImage).mock.calls[0][0]).metadata())
      .format,
  ).toBe("webp");
});
it("rejects disguised SVG and oversized files without uploading", async () => {
  expect(
    (
      await POST(
        request(
          new TextEncoder().encode(
            '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="20"><script>alert(1)</script></svg>',
          ),
        ),
      )
    ).status,
  ).toBe(400);
  expect(
    (await POST(request(new Uint8Array(4 * 1024 * 1024 + 65537)))).status,
  ).toBe(413);
  expect(uploadCourseImage).not.toHaveBeenCalled();
});
