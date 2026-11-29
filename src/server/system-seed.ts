import type { PrismaClient } from "@prisma/client";

type SystemOperation = <T>(
  operation: (db: PrismaClient) => Promise<T>,
) => Promise<T>;

/** System configuration only: no courses, lessons, questions or example payloads. */
export async function seedSystemRecords(run: SystemOperation) {
  for (const [threshold, title] of [
    [25, "Der erste Schritt"],
    [250, "Wissensdurst"],
    [1000, "Drangeblieben"],
  ] as const)
    await run((db) =>
      db.badge.upsert({
        where: { slug: `xp-${threshold}` },
        create: {
          slug: `xp-${threshold}`,
          title,
          description: `Sammle ${threshold} XP.`,
          category: "XP",
          threshold,
        },
        update: {},
      }),
    );
  for (const [days, price] of [
    [30, 1990],
    [90, 4990],
    [365, 14990],
  ])
    await run((db) =>
      db.product.upsert({
        where: { slug: `pro-${days}` },
        create: {
          slug: `pro-${days}`,
          title: `Zahn Uni Pro · ${days} Tage`,
          description:
            "Zugang zu veröffentlichten Pro-Kursen. Keine automatische Verlängerung.",
          kind: "PRO",
          priceCents: price,
          durationDays: days,
          active: false,
        },
        update: {},
      }),
    );
  for (const period of ["WEEKLY", "MONTHLY"]) {
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    if (period === "WEEKLY")
      start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    else start.setUTCDate(1);
    const end = new Date(start);
    if (period === "WEEKLY") end.setUTCDate(end.getUTCDate() + 7);
    else end.setUTCMonth(end.getUTCMonth() + 1);
    await run((db) =>
      db.leagueSeason.upsert({
        where: { period_startsAt: { period, startsAt: start } },
        create: { period, startsAt: start, endsAt: end },
        update: {},
      }),
    );
  }
}
