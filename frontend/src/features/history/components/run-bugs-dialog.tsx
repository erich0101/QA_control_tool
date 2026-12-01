import { useEffect, useState } from 'react';
import { Bug, Rocket, TriangleAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select-field';
import { Skeleton } from '@/components/ui/skeleton';
import { JiraTicketDialog } from '@/features/jira-tickets/jira-ticket-dialog';
import { JiraTraceBadge } from '@/features/jira-tickets/jira-trace-badge';
import type { RunFailure } from '@/lib/api/history';
import type { TestRun } from '@/lib/api/types';
import { useUiStore } from '@/stores/ui';
import { useHistoryMutations, useRunBugs } from '../use-history';

interface RunBugsDialogProps {
  run: TestRun | null;
  onOpenChange: (open: boolean) => void;
}

const DEFECT_STATUS_OPTIONS = ['OPEN', 'IN_PROGRESS', 'FIXED', 'CLOSED', 'WONT_FIX', 'DISMISSED'].map(
  (value) => ({ value, label: value }),
);

const SEVERITY_OPTIONS = ['Crítica', 'Alta', 'Media', 'Baja'].map((value) => ({
  value,
  label: value,
}));

export function RunBugsDialog({ run, onOpenChange }: RunBugsDialogProps) {
  const projectId = useUiStore((s) => s.activeProjectId);
  const { data, isLoading, error } = useRunBugs(run?.id ?? null);
  const { setStatus, createDefect } = useHistoryMutations(projectId);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [jiraOpen, setJiraOpen] = useState(false);
  const [reportFailure, setReportFailure] = useState<RunFailure | null>(null);
  const [reportTitle, setReportTitle] = useState('');
  const [reportSeverity, setReportSeverity] = useState('Media');
  const [reportDescription, setReportDescription] = useState('');

  const bugs = data?.bugs ?? [];
  const failures = data?.failures ?? [];

  // Cada ciclo arranca sin selección.
  useEffect(() => {
    setSelected(new Set());
    setJiraOpen(false);
    setReportFailure(null);
  }, [run?.id]);

  const exportable = bugs.filter((bug) => !bug.jira_key && bug.status !== 'DISMISSED');
  const allSelected = exportable.length > 0 && exportable.every((bug) => selected.has(bug.id));

  const toggle = (id: number) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected(allSelected ? new Set() : new Set(exportable.map((bug) => bug.id)));
  };

  const openReport = (failure: RunFailure) => {
    setReportFailure(failure);
    setReportTitle(
      `FAIL en ${failure.tc_key ?? `TC #${failure.tc_id}`}: ${failure.tc_title ?? 'sin título'}`,
    );
    setReportSeverity('Media');
    setReportDescription('');
  };

  const submitReport = async () => {
    if (!reportFailure || !reportTitle.trim()) return;
    const result = await createDefect.mutateAsync({
      execution_id: reportFailure.execution_id,
      title: reportTitle.trim(),
      severity: reportSeverity,
      description: reportDescription.trim() || undefined,
      project_id: projectId ?? undefined,
    });
    setSelected((current) => new Set(current).add(result.defect_id));
    setReportFailure(null);
  };

  return (
    <>
      <Dialog open={run !== null} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Defectos del ciclo #{run?.id}</DialogTitle>
            <DialogDescription>{run?.suite_title}</DialogDescription>
          </DialogHeader>

          <DialogBody className="space-y-3">
            {isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </div>
            ) : error ? (
              <p className="rounded-md border border-fail/30 bg-fail-soft px-3 py-2 text-footnote text-fail">
                No se pudieron cargar los defectos del ciclo: {(error as Error).message}
              </p>
            ) : bugs.length === 0 && failures.length === 0 ? (
              <EmptyState
                icon={<Bug />}
                title="Sin defectos ni FAIL pendientes"
                description="Este ciclo no reportó bugs ni tiene resultados FAIL/WARN sin defecto."
              />
            ) : (
              <>
                {failures.length > 0 ? (
                  <div className="space-y-2 rounded-lg border border-warn/40 bg-warn-soft/40 p-3">
                    <div className="flex items-center gap-2">
                      <TriangleAlert className="size-4 shrink-0 text-warn" />
                      <p className="text-footnote font-semibold text-fg">
                        FAIL / WARN sin defecto ({failures.length})
                      </p>
                    </div>
                    <p className="text-caption text-fg-subtle">
                      Estos resultados no tienen un bug reportado. Registralo para poder enviarlo a
                      Jira.
                    </p>
                    <ul className="space-y-1.5">
                      {failures.map((failure) => (
                        <li
                          key={failure.execution_id}
                          className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface px-2.5 py-2"
                        >
                          <Badge tone={failure.status === 'FAIL' ? 'fail' : 'warn'}>
                            {failure.status}
                          </Badge>
                          <span className="font-mono text-caption font-bold text-brand">
                            {failure.tc_key ?? `TC #${failure.tc_id}`}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-footnote text-fg-muted">
                            {failure.tc_title ?? 'Sin título'}
                          </span>
                          <Button
                            variant="secondary"
                            size="sm"
                            className="h-7"
                            onClick={() => openReport(failure)}
                          >
                            <Bug />
                            Reportar defecto
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {bugs.length > 0 ? (
                  <>
                    {exportable.length > 0 ? (
                      <div className="flex items-center justify-between">
                        <label className="flex cursor-pointer items-center gap-2 text-footnote text-fg-muted">
                          <input
                            type="checkbox"
                            className="size-4 accent-brand"
                            checked={allSelected}
                            onChange={toggleAll}
                          />
                          Seleccionar todos ({exportable.length} exportables)
                        </label>
                        <p className="text-caption text-fg-subtle">
                          {selected.size} seleccionado{selected.size === 1 ? '' : 's'}
                        </p>
                      </div>
                    ) : null}

                    <ul className="space-y-1.5">
                      {bugs.map((bug) => {
                        const canExport = !bug.jira_key && bug.status !== 'DISMISSED';
                        return (
                          <li
                            key={bug.id}
                            className="flex items-start gap-2 rounded-md border border-border bg-surface-2 px-3 py-2"
                          >
                            <input
                              type="checkbox"
                              className="mt-0.5 size-4 shrink-0 accent-brand"
                              aria-label={`Seleccionar #${bug.id}`}
                              checked={selected.has(bug.id)}
                              disabled={!canExport}
                              title={
                                bug.jira_key
                                  ? 'Ya exportado a Jira'
                                  : bug.status === 'DISMISSED'
                                    ? 'El bug está descartado'
                                    : 'Exportar a Jira'
                              }
                              onChange={() => toggle(bug.id)}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <p className="truncate text-footnote font-medium text-fg">
                                    {bug.title}
                                  </p>
                                  {bug.is_historical ? <Badge tone="warn">HISTÓRICO</Badge> : null}
                                </div>
                                <Badge
                                  tone={
                                    bug.severity === 'Crítica' || bug.severity === 'Alta'
                                      ? 'fail'
                                      : bug.severity === 'Baja'
                                        ? 'ok'
                                        : 'warn'
                                  }
                                >
                                  {bug.severity ?? 'Media'}
                                </Badge>
                              </div>
                              <p className="mt-1 text-caption text-fg-subtle">
                                {bug.tc_title ? `${bug.tc_title} · ` : ''}
                                {bug.is_historical
                                  ? `Defecto del ciclo original${bug.origin_run_id ? ` #${bug.origin_run_id}` : ''}`
                                  : 'Defecto del ciclo'}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                <div className="w-36">
                                  <SelectField
                                    value={bug.status ?? 'OPEN'}
                                    onValueChange={(status) =>
                                      setStatus.mutate({ id: bug.id, status })
                                    }
                                    options={DEFECT_STATUS_OPTIONS}
                                    aria-label={`Estado del bug #${bug.id}`}
                                    disabled={setStatus.isPending}
                                  />
                                </div>
                                <JiraTraceBadge
                                  jiraKey={bug.jira_key}
                                  jiraUrl={bug.jira_url}
                                  jiraStatus={bug.jira_status}
                                />
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                ) : (
                  <p className="text-caption text-fg-subtle">
                    Todavía no hay defectos reportados en este ciclo. Reportá los FAIL/WARN de
                    arriba para poder exportarlos a Jira.
                  </p>
                )}
              </>
            )}
          </DialogBody>

          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cerrar
            </Button>
            <Button
              variant="primary"
              disabled={selected.size === 0}
              onClick={() => setJiraOpen(true)}
            >
              <Rocket />
              Crear {selected.size === 1 ? 'ticket' : 'tickets'} en Jira
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={reportFailure != null} onOpenChange={(open) => !open && setReportFailure(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Reportar defecto</DialogTitle>
            <DialogDescription>
              {reportFailure
                ? `${reportFailure.tc_key ?? `TC #${reportFailure.tc_id}`} · ${reportFailure.tc_title ?? 'Sin título'}`
                : null}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3">
            <Field label="Título" htmlFor="run-defect-title">
              <Input
                id="run-defect-title"
                value={reportTitle}
                onChange={(event) => setReportTitle(event.target.value)}
                placeholder="Resumen del defecto"
              />
            </Field>
            <Field label="Severidad" htmlFor="run-defect-severity">
              <SelectField
                id="run-defect-severity"
                value={reportSeverity}
                onValueChange={setReportSeverity}
                options={SEVERITY_OPTIONS}
              />
            </Field>
            <Field label="Descripción" htmlFor="run-defect-description">
              <Textarea
                id="run-defect-description"
                className="min-h-20"
                value={reportDescription}
                onChange={(event) => setReportDescription(event.target.value)}
                placeholder="Qué falló y en qué contexto"
              />
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setReportFailure(null)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={submitReport}
              loading={createDefect.isPending}
              disabled={!reportTitle.trim()}
            >
              <Bug />
              Reportar defecto
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <JiraTicketDialog
        open={jiraOpen}
        onOpenChange={setJiraOpen}
        projectId={projectId}
        kind="defect"
        items={bugs
          .filter((bug) => selected.has(bug.id))
          .map((bug) => ({
            id: bug.id,
            title: bug.title ?? 'Sin título',
            severity: bug.severity,
            jira_key: bug.jira_key,
          }))}
      />
    </>
  );
}
