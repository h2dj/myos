import { schema } from '@myos/db';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { requireAccess } from './access';
import type { Actor, Executor } from './context';
import { NotFoundError, ValidationError } from './errors';
const { workspaces } = schema;
export async function personalFinance(db: Executor, actor: Actor, write = false) {
  if (write)
    await db.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${'finance:' + actor.userId}, 0))`,
    );
  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(
      and(
        eq(workspaces.ownerId, actor.userId),
        eq(workspaces.type, 'personal'),
        isNull(workspaces.deletedAt),
      ),
    );
  if (!workspace) throw new NotFoundError('개인 공간');
  await requireAccess(db, actor, workspace.id, 'manage');
  return workspace.id;
}

/** 개인 공간 프로젝트만 연결하며 기존의 삭제된 연결은 유지할 수 있다. */
export async function assertFinanceProject(
  db: Executor,
  workspaceId: string,
  projectId: string | null,
  retainedId?: string | null,
) {
  if (!projectId) return;
  const [project] = await db
    .select({ id: schema.projects.id, deletedAt: schema.projects.deletedAt })
    .from(schema.projects)
    .where(and(eq(schema.projects.id, projectId), eq(schema.projects.workspaceId, workspaceId)));
  if (!project || (project.deletedAt && retainedId !== projectId))
    throw new ValidationError('내 개인 공간의 사용 중인 프로젝트만 연결할 수 있습니다.');
}
export async function financeProjectOptions(db: Executor, workspaceId: string) {
  return db
    .select({
      id: schema.projects.id,
      name: schema.projects.name,
      parentId: schema.projects.parentId,
      deletedAt: schema.projects.deletedAt,
    })
    .from(schema.projects)
    .where(eq(schema.projects.workspaceId, workspaceId))
    .orderBy(schema.projects.name, schema.projects.id);
}
