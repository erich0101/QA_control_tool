import { useState } from 'react';
import {
  Ban,
  Bug,
  CalendarClock,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Pencil,
  Paperclip,
  Play,
  Plus,
  Square,
  Ticket,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/label';
import { ReadField } from '@/components/ui/read-field';
import type {
  EvidenceItem,
  ExploratoryAttachment,
  ExploratoryDetail,
  ExploratoryFlow,
  ExploratoryHallazgo,
  User,
} from '@/lib/api/types';
import { HALLZGO_STATUSES } from '@/lib/api/types';
import { EXPLORATORY_STATUSES } from '@/lib/api/types';
import { reportsApi } from '@/lib/api/reports';
import { cn } from '@/lib/utils';
import { SelectField } from '@/components/ui/select-field';
import { JiraTicketDialog } from '@/features/jira-tickets/jira-ticket-dialog';
import { JiraTraceBadge } from '@/features/jira-tickets/jira-trace-badge';
import { EvidencePanel } from '@/features/hallazgos/components/evidence-panel';
import { BugsReportDialog } from './bugs-report-dialog';
import { FlowDetail } from './flow-detail';
import { useHallazgoEvidence } from '../use-exploratoria';

interface SessionDetailProps {
  detail: ExploratoryDetail;
  projectId: number | null;
  team: User[];
  isFinishing: boolean;
  isAssigning: boolean;
  isHallazgoPending: boolean;
  isFlowPending: boolean;
  isCoveragePending: boolean;
  isDatesPending: boolean;
  isBlockPending: boolean;
  canDelete: boolean;
  canDeleteSession: boolean;
  canAddHallazgo: boolean;
  onBack: () => void;
  onAddFlow: () => void;
  onImportFlows: () => void;
  onAddHallazgo: (usId?: number | null) => void;
  onFinish: () => void;
  onDeleteSession: () => void;
  onToggleCoverage: (ready: boolean) => void;
  onExtendDeadline: () => void;
  onEditDates: () => void;
  onRename: () => void;
  onBlock: () => void;
  onEndBlock: (blockId: number) => void;
  onAssignTester: (tcId: number, userId: number | null) => void;
  onHallazgoStatus: (id: number, status: string) => void;
  onHallazgoAssign: (id: number, userId: number | null) => void;
  onEditFlow: (flow: ExploratoryFlow) => void;
  onDeleteFlow: (flow: ExploratoryFlow) => void;
  onEditHallazgo: (hallazgo: ExploratoryHallazgo) => void;
  onDeleteHallazgo: (hallazgo: ExploratoryHallazgo) => void;
  onUploadHallazgoEvidence: (hallazgoId: number, file: File, category: string) => void;
  onDeleteHallazgoEvidence: (attachmentId: number) => void;
  isHallazgoEvidencePending: boolean;
}

const STATUS_LABEL: Record<string, string> = {
  OK: 'OK',
  FAIL: 'FAIL',
  WARNING: 'WARN',
  BLOCK: 'BLOCK',
  SKIP: 'SKIP',
  PENDING: 'PEND',
};

const STATUS_TONE: Record<string, 'ok' | 'fail' | 'warn' | 'neutral'> = {
  OK: 'ok',
  FAIL: 'fail',
  WARNING: 'warn',
  BLOCK: 'warn',
  SKIP: 'neutral',
  PENDING: 'neutral',
};

export function SessionDetail({
  detail,
  projectId,
  team,
  isFinishing,
  isAssigning,
  isHallazgoPending,
  isFlowPending,
  isCoveragePending,
  isDatesPending,
  isBlockPending,
  canDelete,
  canDeleteSession,
  canAddHallazgo,
  onBack,
  onAddFlow,
  onImportFlows,
  onAddHallazgo,
  onFinish,
  onDeleteSession,
  onToggleCoverage,
  onExtendDeadline,
  onEditDates,
  onRename,
  onBlock,
  onEndBlock,
  onAssignTester,
  onHallazgoStatus,
  onHallazgoAssign,
  onEditFlow,
  onDeleteFlow,
  onEditHallazgo,
  onDeleteHallazgo,
  onUploadHallazgoEvidence,
  onDeleteHallazgoEvidence,
  isHallazgoEvidencePending,
}: SessionDetailProps) {
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [jiraHallazgoId, setJiraHallazgoId] = useState<number | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const { run, flows, executions, defects, attachments, hallazgos = [], extensions = [], blocks = [], active_block: activeBlock = null } = detail;
  const isFinished = run.status === 'FINISHED';
  const jiraHallazgo = hallazgos.find((hallazgo) => hallazgo.id === jiraHallazgoId) ?? null;

  const execByTc = new Map(executions.map((exec) => [exec.tc_id, exec]));
  const total = flows.length;

  const counts = { OK: 0, FAIL: 0, WARNING: 0, BLOCK: 0, SKIP: 0, PENDING: 0 };
  for (const flow of flows) {
    const status = (execByTc.get(flow.id)?.status as keyof typeof counts) ?? 'PENDING';
    if (status in counts) counts[status] += 1;
    else counts.PENDING += 1;
  }

  const tested = total - counts.PENDING;
  const progress = total > 0 ? Math.round((tested / total) * 100) : 0;
  /**
   * Dos lecturas de aceptación:
   *  - Evaluada: OK / (OK + FAIL + WARNING). Calidad de lo que ya se probó.
   *  - Total: OK / total de flujos. Los pendientes (y BLOCK/SKIP) cuentan como
   *    no aceptados, para no declarar 100% con el regresivo incompleto.
   */
  const evaluables = counts.OK + counts.FAIL + counts.WARNING;
  const acceptanceEvaluated = evaluables > 0 ? Math.round((counts.OK / evaluables) * 100) : null;
  const acceptanceTotal = total > 0 ? Math.round((counts.OK / total) * 100) : null;
  const coverageReady = Boolean(run.coverage_ready);

  const deadline = run.deadline_at ? new Date(run.deadline_at) : null;
  const hoursToDeadline = deadline ? (deadline.getTime() - Date.now()) / 3_600_000 : null;
  const deadlineOverdue = hoursToDeadline !== null && hoursToDeadline <= 0;
  const deadlineNear = hoursToDeadline !== null && hoursToDeadline > 0 && hoursToDeadline <= 24;
  const deadlineLabel = deadline
    ? deadline.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })
    : 'sin definir';
  const remainingLabel = (() => {
    if (hoursToDeadline === null) return '';
    const absMs = Math.abs(hoursToDeadline) * 3_600_000;
    const days = Math.floor(absMs / 86_400_000);
    const hours = Math.floor((absMs % 86_400_000) / 3_600_000);
    const minutes = Math.max(1, Math.floor((absMs % 3_600_000) / 60_000));
    if (days > 0) return `${days} día${days === 1 ? '' : 's'}${hours ? ` y ${hours} h` : ''}`;
    if (hours > 0) return `${hours} h ${minutes} min`;
    return `${minutes} min`;
  })();

  /** Semáforo para las dos aceptaciones (mismo criterio visual). */
  const acceptanceTone = (value: number | null) =>
    value == null
      ? 'bg-fill-soft text-fg-muted'
      : value >= 80
        ? 'bg-ok-soft text-ok'
        : value >= 50
          ? 'bg-warn-soft text-warn'
          : 'bg-fail-soft text-fail';

  const openDefectsFor = (flow: ExploratoryFlow) => {
    const resolved = new Set([
      'FIXED', 'CLOSED', 'CERRADO', 'WONT_FIX', 'DISMISSED', 'RESUELTO', 'RESOLVED', 'DESCARTADO',
    ]);
    return defectsFor(flow).filter(
      (defect) => !resolved.has(String(defect.status || 'OPEN').toUpperCase()),
    );
  };

  const defectsFor = (flow: ExploratoryFlow) => {
    const exec = execByTc.get(flow.id);
    return exec ? defects.filter((defect) => defect.execution_id === exec.id) : [];
  };

  type Row =
    | { kind: 'flow'; rowId: string; flow: ExploratoryFlow }
    | { kind: 'hallazgo'; rowId: string; hallazgo: ExploratoryHallazgo };

  /** Tickets Jira vinculados a la fila: hallazgo directo o defectos del TC. */
  const jiraTicketsFor = (row: Row): Array<{ key: string; url?: string | null }> => {
    if (row.kind === 'hallazgo') {
      return row.hallazgo.jira_key
        ? [{ key: row.hallazgo.jira_key, url: row.hallazgo.jira_url }]
        : [];
    }
    return defectsFor(row.flow)
      .filter((defect) => Boolean(defect.jira_key))
      .map((defect) => ({ key: defect.jira_key as string, url: defect.jira_url }));
  };

  // Hallazgos y flujos conviven en la misma grilla: el hallazgo se identifica
  // con un badge y no participa de las métricas de ejecución.
  const rows: Row[] = [
    ...flows.map((flow) => ({ kind: 'flow' as const, rowId: `flow-${flow.id}`, flow })),
    ...hallazgos.map((hallazgo) => ({
      kind: 'hallazgo' as const,
      rowId: `hallazgo-${hallazgo.id}`,
      hallazgo,
    })),
  ];

  const HALLZGO_STATUS_TONE: Record<string, 'ok' | 'warn' | 'fail' | 'neutral' | 'brand'> = {
    OPEN: 'warn',
    IN_PROGRESS: 'brand',
    FIXED: 'ok',
    CLOSED: 'neutral',
    WONT_FIX: 'neutral',
  };

  // ── Filtros (tipo, estado y tester) ─────────────────────────
  const FLOW_STATUSES = [...EXPLORATORY_STATUSES, 'PENDING'];
  const [typeFilter, setTypeFilter] = useState<'all' | 'flow' | 'hallazgo'>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [testerFilter, setTesterFilter] = useState('all');

  const testerName = (row: Row) =>
    row.kind === 'flow'
      ? (execByTc.get(row.flow.id)?.tester ??
        team.find((user) => user.id === row.flow.assigned_to)?.name ??
        '')
      : (row.hallazgo.assignee_name ?? row.hallazgo.reporter_name ?? '');

  const statusOf = (row: Row) =>
    row.kind === 'flow' ? (execByTc.get(row.flow.id)?.status ?? 'PENDING') : row.hallazgo.status;

  const statusOptions =
    typeFilter === 'flow'
      ? FLOW_STATUSES
      : typeFilter === 'hallazgo'
        ? [...HALLZGO_STATUSES]
        : [...FLOW_STATUSES, ...HALLZGO_STATUSES];

  // Los testers disponibles dependen del tipo elegido (TC vs hallazgo).
  const scopedRows = typeFilter === 'all' ? rows : rows.filter((row) => row.kind === typeFilter);
  const testerNames = [...new Set(scopedRows.map(testerName).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );
  const hasUnassigned = scopedRows.some((row) => !testerName(row));
  const filtersActive =
    typeFilter !== 'all' || statusFilter !== 'all' || testerFilter !== 'all';

  const filteredRows = rows.filter((row) => {
    if (typeFilter !== 'all' && row.kind !== typeFilter) return false;
    if (statusFilter !== 'all' && statusOf(row) !== statusFilter) return false;
    if (testerFilter === '__none__') return !testerName(row);
    if (testerFilter !== 'all' && testerName(row) !== testerFilter) return false;
    return true;
  });

  /**
   * Agrupación por HU: se activa si algún flujo o hallazgo ya está vinculado.
   * Dentro de cada bloque, flujos y hallazgos se ordenan cronológicamente por
   * fecha de creación para llevar el control semántico de la sesión.
   * Las sesiones históricas sin HU conservan la tabla plana de siempre.
   */
  const hasHuGroups =
    flows.some((flow) => flow.us_id) || hallazgos.some((hallazgo) => hallazgo.us_id);

  const rowUsId = (row: Row) =>
    row.kind === 'flow' ? (row.flow.us_id ?? null) : (row.hallazgo.us_id ?? null);

  const rowUsMeta = (row: Row) =>
    row.kind === 'flow'
      ? { key: row.flow.us_key ?? null, title: row.flow.us_title ?? null }
      : { key: row.hallazgo.us_key ?? null, title: row.hallazgo.us_title ?? null };

  const rowCreatedAt = (row: Row) => {
    const raw = row.kind === 'flow' ? row.flow.created_at : row.hallazgo.created_at;
    const time = raw ? new Date(raw).getTime() : 0;
    return Number.isNaN(time) ? 0 : time;
  };

  const tableGroups = (() => {
    if (!hasHuGroups) return undefined;

    const groupsMap = new Map<
      string,
      { usId: number | null; label: string; title: string; rows: Row[] }
    >();

    for (const row of filteredRows) {
      const usId = rowUsId(row);
      const meta = rowUsMeta(row);
      const key = usId ? `us-${usId}` : 'sin-hu';
      const current = groupsMap.get(key) ?? {
        usId,
        label: meta.key ?? (usId ? `HU #${usId}` : 'SIN HU'),
        title: meta.title ?? (usId ? '' : 'Sin vincular'),
        rows: [],
      };
      current.rows.push(row);
      groupsMap.set(key, current);
    }

    return [...groupsMap.entries()]
      .sort(([a], [b]) => {
        if (a === 'sin-hu') return 1;
        if (b === 'sin-hu') return -1;
        return a.localeCompare(b);
      })
      .map(([id, group]) => {
        const flowCount = group.rows.filter((row) => row.kind === 'flow').length;
        const hallazgoCount = group.rows.length - flowCount;

        // Cronológico dentro del bloque: más antiguo primero.
        group.rows.sort(
          (a, b) =>
            rowCreatedAt(a) - rowCreatedAt(b) ||
            a.rowId.localeCompare(b.rowId, undefined, { numeric: true }),
        );

        return {
          id,
          header: (
            <span className="flex flex-wrap items-center gap-2">
              <Badge tone={id === 'sin-hu' ? 'warn' : 'brand'} className="shrink-0">
                {id === 'sin-hu' ? 'SIN HU' : 'HU'}
              </Badge>
              <span className="font-semibold text-fg">{group.label}</span>
              {group.title ? <span className="text-fg-muted">{group.title}</span> : null}
              <span className="text-caption text-fg-subtle">
                {flowCount} flujo{flowCount === 1 ? '' : 's'} · {hallazgoCount} hallazgo
                {hallazgoCount === 1 ? '' : 's'}
              </span>
              {!isFinished && canAddHallazgo ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto h-7 text-warn"
                  title={
                    group.usId
                      ? `Agregar hallazgo en ${group.label}`
                      : 'Agregar hallazgo sin HU'
                  }
                  onClick={(event) => {
                    event.stopPropagation();
                    onAddHallazgo(group.usId);
                  }}
                >
                  <Bug />
                  Hallazgo
                </Button>
              ) : null}
            </span>
          ),
          rows: group.rows,
        };
      });
  })();

  const changeType = (value: string) => {
    const next = value as typeof typeFilter;
    setTypeFilter(next);
    const allowed =
      next === 'flow'
        ? FLOW_STATUSES
        : next === 'hallazgo'
          ? [...HALLZGO_STATUSES]
          : [...FLOW_STATUSES, ...HALLZGO_STATUSES];
    if (statusFilter !== 'all' && !allowed.includes(statusFilter)) setStatusFilter('all');
    // La lista de testers cambia con el tipo: evitamos un filtro inválido.
    setTesterFilter('all');
  };

  const clearFilters = () => {
    setTypeFilter('all');
    setStatusFilter('all');
    setTesterFilter('all');
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 border-b border-border bg-surface px-5 py-2.5">
        <div className="flex items-start gap-2">
          <span className="mt-0.5 font-mono text-caption font-bold text-brand">#{run.id}</span>
          <h2 className="min-w-0 flex-1 whitespace-normal break-words text-[15px] font-semibold leading-snug text-fg">
            {run.name ?? `Sesión #${run.id}`}
          </h2>

          <Button
            variant="ghost"
            size="icon-sm"
            className="mt-0.5 shrink-0"
            onClick={onRename}
            aria-label="Editar nombre de la sesión"
            title="Editar nombre"
          >
            <Pencil />
          </Button>

          <Badge tone={isFinished ? 'neutral' : 'ok'} className="mt-0.5 shrink-0">
            {isFinished ? 'FINALIZADA' : 'EN CURSO'}
          </Badge>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">

          <Button variant="ghost" size="sm" onClick={onBack}>
            ← Sesiones
          </Button>

          <Button
            variant="ghost"
            size="sm"
            className="text-brand"
            title="Estado actual: último estado guardado de cada flujo/TC"
            onClick={() => window.open(reportsApi.currentStateUrl(run.id), '_blank', 'noopener')}
          >
            <ClipboardList />
            Estado actual
          </Button>

          <Button
            variant="ghost"
            size="sm"
            className="text-fail"
            onClick={() => setReportOpen(true)}
          >
            <FileText />
            Reporte bugs
          </Button>

          <Button
            variant={coverageReady ? 'secondary' : 'outline'}
            size="sm"
            className={coverageReady ? 'text-ok' : undefined}
            onClick={() => onToggleCoverage(!coverageReady)}
            loading={isCoveragePending}
            disabled={!coverageReady && flows.length === 0}
            title={
              !coverageReady && flows.length === 0
                ? 'Cargá al menos un flujo/TC antes de declarar la cobertura'
                : coverageReady
                  ? 'Quitar la declaración de cobertura'
                  : 'Declarar que los TC de cobertura funcional/negocio están cargados'
            }
          >
            <ClipboardCheck />
            {coverageReady ? 'Cobertura declarada ✓' : 'Declarar cobertura TC'}
          </Button>

          {!isFinished ? (
            <>
              <Button variant="secondary" size="sm" onClick={onEditDates} loading={isDatesPending}>
                <CalendarDays />
                Editar fechas
              </Button>
              {activeBlock ? (
                <Button
                  variant="secondary"
                  size="sm"
                  className="text-warn"
                  onClick={() => onEndBlock(activeBlock.id)}
                  loading={isBlockPending}
                >
                  <Play />
                  Retomar testing
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  className="text-warn"
                  onClick={onBlock}
                  loading={isBlockPending}
                >
                  <Ban />
                  Bloquear sesión
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={onAddFlow}>
                <Plus />
                Agregar flujo
              </Button>
              <Button variant="secondary" size="sm" onClick={onImportFlows}>
                <Upload />
                Importar flujos
              </Button>
              {canAddHallazgo ? (
                <Button variant="secondary" size="sm" onClick={() => onAddHallazgo()}>
                  <Bug />
                  Agregar hallazgo
                </Button>
              ) : null}
              <Button variant="ghost" size="sm" className="text-fail" onClick={onFinish} loading={isFinishing}>
                <Square />
                Finalizar sesión
              </Button>
            </>
          ) : null}

          {canDeleteSession ? (
            <Button variant="ghost" size="sm" className="text-fail" onClick={onDeleteSession}>
              <Trash2 />
              Eliminar sesión
            </Button>
          ) : null}
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-3 text-caption text-fg-subtle">
          {run.charter ? <span>📜 {run.charter}</span> : null}
          {run.timebox_minutes ? <span>⏱ {run.timebox_minutes} min</span> : null}
          {run.planned_start_at || run.planned_end_at ? (
            <span title="Ventana planificada al crear la sesión">
              🗓 Plan:{' '}
              {run.planned_start_at
                ? new Date(run.planned_start_at).toLocaleString('es-AR', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })
                : '—'}{' '}
              →{' '}
              {run.planned_end_at
                ? new Date(run.planned_end_at).toLocaleString('es-AR', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })
                : '—'}
            </span>
          ) : null}
          <span
            className={cn(
              deadlineOverdue
                ? 'font-semibold text-fail'
                : deadlineNear
                  ? 'font-semibold text-warn'
                  : '',
            )}
          >
            ⏰ Límite: {deadlineLabel}
          </span>
          {extensions[0] ? (
            <span title={extensions[0].reason}>
              🕓 Última extensión:{' '}
              {new Date(extensions[0].new_deadline).toLocaleDateString('es-AR')}
            </span>
          ) : null}
          {activeBlock ? <span className="font-semibold text-fail">🚫 Testing bloqueado</span> : null}
          <span>👤 {run.creator_name ?? '—'}</span>
          {run.started_at ? <span>🟢 {new Date(run.started_at).toLocaleString('es-AR')}</span> : null}
          {run.finished_at ? (
            <span>🏁 {new Date(run.finished_at).toLocaleString('es-AR')}</span>
          ) : null}
        </div>
      </header>

      {activeBlock ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-fail/30 bg-fail-soft px-5 py-2 text-caption text-fail">
          <Ban className="size-3.5 shrink-0" />
          <span className="flex-1">
            <strong>Testing bloqueado por fuerza mayor</strong> desde{' '}
            {new Date(activeBlock.blocked_from).toLocaleString('es-AR', {
              dateStyle: 'short',
              timeStyle: 'short',
            })}
            : {activeBlock.reason}. Las fechas no se modificaron.
          </span>
          <Button
            variant="secondary"
            size="sm"
            className="h-7"
            onClick={() => onEndBlock(activeBlock.id)}
            loading={isBlockPending}
          >
            <Play />
            Retomar testing
          </Button>
        </div>
      ) : null}

      {!isFinished && (deadlineOverdue || deadlineNear || !deadline) ? (
        <div
          className={cn(
            'flex shrink-0 flex-wrap items-center gap-2 border-b px-5 py-2 text-caption',
            deadlineOverdue
              ? 'border-fail/30 bg-fail-soft text-fail'
              : 'border-warn/30 bg-warn-soft text-warn',
          )}
        >
          <TriangleAlert className="size-3.5 shrink-0" />
          <span className="flex-1">
            {deadlineOverdue
              ? `La sesión venció hace ${remainingLabel}.`
              : deadline
                ? `La sesión vence en ${remainingLabel}.`
                : 'La sesión no tiene fecha límite definida.'}{' '}
            Extendé la fecha y justificá la demora.
          </span>
          <Button variant="secondary" size="sm" className="h-7" onClick={onExtendDeadline}>
            <CalendarClock />
            Extender fecha
          </Button>
        </div>
      ) : null}

      {!coverageReady ? (
        <div className="flex shrink-0 items-start gap-2 border-b border-warn/30 bg-warn-soft px-5 py-2 text-caption text-warn">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
          <span className="flex-1">
            Los TC de cobertura funcional/negocio no están declarados. Podés seguir trabajando, pero
            el reporte de estatus se generará con alerta.
          </span>
          {flows.length > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              className="h-7"
              onClick={() => onToggleCoverage(true)}
              loading={isCoveragePending}
            >
              <ClipboardCheck />
              Declarar cobertura TC
            </Button>
          ) : null}
        </div>
      ) : null}

      {extensions.length > 0 || blocks.length > 0 ? (
        <details className="shrink-0 border-b border-border bg-surface px-5 py-2 text-caption">
          <summary className="cursor-pointer select-none font-medium text-fg-muted">
            Trazabilidad de fechas y bloqueos
            {extensions.length > 0
              ? ` · ${extensions.length} cambio${extensions.length === 1 ? '' : 's'} de fecha`
              : ''}
            {blocks.length > 0
              ? ` · ${blocks.length} bloqueo${blocks.length === 1 ? '' : 's'}`
              : ''}
          </summary>
          <div className="mt-2 space-y-3">
            {extensions.length > 0 ? (
              <div className="space-y-2">
                <p className="text-fg-subtle">
                  {(() => {
                    const deadlineChanges = [...extensions]
                      .reverse()
                      .filter((extension) => (extension.field ?? 'deadline') === 'deadline');
                    const original =
                      deadlineChanges[0]?.previous_deadline ??
                      run.planned_end_at ??
                      run.deadline_at;
                    const current =
                      deadlineChanges[deadlineChanges.length - 1]?.new_deadline ??
                      run.deadline_at;
                    return (
                      <>
                        Límite original:{' '}
                        <strong className="text-fg-muted">
                          {original
                            ? new Date(original).toLocaleString('es-AR', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })
                            : '—'}
                        </strong>{' '}
                        · Actual:{' '}
                        <strong className="text-fg-muted">
                          {current
                            ? new Date(current).toLocaleString('es-AR', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })
                            : '—'}
                        </strong>
                      </>
                    );
                  })()}
                </p>
                <ol className="space-y-1.5">
                  {[...extensions].reverse().map((extension) => (
                    <li
                      key={extension.id}
                      className="rounded-md border border-border bg-surface-2 px-2.5 py-1.5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={(extension.field ?? 'deadline') === 'deadline' ? 'warn' : 'brand'}>
                          {(extension.field ?? 'deadline') === 'deadline'
                            ? 'Fecha límite'
                            : extension.field === 'planned_start'
                              ? 'Inicio planificado'
                              : 'Fin planificado'}
                        </Badge>
                        <span className="font-medium text-fg">
                          {extension.previous_deadline
                            ? new Date(extension.previous_deadline).toLocaleString('es-AR', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })
                            : '—'}{' '}
                          →{' '}
                          {new Date(extension.new_deadline).toLocaleString('es-AR', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </span>
                        <span className="text-fg-subtle">
                          por {extension.created_by_name ?? '—'}
                          {extension.created_at
                            ? ` · ${new Date(extension.created_at).toLocaleString('es-AR', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}`
                            : ''}
                        </span>
                      </div>
                      <p className="mt-0.5 text-fg-muted">{extension.reason}</p>
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}

            {blocks.length > 0 ? (
              <div className="space-y-2">
                <p className="text-fg-subtle">Bloqueos por fuerza mayor</p>
                <ol className="space-y-1.5">
                  {[...blocks].reverse().map((block) => {
                    const from = new Date(block.blocked_from).getTime();
                    const to = block.blocked_to ? new Date(block.blocked_to).getTime() : Date.now();
                    const days = Math.max(0, to - from) / 86_400_000;
                    return (
                      <li
                        key={block.id}
                        className="rounded-md border border-border bg-surface-2 px-2.5 py-1.5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={block.blocked_to ? 'neutral' : 'fail'}>
                            {block.blocked_to ? 'Finalizado' : 'Bloqueo activo'}
                          </Badge>
                          <span className="font-medium text-fg">
                            {new Date(block.blocked_from).toLocaleString('es-AR', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}{' '}
                            →{' '}
                            {block.blocked_to
                              ? new Date(block.blocked_to).toLocaleString('es-AR', {
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })
                              : 'activo'}
                          </span>
                          <span className="text-fg-subtle">
                            {days < 1
                              ? `${Math.max(1, Math.round(days * 24 * 60))} min`
                              : `${Math.round(days * 10) / 10} día(s)`}
                          </span>
                        </div>
                        <p className="mt-0.5 text-fg-muted">{block.reason}</p>
                        <p className="mt-0.5 text-fg-subtle">
                          Registró {block.created_by_name ?? '—'}
                          {block.ended_by_name ? ` · retomó ${block.ended_by_name}` : ''}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ) : null}
          </div>
        </details>
      ) : null}

      {total > 0 || hallazgos.length > 0 ? (
        <div className="flex shrink-0 flex-wrap items-center gap-4 border-b border-border bg-surface-2 px-5 py-2">
          {total > 0 ? (
            <div className="flex items-center gap-2" title="Avance = tests ejecutados / total de flujos">
              <span className="text-caption font-semibold uppercase tracking-wide text-fg-subtle">
                Avance
              </span>
              <div className="h-1.5 w-32 overflow-hidden rounded-full bg-fill">
                <div
                  className={cn('h-full rounded-full', progress === 100 ? 'bg-ok' : 'bg-brand')}
                  style={{ width: `${progress}%` }}
                />
              </div>
              <span className="text-caption tabular-nums text-fg-muted">
                {progress}% ({tested}/{total})
              </span>
            </div>
          ) : null}

          {evaluables > 0 ? (
            <div
              className="flex items-center gap-1.5"
              title={
                'Aceptación evaluada = OK / (OK + FAIL + WARNING). ' +
                'Mide la calidad de lo que ya se probó; BLOCK y SKIP no se evalúan. ' +
                (coverageReady
                  ? ''
                  : 'Cobertura de TC sin declarar: no representa al regresivo completo.')
              }
            >
              <span className="text-caption font-semibold uppercase tracking-wide text-fg-subtle">
                Aceptación evaluada
              </span>
              <span
                className={cn(
                  'rounded px-1.5 py-0.5 text-caption font-bold tabular-nums',
                  acceptanceTone(acceptanceEvaluated),
                )}
              >
                {acceptanceEvaluated === null ? '—' : `${acceptanceEvaluated}%`}
              </span>
              <span className="text-caption text-fg-subtle">
                ({counts.OK}/{evaluables})
              </span>
            </div>
          ) : null}

          {total > 0 ? (
            <div
              className="flex items-center gap-1.5"
              title={
                'Aceptación total = OK / total de flujos. ' +
                'Los pendientes, BLOCK y SKIP cuentan como no aceptados: ' +
                'mide qué tan lista está la entrega, no sólo lo probado.'
              }
            >
              <span className="text-caption font-semibold uppercase tracking-wide text-fg-subtle">
                Aceptación total
              </span>
              <span
                className={cn(
                  'rounded px-1.5 py-0.5 text-caption font-bold tabular-nums',
                  acceptanceTone(acceptanceTotal),
                )}
              >
                {acceptanceTotal === null ? '—' : `${acceptanceTotal}%`}
              </span>
              <span className="text-caption text-fg-subtle">
                ({counts.OK}/{total})
              </span>
            </div>
          ) : null}

          {(['OK', 'FAIL', 'WARNING', 'BLOCK', 'SKIP', 'PENDING'] as const).map((status) =>
            counts[status] > 0 ? (
              <Badge key={status} tone={STATUS_TONE[status]}>
                {STATUS_LABEL[status]} {counts[status]}
              </Badge>
            ) : null,
          )}

          {hallazgos.length > 0 ? (
            <Badge tone="brand">
              <Bug className="size-3" />
              {hallazgos.length} hallazgo{hallazgos.length === 1 ? '' : 's'}
            </Badge>
          ) : null}
        </div>
      ) : null}

      {rows.length > 0 ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface px-5 py-2">
          <span className="mr-1 text-caption font-semibold uppercase tracking-wide text-fg-subtle">
            Filtros
          </span>

          <SelectField
            value={typeFilter}
            onValueChange={changeType}
            allowEmpty={false}
            aria-label="Filtrar por tipo"
            className="h-8 w-32 text-footnote"
            options={[
              { value: 'all', label: 'Todos' },
              { value: 'flow', label: 'TC' },
              { value: 'hallazgo', label: 'Hallazgos' },
            ]}
          />

          <SelectField
            value={statusFilter}
            onValueChange={setStatusFilter}
            aria-label="Filtrar por estado"
            className="h-8 w-40 text-footnote"
            options={[
              { value: 'all', label: 'Todos los estados' },
              ...statusOptions.map((status) => ({ value: status, label: status })),
            ]}
          />

          <SelectField
            value={testerFilter}
            onValueChange={setTesterFilter}
            aria-label="Filtrar por tester"
            className="h-8 w-44 text-footnote"
            options={[
              { value: 'all', label: 'Todos los testers' },
              ...(hasUnassigned ? [{ value: '__none__', label: '— Sin asignar —' }] : []),
              ...testerNames.map((name) => ({ value: name, label: name })),
            ]}
          />

          {filtersActive ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Limpiar
            </Button>
          ) : null}

          <span className="ml-auto text-caption text-fg-subtle">
            {filteredRows.length} de {rows.length}
          </span>
        </div>
      ) : null}

      <div className="scrollbar-apple min-h-0 flex-1 overflow-y-auto p-5">
        {rows.length === 0 ? (
          <EmptyState
            icon={<ChevronRight />}
            title="Sesión sin flujos"
            description="Agregá el primer flujo para empezar a explorar, o cargá un hallazgo."
            action={
              !isFinished ? (
                <div className="flex gap-2">
                  <Button variant="primary" onClick={onAddFlow}>
                    <Plus />
                    Agregar flujo
                  </Button>
                  {canAddHallazgo ? (
                    <Button variant="secondary" onClick={() => onAddHallazgo()}>
                      <Bug />
                      Agregar hallazgo
                    </Button>
                  ) : null}
                </div>
              ) : undefined
            }
          />
        ) : (
          <DataTable<Row>
            columns={[
              {
                id: 'key',
                header: 'Key',
                headerClassName: 'w-28',
                cell: (row) => (
                  <span className="flex items-center gap-1.5 font-mono text-caption font-bold text-brand">
                    <ChevronRight
                      className={cn(
                        'size-3 transition-transform',
                        expandedRowId === row.rowId && 'rotate-90',
                      )}
                    />
                    {row.kind === 'flow'
                      ? (row.flow.key_id ?? `#${row.flow.id}`)
                      : `H-${row.hallazgo.id}`}
                  </span>
                ),
              },
              {
                id: 'title',
                header: 'Flujo / Hallazgo',
                cell: (row) => (
                  <span className="flex items-center gap-2 font-medium text-fg">
                    {row.kind === 'hallazgo' ? (
                      <Badge tone="brand" className="shrink-0">
                        HALLAZGO
                      </Badge>
                    ) : null}
                    <span className="truncate">
                      {row.kind === 'flow' ? row.flow.title : row.hallazgo.title}
                    </span>
                    {row.kind === 'hallazgo' && row.hallazgo.evidence_count ? (
                      <span
                        className="flex shrink-0 items-center gap-1 text-caption text-fg-subtle"
                        title={`${row.hallazgo.evidence_count} evidencia(s)`}
                      >
                        <Paperclip className="size-3" />
                        {row.hallazgo.evidence_count}
                      </span>
                    ) : null}
                  </span>
                ),
              },
              {
                id: 'status',
                header: 'Status',
                headerClassName: 'w-24',
                cell: (row) => {
                  if (row.kind === 'hallazgo') {
                    return (
                      <Badge tone={HALLZGO_STATUS_TONE[row.hallazgo.status] ?? 'neutral'}>
                        {row.hallazgo.status}
                      </Badge>
                    );
                  }
                  const status = execByTc.get(row.flow.id)?.status ?? 'PENDING';
                  return (
                    <Badge tone={STATUS_TONE[status] ?? 'neutral'}>
                      {STATUS_LABEL[status] ?? status}
                    </Badge>
                  );
                },
              },
              {
                id: 'bugs',
                header: 'Bugs',
                headerClassName: 'w-28',
                cell: (row) => {
                  if (row.kind === 'hallazgo') return <span className="text-fg-subtle">—</span>;
                  const open = openDefectsFor(row.flow);
                  if (open.length === 0) return <span className="text-fg-subtle">—</span>;
                  return (
                    <span
                      className="inline-flex"
                      title={open.map((defect) => `#${defect.id} · ${defect.title}`).join('\n')}
                    >
                      <Badge tone="fail">{open.length} abierto(s)</Badge>
                    </span>
                  );
                },
              },
              {
                id: 'jira',
                header: 'Jira',
                headerClassName: 'w-44',
                cell: (row) => {
                  const tickets = jiraTicketsFor(row);
                  if (tickets.length === 0) {
                    return <JiraTraceBadge emptyLabel="Sin ticket" />;
                  }
                  const shown = tickets.slice(0, 2);
                  return (
                    <span
                      className="flex flex-wrap items-center gap-1"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {shown.map((ticket) => (
                        <JiraTraceBadge
                          key={ticket.key}
                          jiraKey={ticket.key}
                          jiraUrl={ticket.url}
                        />
                      ))}
                      {tickets.length > shown.length ? (
                        <Badge tone="neutral">+{tickets.length - shown.length}</Badge>
                      ) : null}
                    </span>
                  );
                },
              },
              {
                id: 'tester',
                header: 'Tester',
                headerClassName: 'w-40',
                cellClassName: 'text-caption text-fg-muted',
                cell: (row) => {
                  if (row.kind === 'hallazgo') {
                    return (
                      row.hallazgo.assignee_name ??
                      row.hallazgo.reporter_name ??
                      '—'
                    );
                  }

                  const flow = row.flow;
                  const exec = execByTc.get(flow.id);
                  const isPending = !exec || exec.status === 'PENDING';
                  const assignee = team.find((user) => user.id === flow.assigned_to);

                  // Flujos pendientes: el tester se asigna desde acá (como en el
                  // legacy) y el backend lo usa al ejecutar el flujo.
                  if (!isFinished && isPending) {
                    return (
                      <div onClick={(event) => event.stopPropagation()}>
                        <SelectField
                          value={flow.assigned_to ? String(flow.assigned_to) : ''}
                          onValueChange={(value) =>
                            onAssignTester(flow.id, value ? Number(value) : null)
                          }
                          allowEmpty
                          placeholder="— Sin asignar —"
                          disabled={isAssigning}
                          aria-label={`Tester de ${flow.key_id ?? `#${flow.id}`}`}
                          className="h-7 text-caption"
                          options={team.map((user) => ({
                            value: String(user.id),
                            label: user.name,
                          }))}
                        />
                      </div>
                    );
                  }

                  return exec?.tester ?? assignee?.name ?? '—';
                },
              },
              {
                id: 'executed',
                header: 'Fecha',
                headerClassName: 'w-36',
                cellClassName: 'text-caption text-fg-subtle',
                cell: (row) => {
                  const raw =
                    row.kind === 'flow'
                      ? execByTc.get(row.flow.id)?.executed_at
                      : row.hallazgo.created_at;
                  return raw
                    ? new Date(raw).toLocaleString('es-AR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '—';
                },
              },
              {
                id: 'actions',
                header: '',
                headerClassName: 'w-20',
                cellClassName: 'text-right',
                cell: (row) => {
                  if (isFinished) return null;

                  const busy = row.kind === 'flow' ? isFlowPending : isHallazgoPending;
                  const executed =
                    row.kind === 'flow' &&
                    (execByTc.get(row.flow.id)?.status ?? 'PENDING') !== 'PENDING';
                  const canRemove = canDelete && !executed && !busy;
                  const label =
                    row.kind === 'flow'
                      ? (row.flow.key_id ?? `#${row.flow.id}`)
                      : `#${row.hallazgo.id}`;

                  const edit = () => {
                    if (row.kind === 'flow') onEditFlow(row.flow);
                    else onEditHallazgo(row.hallazgo);
                  };
                  const remove = () => {
                    if (row.kind === 'flow') onDeleteFlow(row.flow);
                    else onDeleteHallazgo(row.hallazgo);
                  };

                  return (
                    <div
                      className="flex justify-end gap-1"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Editar ${label}`}
                        title="Editar"
                        disabled={busy}
                        onClick={edit}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="text-fail"
                        aria-label={`Eliminar ${label}`}
                        title={
                          executed
                            ? 'El flujo ya tiene ejecución: no se puede eliminar'
                            : !canDelete
                              ? 'Requiere rol Admin o Analista QA'
                              : 'Eliminar'
                        }
                        disabled={!canRemove}
                        onClick={remove}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  );
                },
              },
            ]}
            groups={tableGroups}
            rows={tableGroups ? undefined : filteredRows}
            getRowId={(row) => row.rowId}
            onRowClick={(row) =>
              setExpandedRowId((current) => (current === row.rowId ? null : row.rowId))
            }
            activeRowId={expandedRowId}
            expandedRowId={expandedRowId}
            emptyMessage="Sin resultados para los filtros aplicados."
            renderExpanded={(row) =>
              row.kind === 'flow' ? (
                <FlowDetail
                  flow={row.flow}
                  execution={execByTc.get(row.flow.id)}
                  defects={defectsFor(row.flow)}
                  attachments={attachments as ExploratoryAttachment[]}
                  runId={run.id}
                  isFinished={isFinished}
                  projectId={projectId}
                  coverageReady={coverageReady}
                />
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      tone={
                        row.hallazgo.severity === 'Crítica' || row.hallazgo.severity === 'Alta'
                          ? 'fail'
                          : row.hallazgo.severity === 'Baja'
                            ? 'ok'
                            : 'warn'
                      }
                    >
                      {row.hallazgo.severity ?? 'Media'}
                    </Badge>
                    <span className="text-caption text-fg-subtle">
                      Reportado por {row.hallazgo.reporter_name ?? '—'}
                    </span>
                    <JiraTraceBadge
                      jiraKey={row.hallazgo.jira_key}
                      jiraUrl={row.hallazgo.jira_url}
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Estado</Label>
                      <SelectField
                        value={row.hallazgo.status}
                        onValueChange={(status) => onHallazgoStatus(row.hallazgo.id, status)}
                        options={HALLZGO_STATUSES.map((value) => ({ value, label: value }))}
                        disabled={isHallazgoPending}
                        aria-label={`Estado del hallazgo #${row.hallazgo.id}`}
                        className="h-8 text-footnote"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label>Asignado a</Label>
                      <SelectField
                        value={
                          row.hallazgo.assigned_to ? String(row.hallazgo.assigned_to) : ''
                        }
                        onValueChange={(value) =>
                          onHallazgoAssign(row.hallazgo.id, value ? Number(value) : null)
                        }
                        allowEmpty
                        placeholder="— Sin asignar —"
                        options={team.map((user) => ({
                          value: String(user.id),
                          label: user.name,
                        }))}
                        disabled={isHallazgoPending}
                        aria-label={`Asignado del hallazgo #${row.hallazgo.id}`}
                        className="h-8 text-footnote"
                      />
                    </div>
                  </div>

                  <ReadField label="Descripción" value={row.hallazgo.description} />
                  <ReadField
                    label="Pasos para reproducir"
                    value={row.hallazgo.steps_to_reproduce}
                    mono
                  />
                  <ReadField label="Resultado esperado" value={row.hallazgo.expected_result} />
                  <ReadField label="Resultado obtenido" value={row.hallazgo.actual_result} />

                  <HallazgoEvidenceBlock
                    hallazgoId={row.hallazgo.id}
                    projectId={projectId}
                    isUploading={isHallazgoEvidencePending}
                    onUpload={(file, category) =>
                      onUploadHallazgoEvidence(row.hallazgo.id, file, category)
                    }
                    onDelete={(item) => onDeleteHallazgoEvidence(item.id)}
                  />

                  {row.hallazgo.jira_key ? null : (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setJiraHallazgoId(row.hallazgo.id)}
                    >
                      <Ticket />
                      Crear ticket en Jira
                    </Button>
                  )}
                </div>
              )
            }
          />
        )}
      </div>

      <JiraTicketDialog
        open={jiraHallazgo != null}
        onOpenChange={(open) => {
          if (!open) setJiraHallazgoId(null);
        }}
        projectId={projectId}
        kind="hallazgo"
        items={
          jiraHallazgo
            ? [
                {
                  id: jiraHallazgo.id,
                  title: jiraHallazgo.title,
                  severity: jiraHallazgo.severity,
                  jira_key: jiraHallazgo.jira_key,
                },
              ]
            : []
        }
      />

      <BugsReportDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        runId={run.id}
        runName={run.name}
        executions={executions}
      />
    </div>
  );
}

/**
 * Evidencias del hallazgo dentro de la sesión: se adjuntan antes de crear el
 * ticket en Jira. Reutiliza el panel de la pantalla de Hallazgos y
 * `POST /api/evidence` con `defect_id`.
 */
function HallazgoEvidenceBlock({
  hallazgoId,
  projectId,
  isUploading,
  onUpload,
  onDelete,
}: {
  hallazgoId: number;
  projectId: number | null;
  isUploading?: boolean;
  onUpload: (file: File, category: string) => void;
  onDelete: (item: EvidenceItem) => void;
}) {
  const { data: items = [], isLoading } = useHallazgoEvidence(hallazgoId);

  return (
    <div className="rounded-lg border border-border bg-surface-2 p-3">
      <EvidencePanel
        items={items}
        projectId={projectId}
        diagramEntityType="defect"
        diagramEntityId={hallazgoId}
        isLoading={isLoading}
        isUploading={isUploading}
        onUpload={onUpload}
        onDelete={onDelete}
      />
    </div>
  );
}
