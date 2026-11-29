import "../scripts/load-env";
import { parseArgs } from "node:util";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { databaseConfig } from "../src/server/database/config";
import { verifyGermanCurriculum } from "./german/verify";

const { values } = parseArgs({
  options: { "expected-lessons": { type: "string" } },
  strict: true,
});
let db: PrismaClient | undefined;
try {
  const expected =
    values["expected-lessons"] === undefined
      ? undefined
      : Number(values["expected-lessons"]);
  if (
    expected !== undefined &&
    (!Number.isSafeInteger(expected) || expected < 1)
  )
    throw new Error("--expected-lessons benötigt eine positive ganze Zahl.");
  db = new PrismaClient({
    adapter: new PrismaPg({ ...databaseConfig(), max: 1 }),
  });
  const result = await verifyGermanCurriculum(db, expected);
  console.log(
    result.ok ? "GERMAN_DATABASE_OK" : "GERMAN_DATABASE_INCOMPLETE",
    JSON.stringify(result),
  );
  if (!result.ok) process.exitCode = 1;
} catch (error) {
  console.error(
    error instanceof Error && error.constructor === Error
      ? error.message
      : "GERMAN_DATABASE_CHECK_FAILED. Prüfe Migrationen und Datenbankverbindung.",
  );
  process.exitCode = 1;
} finally {
  await db?.$disconnect();
}
