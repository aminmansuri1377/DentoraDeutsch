import { afterEach, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { access, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const mock = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn: mock.spawn }));
import { curlStorageRequest } from "../prisma/german/upload-transport";

afterEach(() => {
  mock.spawn.mockReset();
});
function fakeCurl(
  options: { status?: number; exit?: number; spawnError?: boolean } = {},
) {
  const captured: {
    config?: string;
    fields?: Record<string, string[]>;
    body?: string;
  } = {};
  mock.spawn.mockImplementation(() => {
    const child = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      stdin: new PassThrough(),
      kill: vi.fn(),
    });
    let config = "";
    child.stdin.on("data", (data: Buffer) => {
      config += data.toString();
    });
    child.stdin.on("end", async () => {
      captured.config = config;
      const fields: Record<string, string[]> = {};
      for (const line of config.split("\n")) {
        const separator = line.indexOf(" = ");
        if (separator < 0) continue;
        const key = line.slice(0, separator);
        (fields[key] ??= []).push(JSON.parse(line.slice(separator + 3)));
      }
      captured.fields = fields;
      if (options.spawnError) {
        child.emit("error", new Error("raw secret must never be surfaced"));
        child.emit("close", -1);
        return;
      }
      if (options.exit) {
        child.emit("close", options.exit);
        return;
      }
      if (fields["data-binary"])
        captured.body = await readFile(
          fields["data-binary"][0].slice(1),
          "utf8",
        );
      await writeFile(fields.output[0], '{"ok":true}');
      await writeFile(
        fields["dump-header"][0],
        `HTTP/1.1 200 Connection established\r\n\r\nHTTP/2 ${options.status ?? 201}\r\nContent-Type: application/json\r\nRetry-After: 2\r\n\r\n`,
      );
      child.stdout.write(String(options.status ?? 201));
      child.emit("close", 0);
    });
    return child;
  });
  return captured;
}

it("sends credentials through stdin, preserves uploaded bytes and removes temporary files", async () => {
  const captured = fakeCurl();
  const response = await curlStorageRequest(60000)(
    "https://storage.example/upload",
    {
      method: "POST",
      headers: {
        apikey: "sb_secret_fixture",
        Authorization: "Bearer jwt_fixture",
        "Content-Type": "image/webp",
      },
      body: "image-bytes",
    },
  );
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({ ok: true });
  expect(response.headers.get("retry-after")).toBe("2");
  expect(captured.body).toBe("image-bytes");
  expect(captured.fields?.header).toContain("apikey: sb_secret_fixture");
  expect(JSON.stringify(mock.spawn.mock.calls[0])).not.toContain(
    "sb_secret_fixture",
  );
  expect(JSON.stringify(mock.spawn.mock.calls[0])).not.toContain("jwt_fixture");
  expect(captured.config).not.toContain("insecure");
  expect(captured.fields?.["connect-timeout"]).toEqual(["30"]);
  expect(captured.fields?.["max-time"]).toEqual(["60"]);
  await expect(
    access(dirname(captured.fields!.output[0])),
  ).rejects.toMatchObject({ code: "ENOENT" });
});

it("returns HTTP failures to the shared retry logic and maps curl timeouts to safe error codes", async () => {
  fakeCurl({ status: 503 });
  expect(
    (await curlStorageRequest(60000)("https://storage.example/upload", {}))
      .status,
  ).toBe(503);
  fakeCurl({ exit: 28 });
  await expect(
    curlStorageRequest(60000)("https://storage.example/upload", {}),
  ).rejects.toMatchObject({ code: "CURL_TIMEOUT" });
  fakeCurl({ spawnError: true });
  await expect(
    curlStorageRequest(60000)("https://storage.example/upload", {}),
  ).rejects.toMatchObject({ code: "CURL_UNAVAILABLE" });
});

it("rejects insecure destinations without invoking a process", async () => {
  await expect(
    curlStorageRequest(60000)("http://storage.example/upload", {}),
  ).rejects.toThrow("HTTPS");
  expect(mock.spawn).not.toHaveBeenCalled();
});
