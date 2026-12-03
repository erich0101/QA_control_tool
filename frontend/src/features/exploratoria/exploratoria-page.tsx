import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Compass, FileText, Loader2, Plus, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-provider';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import type { ExploratoryHallazgo, ExploratorySession, ExploratoryFlow } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/stores/ui';
import { useSessionStore } from '@/stores/session';
import { useTeam } from '@/features/team/use-team';
import { useProjectUserStories } from '@/features/use-cases/use-use-cases';
import { AddFlowDialog, AddHallazgoDialog, ImportFlowsDialog, StartSessionDialog } from './components/session-dialogs';
import { StatusReportDialog } from './components/status-report-dialog';
import { ExtendDeadlineDialog } from './components/extend-deadline-dialog';
import { EditDatesDialog } from './components/edit-dates-dialog';
import { BlockSessionDialog } from './components/block-session-dialog';
import { RenameSessionDialog } from './components/rename-session-dialog';
import { SessionDetail } from './components/session-detail';
import {
  useExploratoriaMutations,
  useExploratorySession,
  useExploratorySessions,
  useHallazgoEvidence,
} from './use-exploratoria';

type SubTab = 'active' | 'history';

export function ExploratoriaPage() {
  const projectId = useUiStore((s) => s.activeProjectId);
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();

  const subTab: SubTab = params.get('v') === 'history' ? 'history' : 'active';
  const runId = Number(params.get('run')) || null;

  const [search, setSearch] = useState('');
  const [startOpen, setStartOpen] = useState(false);
  const [statusReportOpen, setStatusReportOpen] = useState(false);
  const [deadlineOpen, setDeadlineOpen] = useState(false);
  const [datesOpen, setDatesOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [flowForm, setFlowForm] = useState<{
    mode: 'create' | 'edit';
    flow?: ExploratoryFlow;
  } | null>(null);
  const [hallazgoForm, setHallazgoForm] = useState<{
    mode: 'create' | 'edit';
    hallazgo?: ExploratoryHallazgo;
    /** HU preseleccionada cuando el alta viene desde un bloque de HU. */
    usId?: number | null;
  } | null>(null);

  const status = subTab === 'active' ? 'RUNNING' : 'FINISHED';
  // Mismo criterio que la pantalla de Hallazgos (POST /api/hallazgos).
  const canAddHallazgo = useSessionStore((s) => s.canManage() || s.can('can_create_cu'));
  // Borrar flujos/hallazgos exige rol Admin o Analista QA (requireAdmin).
  const canManage = useSessionStore((s) => s.canManage());
  const { data: sessions = [], isLoading } = useExploratorySessions(projectId, status);
  const { data: detail, isLoading: detailLoading } = useExploratorySession(runId);
  const { data: team = [] } = useTeam();
  const { data: userStories = [] } = useProjectUserStories(projectId);
  const { data: hallazgoEvidence = [], isLoading: hallazgoEvidenceLoading } = useHallazgoEvidence(
    hallazgoForm?.mode === 'edit' ? (hallazgoForm.hallazgo?.id ?? null) : null,
  );
  const mutations = useExploratoriaMutations(projectId, runId);

  const patchParams = (updates: Record<string, string | null>) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(updates)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true },
    );
  };

  /**
   * Al cambiar de proyecto se limpia la sesión abierta y los diálogos: el
   * `?run=` de la URL pertenece al proyecto anterior y, si se conserva, el
   * detalle sigue mostrando datos viejos hasta navegar o recargar.
   */
  const previousProjectRef = useRef(projectId);
  useEffect(() => {
    if (previousProjectRef.current === projectId) return;
    previousProjectRef.current = projectId;

    setSearch('');
    setStartOpen(false);
    setStatusReportOpen(false);
    setDeadlineOpen(false);
    setDatesOpen(false);
    setBlockOpen(false);
    setImportOpen(false);
    setFlowForm(null);
    setHallazgoForm(null);
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('run');
        return next;
      },
      { replace: true },
    );
  }, [projectId, setParams]);

  // Defensa extra: si por una carrera llegara un detalle de otro proyecto,
  // se descarta en vez de mostrarlo con el proyecto activo.
  useEffect(() => {
    if (!detail || !projectId) return;
    const detailProject = detail.run.project_id;
    if (detailProject && Number(detailProject) !== Number(projectId)) {
      patchParams({ run: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, projectId]);

  const filtered = sessions.filter((session) => {
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return (
      (session.name ?? '').toLowerCase().includes(term) ||
      (session.charter ?? '').toLowerCase().includes(term) ||
      String(session.id).includes(term)
    );
  });

  const handleFinish = async (id: number) => {
    const ok = await confirm({
      title: 'Finalizar sesión',
      description:
        '¿Finalizar esta sesión exploratoria? Los flujos quedan guardados y la sesión pasa a Finalizadas.',
      confirmLabel: 'Finalizar',
    });
    if (!ok) return;

    await mutations.finishSession.mutateAsync(id);
    patchParams({ run: null });
  };

  const handleDeleteFlow = async (flow: ExploratoryFlow) => {
    const ok = await confirm({
      title: 'Eliminar flujo',
      description: `¿Eliminar “${flow.title}”? Se borra el test case y su ejecución de la sesión.`,
      confirmLabel: 'Eliminar flujo',
      destructive: true,
    });
    if (!ok) return;
    await mutations.removeFlow.mutateAsync(flow.id);
  };

  const handleDeleteHallazgo = async (hallazgo: ExploratoryHallazgo) => {
    const ok = await confirm({
      title: 'Eliminar hallazgo',
      description: `¿Eliminar “${hallazgo.title}”?${
        hallazgo.jira_key ? ' El ticket de Jira no se elimina.' : ''
      }`,
      confirmLabel: 'Eliminar hallazgo',
      destructive: true,
    });
    if (!ok) return;
    await mutations.removeHallazgo.mutateAsync(hallazgo.id);
  };

  const handleDeleteSession = async (id: number) => {
    const ok = await confirm({
      title: 'Eliminar sesión exploratoria',
      description:
        'Se elimina la sesión completa: flujos ejecutados, ejecuciones, defectos, hallazgos y evidencias asociadas. ' +
        'Los archivos locales de evidencia NO se borran. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar sesión',
      destructive: true,
    });
    if (!ok) return;
    await mutations.deleteSession.mutateAsync(id);
    patchParams({ run: null });
  };

  /** Declarar/quitar cobertura pide confirmación para evitar clicks accidentales. */
  const handleToggleCoverage = async (id: number, ready: boolean) => {
    const ok = await confirm({
      title: ready ? 'Declarar cobertura de TC' : 'Quitar cobertura declarada',
      description: ready
        ? 'Confirmá que ya cargaste los TC de cobertura funcional/negocio. ' +
          'El reporte de estatus dejará de mostrar la alerta de cobertura.'
        : 'Se quitará la declaración de cobertura de la sesión. ' +
          'El reporte de estatus volverá a mostrar la alerta hasta que la declares nuevamente.',
      confirmLabel: ready ? 'Declarar cobertura' : 'Quitar cobertura',
      destructive: !ready,
    });
    if (!ok) return;
    await mutations.setCoverage.mutateAsync({ id, ready });
  };

  if (!projectId) {
    return (
      <div className="mx-auto max-w-xl p-10">
        <EmptyState
          icon={<Compass />}
          title="Seleccioná un proyecto"
          description="Usá el selector de la barra superior para ver sus sesiones exploratorias."
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0">
      {/* ── Sidebar ── */}
      <aside className="flex w-80 shrink-0 flex-col border-r border-border bg-surface">
        <div className="shrink-0 space-y-2 border-b border-border p-3">
          <div className="flex items-center justify-between">
            <span className="text-caption font-bold uppercase tracking-wider text-fg-subtle">
              Exploratoria
            </span>
            <div className="flex gap-1">
              <Badge tone="neutral">{sessions.length} S</Badge>
              <Badge tone="brand">
                {sessions.reduce((acc, session) => acc + (session.flow_count ?? 0), 0)} F
              </Badge>
            </div>
          </div>

          <div className="flex gap-1 rounded-full bg-fill p-1">
            {(
              [
                { id: 'active', label: 'Activas' },
                { id: 'history', label: 'Finalizadas' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => patchParams({ v: tab.id === 'active' ? null : tab.id, run: null })}
                aria-pressed={subTab === tab.id}
                className={cn(
                  'flex-1 rounded-full px-3 py-1 text-caption font-semibold transition-colors',
                  subTab === tab.id ? 'bg-brand text-white' : 'text-fg-muted hover:text-fg',
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-subtle" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar sesión…"
              className="h-8 pl-8 text-footnote"
              aria-label="Buscar sesión"
            />
          </div>

          <Button variant="primary" size="sm" className="w-full" onClick={() => setStartOpen(true)}>
            <Plus />
            Nueva sesión
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="w-full"
            onClick={() => setStatusReportOpen(true)}
          >
            <FileText />
            Reporte de estatus
          </Button>
        </div>

        <div className="scrollbar-apple min-h-0 flex-1 overflow-y-auto p-2">
          {isLoading ? (
            <div className="space-y-2 p-1">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="space-y-2 rounded-md border border-border p-2.5">
                  <Skeleton className="h-2.5 w-16" />
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-2.5 w-24" />
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <p className="p-4 text-center text-footnote text-fg-subtle">
              {sessions.length === 0
                ? subTab === 'active'
                  ? 'No hay sesiones activas.'
                  : 'Todavía no finalizaste ninguna sesión.'
                : 'Sin resultados.'}
            </p>
          ) : (
            <ul className="space-y-1">
              {filtered.map((session) => (
                <SessionRow
                  key={session.id}
                  session={session}
                  isActive={session.id === runId}
                  onSelect={() => patchParams({ run: String(session.id) })}
                />
              ))}
            </ul>
          )}
        </div>
      </aside>

      {/* ── Detalle ── */}
      <section className="min-w-0 flex-1">
        {runId ? (
          detailLoading || !detail ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-6 w-64" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : (
            <SessionDetail
              key={detail.run.id}
              detail={detail}
              projectId={projectId}
              team={team}
              isFinishing={mutations.finishSession.isPending}
              isAssigning={mutations.assignTester.isPending}
              isHallazgoPending={
                mutations.setHallazgoStatus.isPending ||
                mutations.assignHallazgo.isPending ||
                mutations.updateHallazgo.isPending ||
                mutations.removeHallazgo.isPending
              }
              isFlowPending={mutations.updateFlow.isPending || mutations.removeFlow.isPending}
              isCoveragePending={mutations.setCoverage.isPending}
              canDelete={canManage}
              canDeleteSession={canManage}
              onDeleteSession={() => handleDeleteSession(detail.run.id)}
              onToggleCoverage={(ready) =>
                void handleToggleCoverage(detail.run.id, ready)
              }
              onExtendDeadline={() => setDeadlineOpen(true)}
              onEditDates={() => setDatesOpen(true)}
              onRename={() => setRenameOpen(true)}
              onBlock={() => setBlockOpen(true)}
              onEndBlock={(blockId) => {
                void (async () => {
                  const ok = await confirm({
                    title: 'Finalizar bloqueo',
                    description:
                      '¿Retomar el testing? Se registra la fecha y el usuario que finaliza el bloqueo. Las fechas de la sesión no cambian.',
                    confirmLabel: 'Retomar testing',
                  });
                  if (!ok) return;
                  await mutations.endBlock.mutateAsync({ id: detail.run.id, blockId });
                })();
              }}
              isDatesPending={mutations.updateDates.isPending}
              isBlockPending={mutations.startBlock.isPending || mutations.endBlock.isPending}
              onBack={() => patchParams({ run: null })}
              onAddFlow={() => setFlowForm({ mode: 'create' })}
              onImportFlows={() => setImportOpen(true)}
              onAddHallazgo={(usId) => setHallazgoForm({ mode: 'create', usId: usId ?? null })}
              canAddHallazgo={canAddHallazgo}
              onFinish={() => handleFinish(detail.run.id)}
              onAssignTester={(tcId, userId) =>
                mutations.assignTester.mutate({ tcId, userId })
              }
              onHallazgoStatus={(id, status) =>
                mutations.setHallazgoStatus.mutate({ id, status })
              }
              onHallazgoAssign={(id, userId) =>
                mutations.assignHallazgo.mutate({ id, userId })
              }
              onEditFlow={(flow) => setFlowForm({ mode: 'edit', flow })}
              onDeleteFlow={handleDeleteFlow}
              onEditHallazgo={(hallazgo) => setHallazgoForm({ mode: 'edit', hallazgo })}
              onDeleteHallazgo={handleDeleteHallazgo}
              onUploadHallazgoEvidence={(hallazgoId, file, category) =>
                mutations.uploadHallazgoEvidence.mutate({ hallazgoId, file, category })
              }
              onDeleteHallazgoEvidence={(attachmentId) =>
                mutations.deleteEvidence.mutate(attachmentId)
              }
              isHallazgoEvidencePending={mutations.uploadHallazgoEvidence.isPending}
            />
          )
        ) : (
          <div className="flex h-full items-center justify-center p-8">
            <EmptyState
              icon={<Compass />}
              title="Seleccioná una sesión"
              description={
                subTab === 'active'
                  ? 'Iniciá una sesión exploratoria para empezar a registrar flujos.'
                  : 'Elegí una sesión finalizada para revisar sus flujos.'
              }
              action={
                subTab === 'active' ? (
                  <Button variant="primary" onClick={() => setStartOpen(true)}>
                    <Plus />
                    Nueva sesión
                  </Button>
                ) : undefined
              }
            />
          </div>
        )}
      </section>

      <StartSessionDialog
        open={startOpen}
        onOpenChange={setStartOpen}
        isPending={mutations.startSession.isPending}
        onSubmit={async (values) => {
          const result = await mutations.startSession.mutateAsync({
            project_id: projectId,
            name: values.name,
            charter: values.charter,
            timebox_minutes: values.timebox_minutes,
            planned_start_at: values.planned_start_at,
            planned_end_at: values.planned_end_at,
            deadline_at: values.deadline_at,
          });
          patchParams({ v: null, run: String(result.run_id) });
        }}
      />

      {runId && flowForm ? (
        <AddFlowDialog
          open
          onOpenChange={(open) => {
            if (!open) setFlowForm(null);
          }}
          isPending={
            flowForm.mode === 'create'
              ? mutations.addFlow.isPending
              : mutations.updateFlow.isPending
          }
          initial={flowForm.flow}
          userStories={userStories}
          onSubmit={async (values) => {
            if (flowForm.mode === 'edit' && flowForm.flow) {
              await mutations.updateFlow.mutateAsync({ id: flowForm.flow.id, input: values });
              return;
            }
            await mutations.addFlow.mutateAsync({ id: runId, input: values });
          }}
        />
      ) : null}

      {runId && hallazgoForm ? (
        <AddHallazgoDialog
          open
          onOpenChange={(open) => {
            if (!open) setHallazgoForm(null);
          }}
          isPending={
            hallazgoForm.mode === 'create'
              ? mutations.addHallazgo.isPending
              : mutations.updateHallazgo.isPending
          }
          initial={hallazgoForm.hallazgo}
          defaultUsId={hallazgoForm.mode === 'create' ? (hallazgoForm.usId ?? null) : null}
          userStories={userStories}
          evidence={hallazgoForm.mode === 'edit' ? hallazgoEvidence : []}
          isEvidenceLoading={hallazgoEvidenceLoading}
          isEvidenceUploading={mutations.uploadHallazgoEvidence.isPending}
          onUploadEvidence={(file, category) => {
            if (!hallazgoForm.hallazgo) return;
            mutations.uploadHallazgoEvidence.mutate({
              hallazgoId: hallazgoForm.hallazgo.id,
              file,
              category,
            });
          }}
          onDeleteEvidence={(item) => mutations.deleteEvidence.mutate(item.id)}
          onSubmit={async (values, files) => {
            if (hallazgoForm.mode === 'edit' && hallazgoForm.hallazgo) {
              await mutations.updateHallazgo.mutateAsync({
                id: hallazgoForm.hallazgo.id,
                patch: values,
              });
              return;
            }
            const created = await mutations.addHallazgo.mutateAsync(values);
            // Las capturas elegidas en el alta se suben recién cuando el
            // hallazgo ya tiene id (qa_attachments.defect_id).
            for (const item of files ?? []) {
              if (!created?.id) break;
              await mutations.uploadHallazgoEvidence.mutateAsync({
                hallazgoId: created.id,
                file: item.file,
                category: item.category,
                silent: true,
              });
            }
          }}
        />
      ) : null}

      {detail ? (
        <ExtendDeadlineDialog
          open={deadlineOpen}
          onOpenChange={setDeadlineOpen}
          currentDeadline={detail.run.deadline_at ?? null}
          isPending={mutations.extendDeadline.isPending}
          onSubmit={async (values) => {
            await mutations.extendDeadline.mutateAsync({
              id: detail.run.id,
              deadlineAt: values.deadlineAt,
              reason: values.reason,
            });
          }}
        />
      ) : null}

      {detail ? (
        <EditDatesDialog
          open={datesOpen}
          onOpenChange={setDatesOpen}
          current={{
            planned_start_at: detail.run.planned_start_at,
            planned_end_at: detail.run.planned_end_at,
            deadline_at: detail.run.deadline_at,
          }}
          isPending={mutations.updateDates.isPending}
          onSubmit={async (values) => {
            await mutations.updateDates.mutateAsync({ id: detail.run.id, ...values });
          }}
        />
      ) : null}

      {detail ? (
        <RenameSessionDialog
          open={renameOpen}
          onOpenChange={setRenameOpen}
          currentName={detail.run.name ?? ''}
          isPending={mutations.renameSession.isPending}
          onSubmit={async (values) => {
            await mutations.renameSession.mutateAsync({ id: detail.run.id, name: values.name });
          }}
        />
      ) : null}

      {detail ? (
        <ImportFlowsDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          isPending={mutations.importFlows.isPending}
          onSubmit={async (file) => {
            await mutations.importFlows.mutateAsync({ id: detail.run.id, file });
          }}
        />
      ) : null}

      <BlockSessionDialog
        open={blockOpen}
        onOpenChange={setBlockOpen}
        isPending={mutations.startBlock.isPending}
        onSubmit={async (values) => {
          if (!detail) return;
          await mutations.startBlock.mutateAsync({ id: detail.run.id, ...values });
        }}
      />

      <StatusReportDialog
        open={statusReportOpen}
        onOpenChange={setStatusReportOpen}
        projectId={projectId}
      />

      {mutations.deleteSession.isPending ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <div className="flex items-center gap-3 rounded-xl border border-border bg-surface px-5 py-4 shadow-apple-lg">
            <Loader2 className="size-5 animate-spin text-brand" />
            <div>
              <p className="text-footnote font-semibold text-fg">Eliminando sesión…</p>
              <p className="text-caption text-fg-subtle">
                Se están borrando flujos, ejecuciones, hallazgos y evidencias.
              </p>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SessionRow({
  session,
  isActive,
  onSelect,
}: {
  session: ExploratorySession;
  isActive: boolean;
  onSelect: () => void;
}) {
  const finished = session.status === 'FINISHED';

  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={isActive ? 'true' : undefined}
        className={cn(
          'w-full rounded-md border border-transparent border-l-[3px] px-2.5 py-2 text-left transition-colors',
          isActive ? 'border-l-brand bg-brand-soft' : 'border-l-transparent hover:bg-fill-soft',
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-caption text-fg-subtle">#{session.id}</span>
          <Badge tone={finished ? 'neutral' : 'ok'}>{finished ? 'FINALIZADA' : 'EN CURSO'}</Badge>
        </div>

        <p className="mt-1 line-clamp-2 text-footnote font-medium leading-snug text-fg">
          {session.name ?? `Sesión #${session.id}`}
        </p>

        {session.charter ? (
          <p className="mt-0.5 line-clamp-1 text-caption text-fg-subtle">{session.charter}</p>
        ) : null}

        <p className="mt-1 flex flex-wrap items-center gap-2 text-caption text-fg-subtle">
          <span className="text-brand">{session.flow_count ?? 0} flujos</span>
          {(session.hallazgo_count ?? 0) > 0 ? (
            <span className="text-warn">
              {session.hallazgo_count} hallazgo{session.hallazgo_count === 1 ? '' : 's'}
            </span>
          ) : null}
          {session.is_blocked ? <span className="font-semibold text-fail">⏸ bloqueada</span> : null}
          {!session.coverage_ready ? (
            <span className="text-warn">⚠ sin cobertura TC</span>
          ) : null}
          {session.status !== 'FINISHED' && session.deadline_at ? (
            new Date(session.deadline_at) < new Date() ? (
              <span className="text-fail">⏰ vencida</span>
            ) : new Date(session.deadline_at).getTime() - Date.now() <= 86_400_000 ? (
              <span className="text-warn">⏰ vence pronto</span>
            ) : null
          ) : null}
          {(session.fail_count ?? 0) > 0 ? (
            <span className="text-fail">{session.fail_count} FAIL</span>
          ) : null}
          {session.planned_start_at || session.planned_end_at ? (
            <span title="Ventana planificada">
              🗓 {session.planned_start_at
                ? new Date(session.planned_start_at).toLocaleDateString('es-AR')
                : '—'}{' '}
              →{' '}
              {session.planned_end_at
                ? new Date(session.planned_end_at).toLocaleDateString('es-AR')
                : '—'}
            </span>
          ) : session.started_at ? (
            <span>{new Date(session.started_at).toLocaleDateString('es-AR')}</span>
          ) : null}
          {session.planned_end_at &&
          session.deadline_at &&
          new Date(session.deadline_at).getTime() > new Date(session.planned_end_at).getTime() ? (
            <span className="text-warn" title="La fecha límite fue extendida respecto del plan">
              + postergada
            </span>
          ) : null}
        </p>
      </button>
    </li>
  );
}
