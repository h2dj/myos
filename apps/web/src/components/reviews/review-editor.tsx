'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { savePeriodReviewAction, deletePeriodReviewAction } from '@/server/actions/period-reviews';
import { Button } from '../ui/button';
import { Field, Textarea } from '../ui/field';
import { FormMessage } from '../ui/form-message';
export function ReviewEditor({
  kind,
  date,
  saved,
}: {
  kind: 'week' | 'month';
  date: string;
  saved: { id: string; wentWell: string; difficulties: string; nextPlan: string } | null;
}) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="space-y-4"
      action={(form) =>
        startTransition(async () => {
          setError(undefined);
          const result = await savePeriodReviewAction(
            { kind, date },
            {
              wentWell: String(form.get('wentWell') ?? ''),
              difficulties: String(form.get('difficulties') ?? ''),
              nextPlan: String(form.get('nextPlan') ?? ''),
            },
          );
          if (!result.ok) return setError(result.error);
          router.push(`/reviews?review=${result.data.id}&saved=1`);
          router.refresh();
        })
      }
    >
      <fieldset disabled={pending} className="space-y-4">
        <Field label="잘한 일·감사한 일">
          <Textarea name="wentWell" rows={4} maxLength={3000} defaultValue={saved?.wentWell} />
        </Field>
        <Field label="어려웠던 점·배운 점">
          <Textarea
            name="difficulties"
            rows={4}
            maxLength={3000}
            defaultValue={saved?.difficulties}
          />
        </Field>
        <Field label="다음 기간의 계획">
          <Textarea
            name="nextPlan"
            rows={4}
            maxLength={3000}
            defaultValue={saved?.nextPlan}
            placeholder="다음 주 또는 다음 달에 집중할 일과 작은 실천을 적어 보세요."
          />
        </Field>
        <p className="text-xs text-muted">
          저장할 때 최신 실적을 다시 집계합니다. 같은 주·월의 회고는 한 건으로 갱신되며, 별도로
          저장하기 전에는 작성 내용이 보관되지 않습니다.
        </p>
        <FormMessage error={error} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{pending ? '처리 중…' : '회고 저장'}</Button>
          {saved && (
            <Button
              variant="danger"
              onClick={() => {
                if (!confirm('이 회고를 삭제할까요?')) return;
                startTransition(async () => {
                  const r = await deletePeriodReviewAction(saved.id);
                  if (!r.ok) return setError(r.error);
                  router.push(`/reviews?kind=${kind}&date=${date}`);
                  router.refresh();
                });
              }}
            >
              회고 삭제
            </Button>
          )}
        </div>
      </fieldset>
    </form>
  );
}
