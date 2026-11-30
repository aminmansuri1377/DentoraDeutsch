import type { PrismaClient } from "@prisma/client";
import { setTimeout as delay } from "node:timers/promises";

export type ImportDatabaseContext = {
  stage:
    | "verify-media"
    | "read-existing-lessons"
    | "read-specialty-position"
    | "ensure-specialty"
    | "ensure-course"
    | "ensure-chapter"
    | "import-lesson"
    | "count-lessons"
    | "archive-legacy";
  topicKey?: string;
  chapterId?: string;
  lessonId?: string;
  completed?: number;
  total?: number;
  batch?: number;
  batches?: number;
};
export type ImportDatabaseOperation = <T>(
  operation: (db: PrismaClient) => Promise<T>,
  context: ImportDatabaseContext,
) => Promise<T>;

const transient = new Set([
  "P1001",
  "P1002",
  "P1008",
  "P1017",
  "P2024",
  "P2034",
  "P2037",
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EPIPE",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "ECONNABORTED",
  "QUERY_TIMEOUT",
  "08000",
  "08001",
  "08003",
  "08006",
  "08007",
  "08P01",
  "40001",
  "40P01",
  "53300",
  "53400",
  "55P03",
  "57014",
  "57P01",
  "57P02",
  "57P03",
]);
const permanent = new Set([
  "P1000",
  "P1003",
  "P1010",
  "P1011",
  "P1012",
  "P1013",
  "P1014",
  "P2000",
  "P2002",
  "P2003",
  "P2005",
  "P2006",
  "P2007",
  "P2009",
  "P2011",
  "P2012",
  "P2013",
  "P2014",
  "P2015",
  "P2016",
  "P2017",
  "P2018",
  "P2019",
  "P2020",
  "P2021",
  "P2022",
  "P2023",
  "P2025",
  "P2026",
  "P2027",
  "P2030",
  "P2031",
  "P2033",
  "22001",
  "22003",
  "22P02",
  "23502",
  "23503",
  "23505",
  "23514",
  "28000",
  "28P01",
  "42501",
  "42P01",
  "42703",
  "42601",
  "CERT_HAS_EXPIRED",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "ERR_TLS_CERT_ALTNAME_INVALID",
]);
const adapterCodes: Record<string, string> = {
  ConnectionClosed: "P1017",
  DatabaseNotReachable: "P1001",
  SocketTimeout: "ETIMEDOUT",
  TransactionWriteConflict: "P2034",
  TooManyConnections: "P2037",
  DatabaseDoesNotExist: "P1003",
  DatabaseAccessDenied: "P1010",
  AuthenticationFailed: "P1000",
  TlsConnectionError: "P1011",
  UniqueConstraintViolation: "P2002",
  ForeignKeyConstraintViolation: "P2003",
  TableDoesNotExist: "P2021",
  ColumnNotFound: "P2022",
  LengthMismatch: "P2000",
};

