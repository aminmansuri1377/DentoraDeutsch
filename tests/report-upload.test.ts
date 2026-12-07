import { beforeEach, it, expect, vi } from "vitest";
import sharp from "sharp";
const state = vi.hoisted(() => ({
  viewer: "melder" as string | undefined,
  upload: vi.fn(async () => {}),
}));
vi.mock("@/server/auth", () => ({
  auth: async () => (state.viewer ? { user: { id: state.viewer } } : null),
}));
vi.mock("@/server/rate-limit", () => ({ limit: async () => true }));
vi.mock("@/server/media/report-storage", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/server/media/report-storage")>();
  return { ...actual, uploadReportImage: state.upload };
});
import { POST } from "../src/app/api/reports/screenshot/route";
import {
  MAX_REPORT_BYTES,
  signedReportUrl,
} from "../src/server/media/report-storage";

beforeEach(() => {
  vi.clearAllMocks();
  state.viewer = "melder";
  vi.stubEnv("AUTH_URL", "https://zahn.test");
});

function request(bytes: Uint8Array | Buffer, origin = "https://zahn.test") {
  const form = new FormData();
  form.append(
    "file",
    new File([new Uint8Array(bytes)], "shot.png", { type: "image/png" }),
  );
  return new Request("https://zahn.test/api/reports/screenshot", {
    method: "POST",
    headers: { origin },
    body: form,
  });
}

it("rejects cross-origin and unauthenticated uploads before storage", async () => {
  expect((await POST(request(Buffer.from("x"), "https://evil.test"))).status).toBe(
    403,
  );
  state.viewer = undefined;
  expect((await POST(request(Buffer.from("x")))).status).toBe(401);
  expect(state.upload).not.toHaveBeenCalled();
});

it("rejects non-images, SVG and oversized files", async () => {
  expect((await POST(request(Buffer.from("kein bild")))).status).toBe(400);
  const svg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
  );
  expect((await POST(request(svg))).status).toBe(400);
  expect((await POST(request(Buffer.alloc(MAX_REPORT_BYTES + 1)))).status).toBe(
    400,
  );
  expect(
    (await POST(request(Buffer.alloc(MAX_REPORT_BYTES + 70000)))).status,
  ).toBe(413);
  expect(state.upload).not.toHaveBeenCalled();
});

it("re-encodes the screenshot into the reporter's private folder", async () => {
  const source = await sharp({
    create: { width: 80, height: 60, channels: 3, background: "#9955bb" },
  })
    .png()
    .toBuffer();
  const response = await POST(request(source));
  expect(response.status).toBe(201);
  const body = (await response.json()) as { path: string };
  expect(body.path).toMatch(/^melder\/[0-9a-f-]{36}\.webp$/);
  expect(state.upload).toHaveBeenCalledTimes(1);
  const [key, bytes] = state.upload.mock.calls[0] as unknown as [string, Buffer];
  expect(key).toBe(body.path);
  const meta = await sharp(bytes).metadata();
  expect(meta.format).toBe("webp");
});

it("returns an absolute storage signed url matching the image config", async () => {
  vi.stubEnv("SUPABASE_URL", "https://projekt.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_test");
  const fetchMock = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          signedURL: "/object/sign/report/melder/shot.webp?token=abc",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  );
  vi.stubGlobal("fetch", fetchMock);
  const url = new URL(await signedReportUrl("melder/shot.webp", 300));
  expect(url.origin).toBe("https://projekt.supabase.co");
  expect(url.pathname).toBe("/storage/v1/object/sign/report/melder/shot.webp");
  expect(url.searchParams.get("token")).toBe("abc");
  const [endpoint] = fetchMock.mock.calls[0] as unknown as [string];
  expect(endpoint).toBe(
    "https://projekt.supabase.co/storage/v1/object/sign/report/melder/shot.webp",
  );
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
