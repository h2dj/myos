import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { reviewPeriod, utcToLocalDate } from '@myos/core';
import {
  DomainError,
  NotFoundError,
  previewPeriodReview,
  getPeriodReview,
  findPeriodReview,
  listPeriodReviews,
} from '@myos/domain';
import { requireSession } from '@/server/auth/session';
import { db } from '@/server/db';
import { PageHeader } from '@/components/page-header';
import { ReviewEditor } from '@/components/reviews/review-editor';
import { buttonClass } from '@/components/ui/button';
export const metadata: Metadata = { title: '주간·월간 회고' };
const won = (value: string) => `${BigInt(value).toLocaleString('ko-KR')}원`;
export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{
    kind?: string;
    date?: string;
    review?: string;
    page?: string;
    live?: string;
    saved?: string;
  }>;
}) {
  const { actor, user } = await requireSession();
  const q = await searchParams;
  const page = q.page && /^\d{1,5}$/.test(q.page) && Number(q.page) > 0 ? Number(q.page) : 1;
  const history = await listPeriodReviews(db, actor, page);
  const savedById = q.review
    ? await getPeriodReview(db, actor, q.review).catch((e) => {
        if (e instanceof NotFoundError) notFound();
        throw e;
      })
    : null;
  const kind = savedById?.kind ?? (q.kind === 'month' ? 'month' : 'week');
  const date = savedById?.from ?? q.date ?? utcToLocalDate(new Date(), user.timezone);
  const result = await (async () => {
    try {
      const saved = savedById ?? (await findPeriodReview(db, actor, { kind, date }));
      const snapshot =
        saved && q.live !== '1'
          ? saved.snapshot
          : await previewPeriodReview(db, actor, { kind, date });
      return { saved, snapshot, error: undefined };
    } catch (e) {
      if (e instanceof DomainError) {
        return { saved: null, snapshot: null, error: e.message };
      }
      throw e;
    }
  })();
  const error = result.error;
  const snapshot = result.snapshot;
  const period = snapshot ? reviewPeriod(snapshot.kind, snapshot.from) : null;
  const href = (date: string) => `/reviews?kind=${kind}&date=${date}`;
  return (
    <>
      <PageHeader
        title="주간·월간 회고"
        description="개인 공간의 실적을 돌아보고 다음 주·달의 계획을 남깁니다."
      />
      <form key={`${kind}:${date}`} method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <label className="text-sm">
          회고 주기
          <select
            name="kind"
            defaultValue={kind}
            className="ml-2 rounded border border-border bg-surface p-2"
          >
            <option value="week">주간</option>
            <option value="month">월간</option>
          </select>
        </label>
        <label className="text-sm">
          기간에 포함된 날짜
          <input
            type="date"
            name="date"
            required
            min="1900-01-01"
            max="2099-12-31"
            defaultValue={date}
            className="ml-2 rounded border border-border bg-surface p-2"
          />
        </label>
        <button type="submit" className={buttonClass('secondary')}>
          기간 조회
        </button>
        <Link
          href={`/reviews?kind=week&date=${utcToLocalDate(new Date(), user.timezone)}`}
          className="text-sm text-accent"
        >
          이번 주
        </Link>
        <Link
          href={`/reviews?kind=month&date=${utcToLocalDate(new Date(), user.timezone)}`}
          className="text-sm text-accent"
        >
          이번 달
        </Link>
      </form>
      {error && (
        <p role="alert" className="mb-4 text-danger">
          {error}
        </p>
      )}
      {q.saved === '1' && result?.saved && (
        <p role="status" className="mb-4 text-sm text-accent">
          회고를 저장했습니다.
        </p>
      )}
      {snapshot && period && (
        <>
          <section aria-label="기간별 실적" className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold">
                {kind === 'week' ? '주간' : '월간'} 회고 · {snapshot.from} ~ {snapshot.to}
              </h2>
              <nav className="flex gap-3 text-sm" aria-label="회고 기간 이동">
                {period.previous >= '1900-01-01' && (
                  <Link href={href(period.previous)}>이전 기간</Link>
                )}
                {period.next <= '2099-12-31' && <Link href={href(period.next)}>다음 기간</Link>}
              </nav>
            </div>
            <p className="text-xs text-muted">
              {result.saved && q.live !== '1' ? '저장 당시 실적' : '최신 실적 미리보기'} · 집계
              시간대 {snapshot.timeZone} · 집계 시각{' '}
              {new Date(snapshot.asOf).toLocaleString('ko-KR', { timeZone: snapshot.timeZone })}.
              진행 중인 기간의 수치는 현재까지 기록된 값입니다.
            </p>
            {result.saved && (
              <Link
                className="inline-block text-sm text-accent"
                href={`${href(snapshot.from)}&live=1`}
              >
                최신 실적으로 다시 보기
              </Link>
            )}
            <div className="grid gap-3 sm:grid-cols-4">
              {[
                ['완료한 일', `${snapshot.completed}개`],
                ['수입', won(snapshot.finance.income)],
                ['지출', won(snapshot.finance.expense)],
                ['순수지', won(snapshot.finance.net)],
              ].map(([title, value]) => (
                <div key={title} className="rounded-xl border border-border bg-surface p-4">
                  <p className="text-xs text-muted">{title}</p>
                  <p className="mt-1 text-xl font-semibold">{value}</p>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted">
              개인 공간의 삭제되지 않은 완료 상태 할 일을 완료일로 집계합니다. 재정은 실제 거래일
              기준 수입·지출 {snapshot.finance.entries}건이며 이체·예정 거래는 제외합니다.
            </p>
            <details className="rounded-xl border border-border p-4">
              <summary className="cursor-pointer font-medium">
                완료한 일 ({snapshot.completed}개)
              </summary>
              {snapshot.completed === 0 ? (
                <p className="mt-3 text-sm text-muted">이 기간에 완료한 일이 없습니다.</p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm">
                  {snapshot.tasks.map((t) => (
                    <li key={t.id}>
                      {t.title}{' '}
                      <span className="text-xs text-muted">
                        {utcToLocalDate(new Date(t.completedAt), snapshot.timeZone)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {snapshot.completed > snapshot.tasks.length && (
                <p className="mt-3 text-xs text-muted">
                  합계는 전체 실적이며 목록은 최근 100건만 표시합니다.
                </p>
              )}
            </details>
            <section aria-label="프로젝트 진척" className="rounded-xl border border-border p-4">
              <h3 className="font-medium">관련 프로젝트 ({snapshot.projectCount}개)</h3>
              <p className="mt-1 text-xs text-muted">
                기간 내 완료한 일이 있거나 시작·마감일이 있는 프로젝트입니다. 진행률은 집계 시점의
                전체 할 일 기준이며 취소한 일은 제외합니다. 과거 시점의 진행률 변화량을 뜻하지
                않습니다.
              </p>
              {snapshot.projects.length === 0 ? (
                <p className="mt-3 text-sm text-muted">관련 프로젝트가 없습니다.</p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {snapshot.projects.map((p) => (
                    <li key={p.id} className="flex flex-wrap justify-between gap-2 text-sm">
                      <span>{p.name}</span>
                      <span className="text-muted">
                        {p.total ? Math.round((p.done / p.total) * 100) : 0}% ({p.done}/{p.total}) ·
                        기간 내 완료 {p.completedInPeriod}개
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {snapshot.projectCount > snapshot.projects.length && (
                <p className="text-xs text-muted">
                  목록은 기간 내 완료가 많은 순으로 100개까지 표시합니다.
                </p>
              )}
            </section>
            <section aria-label="삶의 균형 점수" className="rounded-xl border border-border p-4">
              <h3 className="font-medium">삶의 균형</h3>
              <p className="mt-1 text-xs text-muted">
                평가 기간 전체가 회고 기간에 포함된 진단 중 프레임워크별 가장 최근 저장 점수입니다.
                진단이 없으면 점수를 계산하지 않습니다.
              </p>
              {snapshot.life.length === 0 ? (
                <p className="mt-3 text-sm text-muted">
                  이 기간의 진단 기록이 없습니다.{' '}
                  <Link href="/life-balance" className="text-accent">
                    삶의 균형 진단하기
                  </Link>
                </p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm">
                  {snapshot.life.map((l) => (
                    <li key={l.id}>
                      {l.framework === 'wheel' ? 'Wheel of Life' : 'PERMA'} · 종합{' '}
                      {l.combined.toFixed(1)}/10 · 자기평가 {l.selfScore.toFixed(1)}/10{' '}
                      <span className="text-xs text-muted">
                        ({l.from} ~ {l.to})
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </section>
          <section
            aria-label="회고 작성"
            className="my-6 rounded-xl border border-border bg-surface p-5"
          >
            <h2 className="mb-4 font-semibold">돌아보기와 다음 계획</h2>
            <ReviewEditor
              key={`${kind}:${result.saved?.id ?? snapshot.from}:${result.saved?.updatedAt.toISOString() ?? 'draft'}`}
              kind={kind}
              date={snapshot.from}
              saved={result.saved}
            />
          </section>
        </>
      )}
      <section aria-label="저장한 회고" className="mt-8 space-y-3">
        <h2 className="font-semibold">저장한 회고 ({history.total}개)</h2>
        {history.reviews.length === 0 ? (
          <p className="text-sm text-muted">아직 저장한 회고가 없습니다.</p>
        ) : (
          <ul className="space-y-2">
            {history.reviews.map((r) => (
              <li key={r.id}>
                <Link href={`/reviews?review=${r.id}`} className="text-sm text-accent">
                  {r.kind === 'week' ? '주간' : '월간'} · {r.snapshot.from} ~ {r.snapshot.to}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <nav aria-label="회고 이력 페이지" className="flex gap-3 text-sm">
          {history.page > 1 && (
            <Link href={`/reviews?page=${history.page - 1}`}>이전 회고 목록</Link>
          )}
          <span>
            {history.page} / {history.pages}
          </span>
          {history.page < history.pages && (
            <Link href={`/reviews?page=${history.page + 1}`}>다음 회고 목록</Link>
          )}
        </nav>
      </section>
    </>
  );
}
