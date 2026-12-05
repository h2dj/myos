import { z } from 'zod';
import { reviewPeriod } from '@myos/core';
export const reviewDate = z.iso
  .date()
  .refine(
    (d) => d >= '1900-01-01' && d <= '2099-12-31',
    '날짜는 1900년부터 2099년까지 지정하세요.',
  );
export const reviewSelection = z
  .object({ kind: z.enum(['week', 'month']), date: reviewDate })
  .strict();
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const money = z
  .string()
  .regex(/^-?\d+$/)
  .max(100);
export const periodSnapshotSchema = z
  .object({
    version: z.literal(1),
    kind: z.enum(['week', 'month']),
    from: z.iso.date(),
    to: z.iso.date(),
    timeZone: z
      .string()
      .max(100)
      .refine((v) => {
        try {
          new Intl.DateTimeFormat('en', { timeZone: v });
          return true;
        } catch {
          return false;
        }
      }),
    asOf: z.iso.datetime(),
    completed: count,
    tasks: z
      .array(
        z
          .object({ id: z.uuid(), title: z.string().max(500), completedAt: z.iso.datetime() })
          .strict(),
      )
      .max(100),
    projectCount: count,
    projects: z
      .array(
        z
          .object({
            id: z.uuid(),
            name: z.string().max(200),
            status: z.enum(['planned', 'active', 'on_hold', 'completed', 'archived']),
            total: count,
            done: count,
            completedInPeriod: count,
          })
          .strict(),
      )
      .max(100),
    finance: z.object({ income: money, expense: money, net: money, entries: count }).strict(),
    life: z
      .array(
        z
          .object({
            id: z.uuid(),
            framework: z.enum(['wheel', 'perma']),
            from: z.iso.date(),
            to: z.iso.date(),
            combined: z.number().min(0).max(10),
            selfScore: z.number().min(0).max(10),
          })
          .strict(),
      )
      .max(2),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (!z.iso.date().safeParse(v.from).success || !z.iso.date().safeParse(v.to).success) return;
    const range = reviewPeriod(v.kind, v.from);
    if (
      range.from !== v.from ||
      range.to !== v.to ||
      v.completed < v.tasks.length ||
      v.projectCount < v.projects.length
    )
      ctx.addIssue({ code: 'custom', message: '회고 기간 또는 집계가 올바르지 않습니다.' });
  });
export type PeriodReviewSnapshot = z.infer<typeof periodSnapshotSchema>;
export const reviewTextSchema = z
  .object({
    wentWell: z.string().trim().max(3000),
    difficulties: z.string().trim().max(3000),
    nextPlan: z.string().trim().max(3000),
  })
  .strict();
