import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CourseStorageRequest } from "../../src/server/media/course-storage";

const curlCodes: Record<number, string> = {
  5: "CURL_DNS",
  6: "CURL_DNS",
  7: "CURL_CONNECT",
  28: "CURL_TIMEOUT",
  35: "CURL_TLS",
  51: "CURL_CERTIFICATE",
  60: "CURL_CERTIFICATE",
  77: "CURL_CERTIFICATE",
  55: "CURL_SEND",
  56: "CURL_RECEIVE",
};
function failure(code: string) {
  return Object.assign(new Error(code), { code });
}
function configValue(value: string) {
  if (/[\r\n\0]/.test(value))
    throw new Error("Ungültiger HTTP-Konfigurationswert.");
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** CLI-only transport: credentials go through stdin, never process arguments or files.
 * curl uses the operating system's TLS stack and standard HTTPS_PROXY/NO_PROXY env.
 */
export function curlStorageRequest(timeoutMs: number): CourseStorageRequest {
  return async (url, init) => {
    if (new URL(url).protocol !== "https:")
      throw new Error("HTTPS erforderlich.");
    const folder = await mkdtemp(join(tmpdir(), "dentora-course-http-"));
    try {
      const output = join(folder, "response.json");
      const headers = join(folder, "response.headers");
      const entries: [string, string][] = [
        ["url", url],
        ["request", init.method ?? "GET"],
        ["max-time", String(timeoutMs / 1000)],
        ["connect-timeout", String(Math.min(30, timeoutMs / 1000))],
        ["output", output],
        ["dump-header", headers],
        ["write-out", "%{http_code}"],
        ["proto", "=https"],
      ];
      new Headers(init.headers).forEach((value, key) =>
        entries.push(["header", `${key}: ${value}`]),
      );
      if (init.body !== undefined && init.body !== null) {
        const body = join(folder, "request.bin");
        await writeFile(
          body,
          Buffer.from(await new Response(init.body).arrayBuffer()),
          { mode: 0o600 },
        );
        entries.push(["data-binary", `@${body}`]);
      }
      const config =
        "silent\nshow-error\n" +
        entries
          .map(([key, value]) => `${key} = ${configValue(value)}`)
          .join("\n") +
        "\n";
      const status = await new Promise<number>((resolve, reject) => {
        const child = spawn(
          process.platform === "win32" ? "curl.exe" : "curl",
          ["-q", "--config", "-"],
          {
            stdio: ["pipe", "pipe", "pipe"],
            windowsHide: true,
          },
        );
        let result = "";
        let aborted = false;
        const abort = () => {
          aborted = true;
          child.kill();
        };
        const timer = setTimeout(abort, timeoutMs + 2000);
        const clean = () => {
          clearTimeout(timer);
          init.signal?.removeEventListener("abort", abort);
        };
        init.signal?.addEventListener("abort", abort, { once: true });
        if (init.signal?.aborted) abort();
        child.stdout.on("data", (data: Buffer) => {
          if (result.length < 32) result += data.toString("utf8");
        });
        // Never print raw provider errors or curl config: either can contain credentials.
        child.stderr.resume();
        child.stdin.on("error", () => {});
        child.once("error", () => {
          clean();
          reject(failure("CURL_UNAVAILABLE"));
        });
        child.once("close", (code) => {
          clean();
          if (aborted) return reject(failure("CURL_TIMEOUT"));
          if (code !== 0)
            return reject(failure(curlCodes[code ?? -1] ?? "CURL_NETWORK"));
          const http = Number(result.trim());
          if (!Number.isInteger(http) || http < 200 || http > 599)
            return reject(failure("CURL_NETWORK"));
          resolve(http);
        });
        child.stdin.end(config);
      });
      const rawHeaders = await readFile(headers, "utf8");
      const finalHeaders =
        rawHeaders
          .trim()
          .split(/\r?\n\r?\n/)
          .at(-1) ?? "";
      const parsed = new Headers();
      for (const line of finalHeaders.split(/\r?\n/).slice(1)) {
        const separator = line.indexOf(":");
        if (separator > 0)
          parsed.append(
            line.slice(0, separator).trim(),
            line.slice(separator + 1).trim(),
          );
      }
      const bytes = await readFile(output);
      return new Response(
        [204, 205, 304].includes(status) ? null : new Uint8Array(bytes),
        { status, headers: parsed },
      );
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  };
}
