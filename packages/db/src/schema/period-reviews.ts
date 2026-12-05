import { check, date, index, jsonb, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { id, timestamps } from './_common';
import { users, workspaces } from './identity';
export const periodReviews = pgTable(
  'period_reviews',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<'week' | 'month'>().notNull(),
    from: date('from_date', { mode: 'string' }).notNull(),
    snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull(),
    wentWell: text('went_well').notNull().default(''),
    difficulties: text('difficulties').notNull().default(''),
    nextPlan: text('next_plan').notNull().default(''),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('period_reviews_period_uq').on(t.userId, t.kind, t.from),
    index('period_reviews_owner_idx').on(t.userId, t.workspaceId, t.from),
    check('period_reviews_kind', sql`${t.kind} in ('week', 'month')`),
  ],
);
