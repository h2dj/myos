import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import {
  createProject,
  deleteProject,
  saveFinanceAccount,
  saveFinanceEntry,
  saveFinanceBudget,
  getFinanceOverview,
  getProjectFinance,
  saveFinancePlan,
  postFinancePlan,
  setFinanceEntryDeleted,
} from '../src';
import { db, newUser, newSharedWorkspace } from './helpers';
async function setup() {
  const user = await newUser();
  const a = await createProject(db, user.actor, {
    workspaceId: user.workspaceId,
    name: '프로젝트 A',
  });
  const b = await createProject(db, user.actor, {
    workspaceId: user.workspaceId,
    name: '프로젝트 B',
    parentId: a.id,
  });
  const account = await saveFinanceAccount(db, user.actor, {
    name: '은행',
    kind: 'bank',
    openingBalance: '10000',
  });
  return { ...user, a, b, account };
}
const entry = (
  accountId: string,
  projectId: string | null,
  kind: 'income' | 'expense' = 'expense',
  amount = '1000',
) => ({
  accountId,
  projectId,
  kind,
  amount,
  occurredOn: '2026-01-15',
  targetAccountId: null,
  category: '개발비',
  note: '',
});
it('프로젝트별·전체 수입 지출과 직접 연결 범위를 구분하고 계좌 잔액은 유지한다', async () => {
  const { actor, a, b, account } = await setup();
  await saveFinanceEntry(
    db,
    actor,
    entry(account.id, a.id, 'income', '900719925474099'),
    randomUUID(),
  );
  await saveFinanceEntry(db, actor, entry(account.id, a.id), randomUUID());
  await saveFinanceEntry(db, actor, entry(account.id, b.id, 'expense', '2000'), randomUUID());
  await saveFinanceEntry(db, actor, entry(account.id, null, 'expense', '3000'), randomUUID());
  await saveFinanceBudget(db, actor, {
    month: '2026-01',
    projectId: a.id,
    category: '개발비',
    amount: '1500',
  });
  const all = await getFinanceOverview(db, actor, '2026-01');
  const own = await getFinanceOverview(db, actor, '2026-01', 1, false, a.id);
  expect(all).toMatchObject({ expense: '6000', total: 4 });
  expect(all.budgets).toHaveLength(0);
  expect(own).toMatchObject({
    income: '900719925474099',
    expense: '1000',
    net: '900719925473099',
    total: 2,
  });
  expect(own.balance).toBe(all.balance);
  expect(own.budgets[0]).toMatchObject({ spent: '1000', remaining: '500' });
  expect(await getProjectFinance(db, actor, a.id, '2026-01')).toMatchObject({
    income: '900719925474099',
    expense: '1000',
    net: '900719925473099',
  });
});
it('타인의 개인·공유 프로젝트 연결을 막고 기존 연결 유지·변경·해제를 지원한다', async () => {
  const { actor, a, b, account } = await setup();
  const other = await newUser();
  const foreign = await createProject(db, other.actor, {
    workspaceId: other.workspaceId,
    name: '다른 개인 프로젝트',
  });
  const sharedId = await newSharedWorkspace(actor.userId);
  const shared = await createProject(db, actor, { workspaceId: sharedId, name: '공유 프로젝트' });
  for (const p of [foreign, shared])
    await expect(
      saveFinanceEntry(db, actor, entry(account.id, p.id), randomUUID()),
    ).rejects.toThrow();
  await expect(getProjectFinance(db, other.actor, a.id, '2026-01')).rejects.toThrow();
  const saved = await saveFinanceEntry(db, actor, entry(account.id, a.id), randomUUID());
  await deleteProject(db, actor, a.id);
  await expect(
    saveFinanceEntry(db, actor, entry(account.id, a.id), randomUUID()),
  ).rejects.toThrow();
  const { projectId: _project, ...legacy } = entry(account.id, a.id);
  void _project;
  expect((await saveFinanceEntry(db, actor, legacy, saved.id, true)).projectId).toBe(a.id);
  expect(
    (await saveFinanceEntry(db, actor, entry(account.id, b.id), saved.id, true)).projectId,
  ).toBe(b.id);
  expect(
    (await saveFinanceEntry(db, actor, entry(account.id, null), saved.id, true)).projectId,
  ).toBeNull();
  expect((await getFinanceOverview(db, actor, '2026-01', 1, false, a.id)).total).toBe(0);
});
it('예정 확정은 프로젝트를 이어받고 이후 규칙 변경·삭제 거래 복원은 과거 연결을 바꾸지 않는다', async () => {
  const { actor, a, b, account } = await setup();
  const input = {
    title: '프로젝트 정기 비용',
    projectId: a.id,
    accountId: account.id,
    targetAccountId: null,
    kind: 'expense',
    amount: '1000',
    frequency: 'once',
    startOn: '2026-01-15',
    endOn: null,
    category: '개발비',
    note: '',
  };
  const plan = await saveFinancePlan(db, actor, input, randomUUID());
  const actual = await postFinancePlan(db, actor, plan.id, '2026-01-15', {
    amount: '900',
    occurredOn: '2026-01-15',
  });
  expect(actual.projectId).toBe(a.id);
  await saveFinancePlan(db, actor, { ...input, projectId: b.id }, plan.id, true);
  await setFinanceEntryDeleted(db, actor, actual.id, true);
  expect((await getProjectFinance(db, actor, a.id, '2026-01')).expense).toBe('0');
  const restored = await postFinancePlan(db, actor, plan.id, '2026-01-15', {
    amount: '1000',
    occurredOn: '2026-01-15',
  });
  expect(restored).toMatchObject({ id: actual.id, projectId: a.id, amount: '900' });
  expect((await getProjectFinance(db, actor, b.id, '2026-01')).expense).toBe('0');
});
