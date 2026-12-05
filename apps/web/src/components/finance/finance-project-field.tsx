'use client';
import { projectPath } from '@myos/core';
import type { FinanceProject } from './types';
import { Field, Select } from '../ui/field';
export function FinanceProjectField({
  projects,
  projectId,
  readOnly = false,
}: {
  projects: FinanceProject[];
  projectId?: string | null;
  readOnly?: boolean;
}) {
  return (
    <Field label="재정 프로젝트">
      <Select name="projectId" defaultValue={projectId ?? ''} disabled={readOnly}>
        <option value="">프로젝트 없음 (전체 재정)</option>
        {projects
          .filter((p) => !p.deletedAt || p.id === projectId)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {projectPath(p, projects)}
              {p.deletedAt ? ' (휴지통)' : ''}
            </option>
          ))}
      </Select>
    </Field>
  );
}
