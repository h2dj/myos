import {
  reviewPeriod,
  localDateToUtc,
  normalizeLifeBalanceSnapshot,
  type LifeBalanceSnapshot,
} from '@myos/core';
import { schema, type Db } from '@myos/db';
import { and, count, desc, eq, gte, isNull, lt, sql } from 'drizzle-orm';
import type { Actor, Executor } from './context';
import { personalFinance } from './finance-access';
import { parse, isUuid } from './validation';
import { NotFoundError, ValidationError } from './errors';
import { recordAudit } from './audit';
import { periodSnapshotSchema, reviewSelection, reviewTextSchema } from './review-format';
const { periodReviews: reviews, tasks } = schema;
const scope = (actor: Actor, workspaceId: string) =>
  and(eq(reviews.userId, actor.userId), eq(reviews.workspaceId, workspaceId));
async function collect(db: Executor, actor: Actor, workspaceId: string, raw: unknown) {
  const input = parse(reviewSelection, raw);
  const range = reviewPeriod(input.kind, input.date);
  const [user] = await db
    .select({ timezone: schema.users.timezone })
    .from(schema.users)
    .where(eq(schema.users.id, actor.userId));
  if (!user) throw new NotFoundError('사용자');
  const start = localDateToUtc(range.from, user.timezone),
    end = localDateToUtc(range.next, user.timezone);
  const completedWhere = and(
    eq(tasks.workspaceId, workspaceId),
    isNull(tasks.deletedAt),
    eq(tasks.status, 'done'),
    gte(tasks.completedAt, start),
    lt(tasks.completedAt, end),
  );
  const [total] = await db.select({ count: count() }).from(tasks).where(completedWhere);
  const completedTasks = await db
    .select({ id: tasks.id, title: tasks.title, completedAt: tasks.completedAt })
    .from(tasks)
    .where(completedWhere)
    .orderBy(desc(tasks.completedAt), desc(tasks.id))
    .limit(100);
  // 현재 프로젝트 진행률과 선택 기간에 완료한 할 일을 구분한다. 과거 상태를 추정하지 않는다.
  const projectRows = await db.execute<{
    id: string;
    name: string;
    status: 'planned' | 'active' | 'on_hold' | 'completed' | 'archived';
    total: number;
    done: number;
    completedInPeriod: number;
    projectCount: number;
  }>(sql`
    with metrics as (
      select p.id,p.name,p.status,
        count(t.id) filter(where t.status <> 'cancelled')::int as total,
        count(t.id) filter(where t.status = 'done')::int as done,
        count(t.id) filter(where t.status = 'done' and t.completed_at >= ${start.toISOString()} and t.completed_at < ${end.toISOString()})::int as "completedInPeriod"
      from projects p left join tasks t on t.project_id=p.id and t.workspace_id=p.workspace_id and t.deleted_at is null
      where p.workspace_id=${workspaceId} and p.deleted_at is null
      group by p.id
      having count(t.id) filter(where t.status='done' and t.completed_at >= ${start.toISOString()} and t.completed_at < ${end.toISOString()}) > 0
        or (p.start_at >= ${start.toISOString()} and p.start_at < ${end.toISOString()}) or (p.due_at >= ${start.toISOString()} and p.due_at < ${end.toISOString()})
    ) select *, count(*) over()::int as "projectCount" from metrics order by "completedInPeriod" desc,name,id limit 100
  `);
  const [finance] = await db.execute<{ income: string; expense: string; entries: number }>(sql`
    select coalesce(sum(amount) filter(where kind='income'),0)::text as income,
      coalesce(sum(amount) filter(where kind='expense'),0)::text as expense,
      count(*) filter(where kind in ('income','expense'))::int as entries
    from finance_entries where workspace_id=${workspaceId} and user_id=${actor.userId} and deleted_at is null and occurred_on >= ${range.from} and occurred_on <= ${range.to}
  `);
  const life = [];
  for (const framework of ['wheel', 'perma'] as const) {
    const [row] = await db
      .select()
      .from(schema.lifeReviews)
      .where(
        and(
          eq(schema.lifeReviews.workspaceId, workspaceId),
          eq(schema.lifeReviews.userId, actor.userId),
          sql`${schema.lifeReviews.snapshot}->'input'->>'framework' = ${framework}`,
          sql`${schema.lifeReviews.snapshot}->'input'->>'from' >= ${range.from}`,
          sql`${schema.lifeReviews.snapshot}->'input'->>'to' <= ${range.to}`,
        ),
      )
      .orderBy(desc(schema.lifeReviews.createdAt), desc(schema.lifeReviews.id))
      .limit(1);
    if (row) {
      const s = normalizeLifeBalanceSnapshot(row.snapshot as unknown as LifeBalanceSnapshot);
      life.push({
        id: row.id,
        framework,
        from: s.input.from,
        to: s.input.to,
        combined: s.combined,
        selfScore: s.selfScore,
      });
    }
  }
  return periodSnapshotSchema.parse({
    version: 1,
    kind: input.kind,
    from: range.from,
    to: range.to,
    timeZone: user.timezone,
    asOf: new Date().toISOString(),
    completed: total!.count,
    tasks: completedTasks.map((t) => ({ ...t, completedAt: t.completedAt!.toISOString() })),
    projectCount: projectRows[0]?.projectCount ?? 0,
    projects: projectRows.map(({ projectCount: _count, ...p }) => {
      void _count;
      return p;
    }),
    finance: { ...finance!, net: (BigInt(finance!.income) - BigInt(finance!.expense)).toString() },
    life,
  });
}
const typed = (row: typeof reviews.$inferSelect) => ({
  ...row,
  snapshot: periodSnapshotSchema.parse(row.snapshot),
});
export async function previewPeriodReview(db: Db, actor: Actor, raw: unknown) {
  return db.transaction(
    async (tx) => {
      const workspaceId = await personalFinance(tx, actor);
      return collect(tx, actor, workspaceId, raw);
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}
export async function savePeriodReview(db: Db, actor: Actor, raw: unknown, text: unknown) {
  const selection = parse(reviewSelection, raw),
    content = parse(reviewTextSchema, text);
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.transaction(
        async (tx) => {
          const workspaceId = await personalFinance(tx, actor, true);
          const snapshot = await collect(tx, actor, workspaceId, selection);
          const [saved] = await tx
            .insert(reviews)
            .values({
              workspaceId,
              userId: actor.userId,
              kind: selection.kind,
              from: snapshot.from,
              snapshot: snapshot as unknown as Record<string, unknown>,
              ...content,
            })
            .onConflictDoUpdate({
              target: [reviews.userId, reviews.kind, reviews.from],
              set: {
                snapshot: snapshot as unknown as Record<string, unknown>,
                ...content,
                updatedAt: new Date(),
              },
            })
            .returning();
          await recordAudit(tx, actor, {
            workspaceId,
            action: 'period.review.save',
            entityType: 'periodReview',
            entityId: saved!.id,
          });
          return typed(saved!);
        },
        { isolationLevel: 'repeatable read' },
      );
    } catch (error) {
      const failure = error as { code?: string; cause?: { code?: string } };
      if (attempt < 2 && (failure.code === '40001' || failure.cause?.code === '40001')) continue;
      throw error;
    }
  }
}
export async function getPeriodReview(db: Executor, actor: Actor, id: string) {
  if (!isUuid(id)) throw new NotFoundError('회고');
  const workspaceId = await personalFinance(db, actor);
  const [row] = await db
    .select()
    .from(reviews)
    .where(and(scope(actor, workspaceId), eq(reviews.id, id)));
  if (!row) throw new NotFoundError('회고');
  return typed(row);
}
export async function findPeriodReview(db: Executor, actor: Actor, raw: unknown) {
  const input = parse(reviewSelection, raw),
    range = reviewPeriod(input.kind, input.date);
  const workspaceId = await personalFinance(db, actor);
  const [row] = await db
    .select()
    .from(reviews)
    .where(
      and(scope(actor, workspaceId), eq(reviews.kind, input.kind), eq(reviews.from, range.from)),
    );
  return row ? typed(row) : null;
}
export async function listPeriodReviews(db: Executor, actor: Actor, page = 1) {
  if (!Number.isInteger(page) || page < 1 || page > 100000)
    throw new ValidationError('페이지가 올바르지 않습니다.');
  const workspaceId = await personalFinance(db, actor);
  const [total] = await db
    .select({ count: count() })
    .from(reviews)
    .where(scope(actor, workspaceId));
  const pages = Math.max(1, Math.ceil(total!.count / 20)),
    selected = Math.min(page, pages);
  const rows = await db
    .select()
    .from(reviews)
    .where(scope(actor, workspaceId))
    .orderBy(desc(reviews.from), desc(reviews.kind))
    .limit(20)
    .offset((selected - 1) * 20);
  return { reviews: rows.map(typed), total: total!.count, page: selected, pages };
}
export async function deletePeriodReview(db: Db, actor: Actor, id: string) {
  if (!isUuid(id)) throw new NotFoundError('회고');
  return db.transaction(async (tx) => {
    const workspaceId = await personalFinance(tx, actor, true);
    const rows = await tx
      .delete(reviews)
      .where(and(scope(actor, workspaceId), eq(reviews.id, id)))
      .returning({ id: reviews.id });
    if (!rows.length) throw new NotFoundError('회고');
    await recordAudit(tx, actor, {
      workspaceId,
      action: 'period.review.delete',
      entityType: 'periodReview',
      entityId: id,
    });
  });
}
