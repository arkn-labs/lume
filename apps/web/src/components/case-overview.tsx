'use client';

import { CheckCircleIcon, FileIcon, FileTextIcon, ImageIcon } from '@/components/ui/icons';
import { CanvasRow, CanvasSection, CanvasSectionLink } from './canvas/canvas-page';
import { Kpi, KpiRow } from './canvas/canvas-controls';
import { Button } from './ui/button';
import { useCaseData } from './case-collaboration';
import { useCaseNotes } from './case-pages';
import { ago, brl, civilDayMonth, isImage } from './casos/labels';
import { useModuleOpen } from './module-access';
import { documentHref } from '@/lib/document-ref';
import type { CaseTask } from '@/lib/case-tasks/contracts';
import type { VaultDocument } from '@/lib/vault';

const UPCOMING = 5;
const RECENT = 6;
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now());
const states: Record<CaseTask['status'], string> = { pending: 'Pendente', in_progress: 'Em andamento', completed: 'Concluída', cancelled: 'Cancelada' };

type Tasks = { tasks: CaseTask[]; members: { id: string; name: string }[] };
type Fees = { summary: { totalCents: number; receivedCents: number; pendingCents: number } };

/** The open tasks first by due date; those without one go last. */
function upcoming(tasks: CaseTask[]) {
  return tasks.filter(task => task.status === 'pending' || task.status === 'in_progress')
    .sort((a, b) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999'));
}

/**
 * "Visão geral" of a case: what is open, what changed and what is owed, each leading to its section.
 * It reads the same cache keys as the sections, so opening one after it shows the answer at once.
 */
export function CaseOverview({ caseId, documents, totalDocuments, external }: { caseId: string; documents: VaultDocument[]; totalDocuments: number; external: boolean }) {
  const base = `/app/vault/cases/${encodeURIComponent(caseId)}`;
  const tasks = useCaseData<Tasks>(`/api/cases/${caseId}/tasks`);
  const { notes } = useCaseNotes(caseId, null);
  const fees = useModuleOpen('honorarios') && !external;
  const open = tasks.data ? upcoming(tasks.data.tasks) : null;
  const day = today();
  const recent = [
    ...(notes ?? []).map(note => ({ key: `note:${note.id}`, title: note.title, kind: 'Nota', at: note.updatedAt, icon: <FileTextIcon />, href: documentHref({ kind: 'case-page', caseId, id: note.id }) })),
    ...documents.map(file => ({ key: `file:${file.id}`, title: file.name, kind: 'Arquivo', at: file.createdAt, icon: isImage(file) ? <ImageIcon /> : <FileIcon />, href: `/app/vault/files/${encodeURIComponent(file.id)}` })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, RECENT);

  return <div className="flex flex-col gap-8 py-4">
    <KpiRow>
      <Kpi label="Tarefas abertas" value={open ? open.length : '—'} />
      <Kpi label="Notas" value={notes ? notes.length : '—'} />
      <Kpi label="Arquivos" value={totalDocuments} />
      {fees && <FeesKpi caseId={caseId} />}
    </KpiRow>
    <div className="grid gap-8 lg:grid-cols-2">
      <CanvasSection title="Próximas tarefas" label="Próximas tarefas do caso" action={<CanvasSectionLink href={`${base}?section=tasks`}>Ver todas</CanvasSectionLink>}>
        {tasks.error ? <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-sm text-destructive">{tasks.error}</p><Button variant="outline" onClick={() => void tasks.load()}>Tentar novamente</Button></div>
          : !open ? <p role="status" className="text-sm text-muted-foreground">Carregando tarefas…</p>
          : !open.length ? <p className="text-sm text-muted-foreground">Nenhuma tarefa aberta neste caso.</p>
          : <div>{open.slice(0, UPCOMING).map(task => <CanvasRow key={task.id} icon={<CheckCircleIcon />} title={task.title}
            detail={[states[task.status], tasks.data?.members.find(member => member.id === task.assigneeId)?.name].filter(Boolean).join(' · ')}
            meta={task.dueOn ? civilDayMonth(task.dueOn) : undefined} urgent={Boolean(task.dueOn && task.dueOn <= day)}
            href={`${base}?section=tasks&task=${encodeURIComponent(task.id)}`} />)}
            {open.length > UPCOMING && <p className="pt-2 text-[13px] text-muted-foreground">Mais {open.length - UPCOMING} em Tarefas.</p>}</div>}
      </CanvasSection>
      <CanvasSection title="Recentes" label="Notas e arquivos recentes" action={<CanvasSectionLink href={`${base}?section=files`}>Ver arquivos</CanvasSectionLink>}>
        {!notes && !documents.length ? <p role="status" className="text-sm text-muted-foreground">Carregando…</p>
          : !recent.length ? <p className="text-sm text-muted-foreground">Nenhuma nota ou arquivo neste caso ainda.</p>
          : <div>{recent.map(item => <CanvasRow key={item.key} icon={item.icon} title={item.title} detail={item.kind}
            meta={<span suppressHydrationWarning>{ago(item.at)}</span>} href={item.href} />)}</div>}
      </CanvasSection>
    </div>
  </div>;
}

function FeesKpi({ caseId }: { caseId: string }) {
  // The same address as Honorários' first view, so both read one cached answer.
  const fees = useCaseData<Fees>(`/api/cases/${caseId}/honorarios?view=pending&offset=0`);
  return <Kpi label="A receber" value={fees.data ? brl(fees.data.summary.pendingCents) : '—'} />;
}
