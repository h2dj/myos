'use server';
import { savePeriodReview, deletePeriodReview } from '@myos/domain';
import { db } from '../db';
import { runAction } from '../action';
export async function savePeriodReviewAction(selection: unknown, text: unknown) {
  return runAction(({ actor }) => savePeriodReview(db, actor, selection, text), ['/reviews']);
}
export async function deletePeriodReviewAction(id: string) {
  return runAction(({ actor }) => deletePeriodReview(db, actor, id), ['/reviews']);
}
