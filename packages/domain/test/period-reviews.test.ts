import { expect, it } from 'vitest';
import { schema } from '@myos/db';
import { eq } from 'drizzle-orm';
import { LIFE_FRAMEWORKS } from '@myos/core';
import {
  createProject,
  previewPeriodReview,
  savePeriodReview,
  getPeriodReview,
  listPeriodReviews,
  deletePeriodReview,
  exportWorkspaceBackup,
  sealWorkspaceBackup,
  parseWorkspaceBackup,
  saveFinanceAccount,
  saveFinanceEntry,
  saveLifeBalance,
} from '../src';
import { randomUUID } from 'node:crypto';
import { db, newUser, newSharedWorkspace } from './helpers';
const selection = { kind: 'week', date: '2026-03-08' };
const text = { wentWell: '잘한 일', difficulties: '배운 점', nextPlan: '다음 주 계획' };
it('시간대·DST 경계로 완료한 일과 실제 수지를 집계하고 현재 프로젝트 진척과 진단 점수를 모은다', async () => {
  const { actor, workspaceId } = await newUser();
  await db
    .update(schema.users)
    .set({ timezone: 'America/Los_Angeles' })
    .where(eq(schema.users.id, actor.userId));
  const project = await createProject(db, actor, { workspaceId, name: '회고 프로젝트' });
  for (const [title, completedAt, status, deletedAt] of [
    ['시작 직전', '2026-03-02T07:59:59Z', 'done', null],
    ['시작 포함', '2026-03-02T08:00:00Z', 'done', null],
    ['종료 직전', '2026-03-09T06:59:59Z', 'done', null],
    ['종료 제외', '2026-03-09T07:00:00Z', 'done', null],
    ['다시 열림', '2026-03-05T08:00:00Z', 'todo', null],
    ['삭제된 완료', '2026-03-05T08:00:00Z', 'done', new Date()],
  ] as const)
    await db.insert(schema.tasks).values({
      workspaceId,
      projectId: project.id,
      title,
      status,
      completedAt: new Date(completedAt),
      deletedAt,
    });
  const shared = await newSharedWorkspace(actor.userId);
  await db.insert(schema.tasks).values({
    workspaceId: shared,
    title: '공유 공간 제외',
    status: 'done',
    completedAt: new Date('2026-03-05T08:00:00Z'),
  });
  const account = await saveFinanceAccount(db, actor, {
    name: '은행',
    kind: 'bank',
    openingBalance: '0',
  });
  const target = await saveFinanceAccount(db, actor, {
    name: '현금',
    kind: 'cash',
    openingBalance: '0',
  });
  for (const [kind, amount, occurredOn] of [
    ['income', '999999999999999', '2026-03-02'],
    ['expense', '1234', '2026-03-08'],
    ['expense', '9999', '2026-03-09'],
    ['transfer', '500', '2026-03-05'],
  ] as const)
    await saveFinanceEntry(
      db,
      actor,
      {
        kind,
        amount,
        occurredOn,
        accountId: account.id,
        targetAccountId: kind === 'transfer' ? target.id : null,
        category: '검증',
        note: '',
      },
      randomUUID(),
    );
  await saveLifeBalance(
    db,
    actor,
    {
      framework: 'wheel',
      from: '2026-03-02',
      to: '2026-03-08',
      selfWeight: 50,
      areas: LIFE_FRAMEWORKS.wheel.areas.map((a) => ({
        id: a.id,
        selfScore: 7,
        target: 1,
        tag: '',
        activityIds: [],
      })),
      reflection: '',
      nextAction: '',
    },
    randomUUID(),
  );
  const snapshot = await previewPeriodReview(db, actor, selection);
  expect(snapshot).toMatchObject({
    from: '2026-03-02',
    to: '2026-03-08',
    timeZone: 'America/Los_Angeles',
    completed: 2,
    projectCount: 1,
    finance: { income: '999999999999999', expense: '1234', net: '999999999998765', entries: 2 },
  });
  expect(snapshot.tasks.map((t) => t.title)).toEqual(['종료 직전', '시작 포함']);
  expect(snapshot.projects[0]).toMatchObject({
    name: '회고 프로젝트',
    total: 5,
    done: 4,
    completedInPeriod: 2,
  });
  expect(snapshot.life[0]).toMatchObject({ framework: 'wheel', combined: 7, selfScore: 7 });
});
it('저장 실적은 보존하고 같은 기간 재저장은 한 건을 갱신하며 개인 간 읽기·삭제를 차단한다', async () => {
  const { actor, workspaceId } = await newUser();
  const [saved, retry] = await Promise.all([
    savePeriodReview(db, actor, selection, text),
    savePeriodReview(db, actor, selection, text),
  ]);
  expect(retry.id).toBe(saved.id);
  await db.insert(schema.tasks).values({
    workspaceId,
    title: '나중에 입력',
    status: 'done',
    completedAt: new Date('2026-03-05T08:00:00Z'),
  });
  expect((await getPeriodReview(db, actor, saved.id)).snapshot.completed).toBe(0);
  expect((await previewPeriodReview(db, actor, selection)).completed).toBe(1);
  const updated = await savePeriodReview(
    db,
    actor,
    { kind: 'week', date: '2026-03-02' },
    { ...text, nextPlan: '수정 계획' },
  );
  expect(updated.id).toBe(saved.id);
  expect(updated.snapshot.completed).toBe(1);
  expect((await listPeriodReviews(db, actor)).total).toBe(1);
  const other = await newUser();
  expect((await listPeriodReviews(db, other.actor)).total).toBe(0);
  await expect(getPeriodReview(db, other.actor, saved.id)).rejects.toThrow();
  await expect(deletePeriodReview(db, other.actor, saved.id)).rejects.toThrow();
  await deletePeriodReview(db, actor, saved.id);
  expect((await listPeriodReviews(db, actor)).total).toBe(0);
});
it('백업 v7 회고·이전 v6 호환과 소유자·기간 중복 검증을 유지한다', async () => {
  const { actor, workspaceId } = await newUser();
  await savePeriodReview(db, actor, { kind: 'month', date: '2026-02-15' }, text);
  const backup = await exportWorkspaceBackup(db, actor, workspaceId);
  expect(backup.version).toBe(8);
  expect(backup.tables.periodReviews).toHaveLength(1);
  expect(parseWorkspaceBackup(JSON.stringify(backup))).toEqual(backup);
  const { sha256: _hash, ...legacy } = structuredClone(backup);
  void _hash;
  delete legacy.tables.periodReviews;
  expect(sealWorkspaceBackup({ ...legacy, version: 6 }).version).toBe(6);
  const invalid = structuredClone(backup);
  invalid.tables.periodReviews![0]!.userId = randomUUID();
  expect(() => sealWorkspaceBackup(invalid)).toThrow();
  const duplicate = structuredClone(legacy);
  duplicate.tables.periodReviews = [
    backup.tables.periodReviews![0]!,
    { ...backup.tables.periodReviews![0]!, id: randomUUID() },
  ];
  expect(() => sealWorkspaceBackup({ ...duplicate, version: 7 })).toThrow();
  await expect(
    previewPeriodReview(db, actor, { kind: 'week', date: '2026-02-30' }),
  ).rejects.toThrow();
  await expect(
    savePeriodReview(db, actor, selection, { ...text, nextPlan: 'x'.repeat(3001) }),
  ).rejects.toThrow();
});
