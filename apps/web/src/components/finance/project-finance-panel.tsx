import Link from 'next/link';
import { formatWon } from '@myos/core';
import type { getProjectFinance } from '@myos/domain';
export function ProjectFinancePanel({
  projectId,
  finance,
}: {
  projectId: string;
  finance: Awaited<ReturnType<typeof getProjectFinance>>;
}) {
  return (
    <section
      aria-label="프로젝트 재정"
      className="mb-6 space-y-4 rounded-xl border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap justify-between gap-3">
        <h2 className="font-semibold">프로젝트 재정</h2>
        <Link
          href={`/finance?project=${projectId}&month=${finance.month}`}
          className="text-sm text-accent"
        >
          거래·예산 관리
        </Link>
      </div>
      <p className="text-xs text-muted">
        개인 재정 · 이 프로젝트에 직접 연결한 거래만 집계합니다. 하위 프로젝트·이체·예정 거래는
        제외하며 순수지는 계좌 잔액과 다릅니다.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ['누적 수입', finance.income],
          ['누적 지출', finance.expense],
          ['누적 순수지', finance.net],
        ].map(([label, value]) => (
          <div key={label}>
            <p className="text-xs text-muted">{label}</p>
            <p className="text-lg font-semibold">{formatWon(value!)}</p>
          </div>
        ))}
      </div>
      <p className="text-sm">
        {finance.month} · 수입 {formatWon(finance.monthIncome)} · 지출{' '}
        {formatWon(finance.monthExpense)} · 순수지 {formatWon(finance.monthNet)}
      </p>
      <div aria-label="프로젝트 월 예산" className="space-y-2">
        <h3 className="text-sm font-medium">{finance.month} 월 예산</h3>
        {finance.budgets.length === 0 ? (
          <p className="text-xs text-muted">
            프로젝트 예산이 없습니다. 거래·예산 관리에서 추가하세요.
          </p>
        ) : (
          finance.budgets.map((b) => (
            <p key={b.id} className="text-sm">
              {b.category} · {formatWon(b.spent)} / {formatWon(b.amount)} ·{' '}
              <span className={b.exceeded ? 'text-danger' : 'text-muted'}>
                {b.exceeded
                  ? `${formatWon((-BigInt(b.remaining)).toString())} 초과`
                  : `${formatWon(b.remaining)} 남음`}
              </span>
            </p>
          ))
        )}
      </div>
    </section>
  );
}
