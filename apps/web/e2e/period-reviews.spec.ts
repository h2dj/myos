import { expect, test } from '@playwright/test';
import { signUp, waitForServerAction } from './helpers';
for (const mobile of [false, true]) {
  test(`주간·월간 회고 실적·저장·수정·이력·삭제 ${mobile ? '모바일' : '데스크톱'}`, async ({
    page,
  }) => {
    if (mobile) await page.setViewportSize({ width: 390, height: 844 });
    await signUp(page);
    await page.goto('/tasks');
    await page.getByLabel('새 할 일 제목').fill('회고에 표시할 완료 작업');
    await page.getByLabel('새 할 일 제목').press('Enter');
    await waitForServerAction(page, () =>
      page.getByRole('checkbox', { name: '회고에 표시할 완료 작업 완료', exact: true }).check(),
    );
    await page.goto('/reviews');
    const summary = page.getByRole('region', { name: '기간별 실적' });
    await expect(summary).toContainText('1개');
    await expect(page.getByRole('region', { name: '삶의 균형 점수' })).toContainText(
      '이 기간의 진단 기록이 없습니다.',
    );
    await page.getByText('완료한 일 (1개)', { exact: true }).click();
    await expect(summary).toContainText('회고에 표시할 완료 작업');
    await page.getByLabel('잘한 일·감사한 일').fill('꾸준히 실행했다');
    await page.getByLabel('어려웠던 점·배운 점').fill('계획을 작게 나누자');
    await page.getByLabel('다음 기간의 계획').fill('다음 주 운동하기');
    await waitForServerAction(page, () =>
      page.getByRole('button', { name: '회고 저장', exact: true }).click(),
    );
    await expect(page).toHaveURL(/review=[0-9a-f-]{36}&saved=1/);
    await expect(page.getByRole('status')).toContainText('회고를 저장했습니다.');
    const savedUrl = page.url();
    await page.reload();
    await expect(page.getByLabel('다음 기간의 계획')).toHaveValue('다음 주 운동하기');
    await page.getByLabel('다음 기간의 계획').fill('다음 주 2회 운동하기');
    await waitForServerAction(page, () =>
      page.getByRole('button', { name: '회고 저장', exact: true }).click(),
    );
    await expect(page.getByRole('region', { name: '저장한 회고' })).toContainText(
      '저장한 회고 (1개)',
    );
    await page.getByRole('link', { name: '이번 달', exact: true }).click();
    await expect(page.getByLabel('회고 주기')).toHaveValue('month');
    await page.getByLabel('다음 기간의 계획').fill('다음 달 책 읽기');
    await waitForServerAction(page, () =>
      page.getByRole('button', { name: '회고 저장', exact: true }).click(),
    );
    await expect(page.getByRole('region', { name: '저장한 회고' })).toContainText(
      '저장한 회고 (2개)',
    );
    await page.goto(savedUrl);
    await expect(page.getByLabel('다음 기간의 계획')).toHaveValue('다음 주 2회 운동하기');
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: '회고 삭제', exact: true }).click();
    await expect(page.getByRole('region', { name: '저장한 회고' })).toContainText(
      '저장한 회고 (1개)',
    );
    await expect(page.getByLabel('다음 기간의 계획')).toHaveValue('');
  });
}