/** Read only known error fields. Never return a driver message, SQL or connection URL. */
export function importDatabaseError(error: unknown) {
  if (error instanceof Error && error.constructor === Error) {
    const inputCode = [
      "PREUPLOADED_BUCKET_MISSING",
      "PREUPLOADED_BUCKET_NOT_PUBLIC",
      "MEDIA_MANIFEST_MISSING",
    ].find(
      (code) =>
        error.message === `${code}.` || error.message.startsWith(`${code}: `),
    );
    if (inputCode) return { code: inputCode, retryable: false };
  }
  const queue: { value: unknown; depth: number }[] = [
    { value: error, depth: 0 },
  ];
  const seen = new Set<object>();
  const codes: string[] = [];
  let expiredTransaction = false,
    disconnected = false,
    queryTimeout = false;
  for (let visited = 0; queue.length && visited < 32; visited++) {
    const { value, depth } = queue.shift()!;
    if (!value || typeof value !== "object" || seen.has(value)) continue;
    seen.add(value);
    const record = value as Record<string, unknown>;
    for (const key of ["code", "errorCode", "originalCode", "sqlState"]) {
      const code = record[key];
      if (
        typeof code === "string" &&
        (transient.has(code) ||
          permanent.has(code) ||
          /^P\d{4}$/.test(code) ||
          /^(?:\d{2}|F0|HV|P0|XX)[A-Z0-9]{3}$/.test(code))
      )
        codes.push(code);
    }
    if (
      typeof record.kind === "string" &&
      Object.hasOwn(adapterCodes, record.kind)
    )
      codes.push(adapterCodes[record.kind]);
    // Prisma P2028 also covers programming errors. Only expiration/start timeouts
    // qualify for retry; a generic "transaction closed" message does not.
    for (const key of ["message", "error"]) {
      const message = record[key];
      if (typeof message !== "string") continue;
      expiredTransaction ||=
        /transaction[^\n]*(?:expired|timed out)|(?:timeout|time.?out)[^\n]*transaction|unable to start a transaction in the given time/i.test(
          message,
        );
      disconnected ||=
        /^(?:Connection (?:terminated|ended) unexpectedly|Connection terminated|Client has encountered a connection error)/i.test(
          message,
        );
      queryTimeout ||= /^Query read timeout\b/i.test(message);
    }
    if (depth >= 5) continue;
    for (const key of [
      "cause",
      "meta",
      "error",
      "driverAdapterError",
      "originalError",
      "errors",
    ])
      if (record[key] && typeof record[key] === "object") {
        const nested = record[key];
        if (Array.isArray(nested))
          for (const entry of nested.slice(0, 8))
            queue.push({ value: entry, depth: depth + 1 });
        else queue.push({ value: nested, depth: depth + 1 });
      }
  }
  const hardFailure = codes.find((code) => permanent.has(code));
  const recoverable = codes.find((code) => transient.has(code));
  const code =
    hardFailure ??
    recoverable ??
    (codes.includes("P2028") && expiredTransaction ? "P2028" : undefined) ??
    (disconnected ? "P1017" : queryTimeout ? "QUERY_TIMEOUT" : undefined) ??
    codes[0] ??
    "UNKNOWN";
  return {
    code,
    retryable:
      !hardFailure &&
      (transient.has(code) || (code === "P2028" && expiredTransaction)),
  };
}

type ImportDatabaseDiagnostic = ImportDatabaseContext & {
  code: string;
  retryable: boolean;
  attempt: number;
  attempts: number;
  retriesUsed: number;
};
export class ImportDatabaseFailure extends Error {
  constructor(readonly diagnostic: ImportDatabaseDiagnostic) {
    super("DATABASE_IMPORT_FAILED");
    this.name = "ImportDatabaseFailure";
  }
}

/** Only for reads, empty-update unique upserts, and complete resumable lesson
 * transactions. Never wrap individual child inserts or arbitrary app writes. */
export function createImportDatabaseRunner(
  createClient: () => PrismaClient,
  options: {
    attempts?: number;
    maxTotalRetries?: number;
    wait?: (ms: number) => Promise<unknown>;
    log?: (line: string) => void;
  } = {},
) {
  const attempts = options.attempts ?? 3;
  const maxTotalRetries = options.maxTotalRetries ?? 20;
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 8)
    throw new Error("--db-attempts muss zwischen 1 und 8 liegen.");
  if (!Number.isInteger(maxTotalRetries) || maxTotalRetries < 0)
    throw new Error("Ungültige Gesamtzahl der Datenbank-Wiederholungen.");
  let client: PrismaClient | undefined;
  let retriesUsed = 0;
  const getClient = () => (client ??= createClient());
  const close = async () => {
    const previous = client;
    client = undefined;
    await previous?.$disconnect().catch(() => {});
  };
  const run: ImportDatabaseOperation = async (operation, context) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await operation(getClient());
      } catch (error) {
        const failure = importDatabaseError(error);
        const diagnostic = {
          ...context,
          ...failure,
          attempt,
          attempts,
          retriesUsed,
        };
        if (
          !failure.retryable ||
          attempt >= attempts ||
          retriesUsed >= maxTotalRetries
        )
          throw new ImportDatabaseFailure(diagnostic);
        retriesUsed++;
        const delayMs = Math.min(8000, 1000 * 2 ** (attempt - 1));
        options.log?.(
          `DATABASE_RETRY ${JSON.stringify({ ...diagnostic, retriesUsed, nextAttempt: attempt + 1, delayMs })}`,
        );
        await close();
        await (options.wait ?? delay)(delayMs);
      }
    }
  };
  return { run, getClient, close };
}
