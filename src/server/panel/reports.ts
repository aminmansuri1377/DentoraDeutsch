import "server-only";
import { TRPCError } from "@trpc/server";
import { db } from "../db";
import { atomic } from "../transaction";
import { publicRow } from "./service";
import { signedReportUrl } from "../media/report-storage";
import {
  absoluteAppUrl,
  learnerLessonPath,
  panelRecordPath,
} from "../report/links";

export type ContentReportStatus =
  | "OPEN"
  | "IN_REVIEW"
  | "RESOLVED"
  | "REJECTED";

const PAGE_SIZE = 20;

export async function listContentReports(
  page: number,
  status: ContentReportStatus | undefined,
  search: string,
) {
  const where = {
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { message: { contains: search, mode: "insensitive" as const } },
            {
              lesson: {
                title: { contains: search, mode: "insensitive" as const },
              },
            },
            {
              user: {
                email: { contains: search, mode: "insensitive" as const },
              },
            },
            {
              user: {
                username: { contains: search, mode: "insensitive" as const },
              },
            },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    db.contentReport.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: page * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        status: true,
        targetType: true,
        message: true,
        stepPosition: true,
        lessonVersion: true,
        pagePath: true,
        adminNote: true,
        createdAt: true,
        screenshotPath: true,
        lesson: { select: { id: true, title: true, version: true } },
        user: { select: { email: true, username: true, name: true } },
        lessonBlockId: true,
        questionId: true,
      },
    }),
    db.contentReport.count({ where }),
  ]);
  return {
    rows: rows.map(({ lessonBlockId, questionId, ...row }) => ({
      ...row,
      appUrl: absoluteAppUrl(row.pagePath),
      panelLessonPath: panelRecordPath(
        "Lesson",
        publicRow("Lesson", { id: row.lesson.id }).key,
      ),
      panelTargetPath: questionId
        ? panelRecordPath(
            "Question",
            publicRow("Question", { id: questionId }).key,
          )
        : lessonBlockId
          ? panelRecordPath(
              "LessonBlock",
              publicRow("LessonBlock", { id: lessonBlockId }).key,
            )
          : null,
    })),
    total,
    pages: Math.ceil(total / PAGE_SIZE),
  };
}

export async function openContentReportCount() {
  return db.contentReport.count({ where: { status: "OPEN" } });
}

export async function contentReportDetail(id: string) {
  const report = await db.contentReport.findUnique({
    where: { id },
    include: {
      user: { select: { email: true, username: true, name: true } },
      lesson: {
        select: {
          id: true,
          title: true,
          version: true,
          chapter: {
            select: { title: true, course: { select: { title: true } } },
          },
        },
      },
      lessonBlock: {
        select: { id: true, position: true, stepPosition: true, kind: true, text: true },
      },
      question: {
        select: {
          id: true,
          position: true,
          stepPosition: true,
          prompt: true,
          content: true,
        },
      },
      resolvedBy: { select: { email: true } },
    },
  });
  if (!report) throw new TRPCError({ code: "NOT_FOUND" });
  let screenshotUrl: string | null = null;
  if (report.screenshotPath)
    try {
      screenshotUrl = await signedReportUrl(report.screenshotPath);
    } catch {
      screenshotUrl = null;
    }
  const target =
    report.targetType === "LESSON_BLOCK"
      ? report.lessonBlock
      : report.targetType === "QUESTION"
        ? report.question
        : null;
  return {
    ...report,
    screenshotUrl,
    changedSinceReport: report.lesson.version !== report.lessonVersion,
    targetDeleted: report.targetType !== "LESSON_GENERAL" && !target,
    links: {
      appUrl: absoluteAppUrl(report.pagePath),
      panelLessonPath: panelRecordPath(
        "Lesson",
        publicRow("Lesson", { id: report.lesson.id }).key,
      ),
      panelTargetPath: target
        ? panelRecordPath(
            report.targetType === "LESSON_BLOCK" ? "LessonBlock" : "Question",
            publicRow(
              report.targetType === "LESSON_BLOCK" ? "LessonBlock" : "Question",
              { id: target.id },
            ).key,
          )
        : null,
      learnerPath: learnerLessonPath(report.lesson.id, report.stepPosition),
    },
  };
}

export async function updateContentReport(input: {
  id: string;
  status: ContentReportStatus;
  adminNote?: string;
  actorId: string | null;
}) {
  const resolved = input.status === "RESOLVED" || input.status === "REJECTED";
  return atomic(async (tx) => {
    const report = await tx.contentReport.update({
      where: { id: input.id },
      data: {
        status: input.status,
        ...(input.adminNote === undefined
          ? {}
          : { adminNote: input.adminNote || null }),
        resolvedById: resolved ? input.actorId : null,
        resolvedAt: resolved ? new Date() : null,
      },
      select: { id: true, status: true, adminNote: true, updatedAt: true },
    });
    await tx.auditLog.create({
      data: {
        actorId: input.actorId,
        action: `PANEL_CONTENT_REPORT_${input.status}`,
        entityId: input.id,
      },
    });
    return report;
  });
}
