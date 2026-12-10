import { z } from "zod";
import { router, panelProcedure } from "../trpc";
import { allMetadata } from "../panel/registry";
import {
  curriculumTree,
  curriculumLesson,
  curriculumSearch,
  specialtyVisibilityList,
  setSpecialtyVisibility,
  setAllSpecialtiesVisibility,
  setLessonVisibility,
} from "../panel/curriculum";
import {
  listRecords,
  readRecord,
  saveRecord,
  deleteRecord,
  relationOptions,
  deletionImpact,
} from "../panel/service";
import {
  listContentReports,
  openContentReportCount,
  contentReportDetail,
  updateContentReport,
} from "../panel/reports";
const target = z.object({ model: z.string().max(60) });
export const panelRouter = router({
  curriculum: panelProcedure.query(() => curriculumTree()),
  curriculumLesson: panelProcedure
    .input(z.object({ id: z.string().min(1).max(150) }))
    .query(({ input }) => curriculumLesson(input.id)),
  setSpecialtyVisibility: panelProcedure
    .input(z.object({ id: z.string().min(1).max(150), isVisible: z.boolean() }))
    .mutation(({ ctx, input }) =>
      setSpecialtyVisibility(input.id, input.isVisible, ctx.panel.actorId),
    ),
  specialtyVisibility: panelProcedure.query(() => specialtyVisibilityList()),
  curriculumSearch: panelProcedure
    .input(z.object({ query: z.string().trim().min(2).max(100) }))
    .query(({ input }) => curriculumSearch(input.query)),
  setAllSpecialtiesVisibility: panelProcedure
    .input(z.object({ isVisible: z.boolean() }))
    .mutation(({ ctx, input }) =>
      setAllSpecialtiesVisibility(input.isVisible, ctx.panel.actorId),
    ),
  setLessonVisibility: panelProcedure
    .input(z.object({ id: z.string().min(1).max(150), isVisible: z.boolean() }))
    .mutation(({ ctx, input }) =>
      setLessonVisibility(input.id, input.isVisible, ctx.panel.actorId),
    ),
  metadata: panelProcedure.query(() => allMetadata()),
  list: panelProcedure
    .input(
      target.extend({
        page: z.number().int().min(0).max(100000).default(0),
        search: z.string().max(150).default(""),
      }),
    )
    .query(({ input }) => listRecords(input.model, input.page, input.search)),
  save: panelProcedure
    .input(
      target.extend({
        key: z.string().max(3000).optional(),
        data: z.record(z.string(), z.unknown()),
      }),
    )
    .mutation(({ ctx, input }) =>
      saveRecord(input.model, input.key, input.data, ctx.panel.actorId),
    ),
  remove: panelProcedure
    .input(
      target.extend({
        key: z.string().max(3000),
        confirmation: z.literal("LÖSCHEN"),
      }),
    )
    .mutation(({ ctx, input }) =>
      deleteRecord(input.model, input.key, ctx.panel.actorId),
    ),
  impact: panelProcedure
    .input(target.extend({ key: z.string().max(3000) }))
    .query(({ input }) => deletionImpact(input.model, input.key)),
  options: panelProcedure
    .input(target.extend({ search: z.string().max(100).default("") }))
    .query(({ input }) => relationOptions(input.model, input.search)),
  record: panelProcedure
    .input(target.extend({ key: z.string().max(3000) }))
    .query(({ input }) => readRecord(input.model, input.key)),
  reports: panelProcedure
    .input(
      z.object({
        page: z.number().int().min(0).max(100000).default(0),
        status: z
          .enum(["OPEN", "IN_REVIEW", "RESOLVED", "REJECTED"])
          .optional(),
        search: z.string().max(150).default(""),
      }),
    )
    .query(({ input }) =>
      listContentReports(input.page, input.status, input.search),
    ),
  report: panelProcedure
    .input(z.object({ id: z.string().min(1).max(150) }))
    .query(({ input }) => contentReportDetail(input.id)),
  reportCount: panelProcedure.query(() => openContentReportCount()),
  updateReport: panelProcedure
    .input(
      z.object({
        id: z.string().min(1).max(150),
        status: z.enum(["OPEN", "IN_REVIEW", "RESOLVED", "REJECTED"]),
        adminNote: z.string().trim().max(2000).optional(),
      }),
    )
    .mutation(({ ctx, input }) =>
      updateContentReport({ ...input, actorId: ctx.panel.actorId }),
    ),
});
