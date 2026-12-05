import { LIFE_FRAMEWORKS, utcToLocalDate } from '@myos/core';
import { randomUUID } from 'node:crypto';
import { schema, type Db } from '@myos/db';
import {
  ensureUserProfile,
  saveLifeBalance,
  savePeriodReview,
  addRelatedItem,
  saveFinanceComment,
  saveFinanceAccount,
  saveFinancePlan,
  postFinancePlan,
  skipFinancePlan,
  saveFinanceEntry,
  saveFinanceBudget,
  setFinanceEntryDeleted,
  createProject,
  createActivity,
  createActivityPlace,
  createTask,
  createNote,
  createRecurringTask,
  captureInbox,
  convertInboxToTask,
  deleteTask,
  previewNotionImport,
  importNotionSample,
} from '../src';

export async function seedRehearsal(db: Db) {
  const userId = randomUUID();
  const actor = { userId };
  const { personalWorkspaceId: workspaceId } = await ensureUserProfile(db, {
    id: userId,
    email: `${userId}@fixture.invalid`,
    name: '검증용 사용자',
  });
  const place = await createActivityPlace(db, actor, { workspaceId, name: '검증 활동처' });
  const activity = await createActivity(db, actor, {
    workspaceId,
    name: '검증 활동',
    placeId: place.id,
  });
  const parent = await createProject(db, actor, { workspaceId, name: '상위 프로젝트' });
  const child = await createProject(db, actor, {
    workspaceId,
    name: '하위 프로젝트',
    parentId: parent.id,
  });
  const grandchild = await createProject(db, actor, {
    workspaceId,
    name: '세부 프로젝트',
    parentId: child.id,
  });
  const linked = { projectId: grandchild.id, activityId: activity.id, activityPlaceId: place.id };
  await createTask(db, actor, {
    workspaceId,
    title: '검증 할 일',
    ...linked,
    tags: ['업무', '검증'],
  });
  const trash = await createTask(db, actor, { workspaceId, title: '휴지통 항목', ...linked });
  await deleteTask(db, actor, trash.id);
  await createNote(db, actor, {
    workspaceId,
    title: '검증 노트',
    content: '본문',
    projectId: child.id,
    tags: ['검증'],
  });
  await createRecurringTask(
    db,
    actor,
    {
      workspaceId,
      title: '반복 할 일',
      ...linked,
      rule: { freq: 'daily' },
      timezone: 'Asia/Seoul',
      startDate: '2026-10-22',
      tags: ['반복'],
    },
    '2026-10-23',
  );
  const inbox = await captureInbox(db, actor, { workspaceId, content: '연결된 인박스\n설명' });
  await convertInboxToTask(db, actor, inbox.id);
  await captureInbox(db, actor, { workspaceId, content: '미처리 인박스' });
  // 처리 내역과 메모 연결도 검증한다.
  const [note] = await db.select({ id: schema.notes.id }).from(schema.notes);
  const [task] = await db.select({ id: schema.tasks.id }).from(schema.tasks);
  await db.insert(schema.entityLinks).values({
    workspaceId,
    sourceType: 'note',
    sourceId: note!.id,
    targetType: 'task',
    targetId: task!.id,
  });
  const source = {
    text: JSON.stringify([{ id: randomUUID(), title: '가져오기 검증 항목' }]),
    format: 'json' as const,
    mapping: { kind: 'task' as const, columns: { sourceId: 'id', title: 'title' } },
  };
  const preview = await previewNotionImport(db, actor, workspaceId, source, 'Asia/Seoul');
  await importNotionSample(db, actor, workspaceId, source, 'Asia/Seoul', {
    digest: preview.digest,
    selected: [0],
  });
  const reviewDay = utcToLocalDate(new Date(), 'Asia/Seoul');
  await saveLifeBalance(
    db,
    actor,
    {
      framework: 'wheel',
      from: reviewDay,
      to: reviewDay,
      selfWeight: 70,
      reflection: '검증용 회고',
      nextAction: '산책하기',
      areas: LIFE_FRAMEWORKS.wheel.areas.map((a) => ({
        id: a.id,
        selfScore: 6,
        target: 2,
        tag: a.label,
        activityIds: [],
      })),
    },
    randomUUID(),
  );
  const bank = await saveFinanceAccount(db, actor, {
    name: '검증 은행',
    description: '생활비 자동이체용',
    kind: 'bank',
    openingBalance: '100000',
  });
  const credit = await saveFinanceAccount(db, actor, {
    name: '검증 카드',
    description: '월간 결제용',
    kind: 'credit',
    openingBalance: '-10000',
  });
  const payment = {
    projectId: child.id,
    accountId: credit.id,
    targetAccountId: null,
    kind: 'expense',
    amount: '5000',
    category: '식비',
    note: '검증 지출',
    occurredOn: reviewDay,
  };
  await saveFinanceEntry(db, actor, payment, randomUUID());
  await saveFinanceEntry(
    db,
    actor,
    {
      ...payment,
      accountId: bank.id,
      targetAccountId: credit.id,
      kind: 'transfer',
      amount: '10000',
    },
    randomUUID(),
  );
  const removed = await saveFinanceEntry(db, actor, payment, randomUUID());
  await setFinanceEntryDeleted(db, actor, removed.id, true);
  const planned = {
    title: '고정 지출 검증',
    projectId: child.id,
    kind: 'expense',
    accountId: bank.id,
    targetAccountId: null,
    amount: '1000',
    frequency: 'monthly',
    startOn: reviewDay,
    endOn: null,
    category: '고정',
    note: '정기 결제',
  };
  const postedPlan = await saveFinancePlan(db, actor, planned, randomUUID());
  await postFinancePlan(db, actor, postedPlan.id, reviewDay, {
    amount: '900',
    occurredOn: reviewDay,
  });
  const skippedPlan = await saveFinancePlan(
    db,
    actor,
    { ...planned, frequency: 'quarterly' },
    randomUUID(),
  );
  await skipFinancePlan(db, actor, skippedPlan.id, reviewDay, true);
  const projectBudget = await saveFinanceBudget(db, actor, {
    projectId: child.id,
    month: reviewDay.slice(0, 7),
    category: '식비',
    amount: '5000',
    description: '프로젝트 연결 복원 검증',
  });
  await saveFinanceComment(
    db,
    actor,
    { kind: 'budget', id: projectBudget.id },
    { body: '프로젝트 예산 추가 정보' },
    randomUUID(),
  );
  const budget = await saveFinanceBudget(db, actor, {
    month: reviewDay.slice(0, 7),
    category: '식비',
    amount: '20000',
    description: '외식 포함 예산',
  });
  await saveFinanceComment(
    db,
    actor,
    { kind: 'account', id: bank.id },
    { body: '계좌 보충 메모' },
    randomUUID(),
  );
  await saveFinanceComment(
    db,
    actor,
    { kind: 'budget', id: budget.id },
    { body: '예산 보충 메모' },
    randomUUID(),
  );
  const relatedTask = await createTask(db, actor, { workspaceId, title: '연결 검증용 할 일' });
  const relatedActivity = await createActivity(db, actor, { workspaceId, name: '연관 활동' });
  await addRelatedItem(
    db,
    actor,
    { type: 'activity', id: activity.id },
    { type: 'activity', id: relatedActivity.id },
  );
  await addRelatedItem(
    db,
    actor,
    { type: 'activity', id: activity.id },
    { type: 'project', id: parent.id },
  );
  for (const target of [
    { type: 'activity', id: activity.id },
    { type: 'place', id: place.id },
    { type: 'task', id: relatedTask.id },
  ])
    await addRelatedItem(db, actor, { type: 'note', id: note!.id }, target);
  await savePeriodReview(
    db,
    actor,
    { kind: 'week', date: reviewDay },
    { wentWell: '검증 회고', difficulties: '배운 점', nextPlan: '다음 주 집중할 일' },
  );
  return { actor, workspaceId, projectId: child.id };
}
