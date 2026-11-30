import { expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import {
  createImportDatabaseRunner,
  ImportDatabaseFailure,
  importDatabaseError,
} from "../prisma/german/database-retry";

const context = {
  stage: "import-lesson" as const,
  lessonId: "de_fixture",
  completed: 25,
  total: 2161,
};
function client() {
  return { $disconnect: vi.fn(async () => {}) } as unknown as PrismaClient;
}

it("reconnects with a fresh client and retries the whole operation with bounded backoff", async () => {
  const clients: PrismaClient[] = [],
    log = vi.fn(),
    wait = vi.fn(async (_ms: number) => {});
  const database = createImportDatabaseRunner(
    () => {
      const next = client();
      clients.push(next);
      return next;
    },
    { attempts: 3, log, wait },
  );
  const operation = vi.fn(async (db: PrismaClient) => {
    if (db !== clients[2])
      throw Object.assign(new Error("private driver detail"), {
        code: "P1017",
      });
    return "completed";
  });
  expect(await database.run(operation, context)).toBe("completed");
  expect(clients).toHaveLength(3);
  expect(operation.mock.calls.map(([db]) => db)).toEqual(clients);
  expect(wait.mock.calls.map(([ms]) => ms)).toEqual([1000, 2000]);
  expect(clients[0].$disconnect).toHaveBeenCalledOnce();
  expect(clients[1].$disconnect).toHaveBeenCalledOnce();
  expect(log.mock.calls[0][0]).toContain('"completed":25');
  expect(log.mock.calls[0][0]).not.toContain("private driver detail");
  await database.close();
  expect(clients[2].$disconnect).toHaveBeenCalledOnce();
});

it.each([
  "P2002",
  "P2003",
  "P2021",
  "P1000",
  "P1011",
  "28P01",
  "42501",
  "SELF_SIGNED_CERT_IN_CHAIN",
])("does not retry a permanent %s error", async (code) => {
  const factory = vi.fn(client),
    wait = vi.fn(async () => {});
  const database = createImportDatabaseRunner(factory, { wait });
  const operation = vi.fn(async () => {
    throw { code, message: "never display" };
  });
  await expect(database.run(operation, context)).rejects.toMatchObject({
    diagnostic: { ...context, code, retryable: false, attempt: 1 },
  });
  expect(operation).toHaveBeenCalledOnce();
  expect(factory).toHaveBeenCalledOnce();
  expect(wait).not.toHaveBeenCalled();
  await database.close();
});

it("extracts nested adapter codes and only retries expired P2028 transactions", () => {
  expect(
    importDatabaseError(new Error("PREUPLOADED_BUCKET_NOT_PUBLIC.")),
  ).toEqual({ code: "PREUPLOADED_BUCKET_NOT_PUBLIC", retryable: false });
  expect(
    importDatabaseError({
      code: "P2010",
      meta: {
        driverAdapterError: { cause: { kind: "postgres", code: "57P01" } },
      },
    }),
  ).toEqual({ code: "57P01", retryable: true });
  expect(
    importDatabaseError({
      meta: { driverAdapterError: { cause: { kind: "ConnectionClosed" } } },
    }),
  ).toEqual({ code: "P1017", retryable: true });
  expect(importDatabaseError({ errorCode: "P1001" })).toEqual({
    code: "P1001",
    retryable: true,
  });
  expect(
    importDatabaseError({
      code: "P2028",
      meta: {
        error:
          "Transaction already closed: A query cannot be executed on an expired transaction.",
      },
    }),
  ).toEqual({ code: "P2028", retryable: true });
  expect(
    importDatabaseError({
      code: "P2028",
      message: "Unable to start a transaction in the given time.",
    }),
  ).toEqual({ code: "P2028", retryable: true });
  expect(
    importDatabaseError({
      code: "P2028",
      message: "Transaction already committed.",
    }),
  ).toEqual({ code: "P2028", retryable: false });
  expect(importDatabaseError(new Error("Query read timeout"))).toEqual({
    code: "QUERY_TIMEOUT",
    retryable: true,
  });
  expect(
    importDatabaseError(new Error("Connection terminated unexpectedly")),
  ).toEqual({ code: "P1017", retryable: true });
  expect(
    importDatabaseError({ code: "P2002", cause: { code: "ECONNRESET" } }),
  ).toEqual({ code: "P2002", retryable: false });
});

it("stops at the per-operation limit and never includes raw error details", async () => {
  const secret = "postgresql://fixture:TOP_SECRET@db.example/postgres";
  const log = vi.fn(),
    operation = vi.fn(async () => {
      throw { code: "P1017", message: secret, meta: { error: secret } };
    });
  const database = createImportDatabaseRunner(client, {
    attempts: 2,
    wait: async () => {},
    log,
  });
  let failure: unknown;
  try {
    await database.run(operation, context);
  } catch (error) {
    failure = error;
  }
  expect(failure).toBeInstanceOf(ImportDatabaseFailure);
  expect(failure).toMatchObject({
    diagnostic: { ...context, code: "P1017", attempt: 2, attempts: 2 },
  });
  expect(operation).toHaveBeenCalledTimes(2);
  expect(JSON.stringify({ failure, logs: log.mock.calls })).not.toContain(
    "TOP_SECRET",
  );
  expect(importDatabaseError({ code: secret, message: secret })).toEqual({
    code: "UNKNOWN",
    retryable: false,
  });
  await database.close();
});

it("caps retries across the entire import instead of starting an unlimited retry loop", async () => {
  const wait = vi.fn(async () => {});
  const database = createImportDatabaseRunner(client, {
    attempts: 8,
    maxTotalRetries: 1,
    wait,
  });
  let calls = 0;
  await database.run(async () => {
    if (calls++ === 0) throw { code: "ECONNRESET" };
    return true;
  }, context);
  const blocked = vi.fn(async () => {
    throw { code: "P1001" };
  });
  await expect(database.run(blocked, context)).rejects.toMatchObject({
    diagnostic: { retriesUsed: 1, attempt: 1 },
  });
  expect(blocked).toHaveBeenCalledOnce();
  expect(wait).toHaveBeenCalledOnce();
  await database.close();
});
