import { expect, it } from 'vitest';
import { reviewPeriod } from './review-period';
it('주간은 월요일~일요일이며 연도 경계를 넘고 이전·다음 기간을 이동한다', () => {
  expect(reviewPeriod('week', '2027-01-01')).toEqual({
    kind: 'week',
    from: '2026-12-28',
    to: '2027-01-03',
    previous: '2026-12-27',
    next: '2027-01-04',
  });
  expect(reviewPeriod('week', '2026-12-06').from).toBe('2026-11-30');
  expect(reviewPeriod('week', '2026-12-07').from).toBe('2026-12-07');
});
it('월간은 윤년·평년과 연말의 실제 마지막 날짜를 사용한다', () => {
  expect(reviewPeriod('month', '2024-02-15').to).toBe('2024-02-29');
  expect(reviewPeriod('month', '2026-02-15').to).toBe('2026-02-28');
  expect(reviewPeriod('month', '2026-12-31').next).toBe('2027-01-01');
});
