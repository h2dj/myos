import { expect, test, type Page } from '@playwright/test';
import { signUp, waitForServerAction } from './helpers';
async function project(page: Page, name: string) {
  await page.goto('/projects');
  await page.getByRole('button', { name: '프로젝트 추가', exact: true }).click();
  const form = page.getByRole('dialog', { name: '프로젝트 추가', exact: true });
  await form.getByLabel('이름', { exact: true }).fill(name);
  await form.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  return page.url().split('/').pop()!;
}
async function budget(page: Page, amount: string) {
  await page.getByRole('button', { name: '예산 추가', exact: true }).click();
  const form = page.getByRole('dialog', { name: '예산 추가', exact: true });
  await form.getByLabel('예산 카테고리').fill('개발비');
  await form.getByLabel('예산 금액 (원)').fill(amount);
  await form.getByRole('button', { name: '예산 저장', exact: true }).click();
  await expect(form).not.toBeVisible();
}
async function entry(page: Page, kind: string, amount: string, note: string) {
  await page.getByRole('button', { name: '거래 추가', exact: true }).click();
  const form = page.getByRole('dialog', { name: '거래 추가', exact: true });
  await form.getByLabel('거래 종류').selectOption(kind);
  await form.getByLabel('금액 (원)', { exact: true }).fill(amount);
  await form.getByLabel('카테고리', { exact: true }).fill('개발비');
  await form.getByLabel('거래 메모').fill(note);
  await form.getByRole('button', { name: '거래 저장', exact: true }).click();
  await expect(form).not.toBeVisible();
  await expect(page.getByRole('row', { name: new RegExp(note) })).toBeVisible();
}
for (const mobile of [false, true])
  test(`프로젝트 재정 연결·수지·범위별 예산·거래 이동 ${mobile ? '모바일' : '데스크톱'}`, async ({
    page,
  }) => {
    if (mobile) await page.setViewportSize({ width: 390, height: 844 });
    await signUp(page);
    const a = await project(page, '재정 A'),
      b = await project(page, '재정 B');
    await page.goto(`/finance?project=${a}`);
    await page.getByRole('button', { name: '계좌 추가', exact: true }).click();
    const account = page.getByRole('dialog', { name: '계좌 추가', exact: true });
    await account.getByLabel('계좌 이름').fill('사업 계좌');
    await account.getByLabel('기초 잔액 (원)').fill('0');
    await account.getByRole('button', { name: '계좌 저장' }).click();
    await expect(account).not.toBeVisible();
    await entry(page, 'income', '100000', 'A 입금');
    await entry(page, 'expense', '30000', 'A 개발비');
    await budget(page, '80000');
    await expect(page.getByRole('article', { name: '개발비 예산' })).toContainText('50,000원 남음');
    await page.goto(`/projects/${a}`);
    const panel = page.getByRole('region', { name: '프로젝트 재정', exact: true });
    await expect(panel).toContainText('누적 수입');
    await expect(panel).toContainText('100,000원');
    await expect(panel).toContainText('30,000원');
    await expect(panel).toContainText('70,000원');
    await panel.getByRole('link', { name: '거래·예산 관리' }).click();
    await expect(page.getByLabel('재정 프로젝트 필터')).toHaveValue(a);
    await page.getByLabel('재정 프로젝트 필터').selectOption(b);
    await expect(page).toHaveURL(new RegExp(`project=${b}`));
    await entry(page, 'expense', '10000', 'B 개발비');
    await budget(page, '70000');
    await page.goto('/finance');
    await budget(page, '100000');
    await expect(page.getByRole('article', { name: '개발비 예산' })).toContainText('60,000원 남음');
    await page.getByLabel('재정 프로젝트 필터').selectOption(a);
    await expect(page.getByRole('article', { name: '개발비 예산' })).toContainText('50,000원 남음');
    await page.getByRole('button', { name: 'A 개발비 거래 수정' }).click();
    const edit = page.getByRole('dialog', { name: '거래 수정', exact: true });
    await edit.getByLabel('재정 프로젝트', { exact: true }).selectOption(b);
    await waitForServerAction(page, () =>
      edit.getByRole('button', { name: '거래 저장', exact: true }).click(),
    );
    await expect(edit).not.toBeVisible();
    await expect(page.getByLabel('재정 프로젝트 필터')).toHaveValue(b);
    await page.goto(`/projects/${a}`);
    await expect(panel).toContainText('누적 지출');
    await expect(panel).not.toContainText('30,000원');
    await expect(panel).toContainText('80,000원 남음');
  });
