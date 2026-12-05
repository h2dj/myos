import { shiftCalendarDate } from './calendar';
/** 월요일~일요일의 주간 또는 달력 월 전체. 입력은 사용자 시간대의 날짜다. */
export function reviewPeriod(kind: 'week' | 'month', date: string) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const from =
    kind === 'week' ? shiftCalendarDate(date, -((weekday + 6) % 7)) : `${date.slice(0, 7)}-01`;
  const next =
    kind === 'week'
      ? shiftCalendarDate(from, 7)
      : new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)), 1, 12))
          .toISOString()
          .slice(0, 10);
  return {
    kind,
    from,
    to: shiftCalendarDate(next, -1),
    next,
    previous: shiftCalendarDate(from, -1),
  };
}
