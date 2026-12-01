import { apiFetch } from './client';
import type { Defect, HistoryPage, TestRun } from './types';

export interface RunFailure {
  execution_id: number;
  tc_id: number;
  tc_key?: string | null;
  tc_title?: string | null;
  status: string;
  tester?: string | null;
  executed_at?: string | null;
}

export interface CreateDefectInput {
  execution_id: number;
  title: string;
  description?: string;
  severity?: string;
  project_id?: number;
}

export const historyApi = {
  listRuns: (projectId: number, page = 1, limit = 50) =>
    apiFetch<HistoryPage>('/api/history', {
      query: { project_id: projectId, page, limit },
    }),

  runBugs: (runId: number) =>
    apiFetch<{ bugs: Defect[]; failures: RunFailure[] }>(`/api/runs/${runId}/bugs`),

  createDefect: (input: CreateDefectInput) =>
    apiFetch<{ ok: true; defect_id: number }>('/api/defects', {
      method: 'POST',
      body: input,
    }),

  /** Crea un ciclo de retesting con los tests que fallaron/bloquearon. */
  retest: (runId: number) =>
    apiFetch<{ ok: true; suite_id?: number }>(`/api/runs/${runId}/retest`, { method: 'POST' }),

  reportUrl: (runId: number) => `/api/reports/${runId}`,

  /** Estado de entrega del ciclo, con resultados efectivos y retest incluidos. */
  deliveryReportUrl: (runId: number) => `/api/reports/${runId}/delivery`,
};

export const defectsApi = {
  list: (projectId: number) =>
    apiFetch<{ defects: Defect[] }>('/api/defects', { query: { project_id: projectId } }),

  jiraStatus: (projectId: number) =>
    apiFetch<{ statuses: Record<string, { status: string; statusCategory?: string }> }>(
      '/api/defects/jira-status',
      { query: { project_id: projectId } },
    ),

  dismiss: (id: number, dismissed: boolean) =>
    apiFetch<{ ok: true }>(`/api/defects/${id}/dismiss`, {
      method: 'POST',
      body: { dismissed },
    }),

  /** Cambia el estado local del defecto (OPEN, IN_PROGRESS, FIXED, CLOSED, WONT_FIX). */
  setStatus: (id: number, status: string) =>
    apiFetch<{ ok: true }>(`/api/defects/${id}/status`, {
      method: 'PUT',
      body: { status },
    }),
};

export type { Defect, HistoryPage, TestRun };
