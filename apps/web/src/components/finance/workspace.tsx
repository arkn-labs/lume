'use client';

import { useRef, useState } from 'react';
import { useSearchParams } from '@/components/lume/canvas-navigation';
import { financeViewOf, type FinanceView } from '@/lib/office-routes';
import { invalidateWorkspaceAreas } from '@/lib/query/workspace-query';
import { CanvasPage } from '@/components/canvas/canvas-page';
import { SearchField } from '@/components/agenda-filters';
import { HonorariosPanel } from '@/components/honorarios/panel';
import { CreateHonorarioDialog } from '@/components/honorarios/create-dialog';
import { FinanceHeader, type FinanceNewAction } from './header';
import { FinanceOverviewView } from './overview-view';
import { FinanceEntriesView } from './entries-view';
import { FinanceReportsView } from './reports-view';
import { CreateEntryDialog, TransferDialog } from './entry-dialogs';

type ModalState =
  | { kind: 'closed' }
  | { kind: 'entry'; entryKind: 'expense' | 'income' }
  | { kind: 'honorario' }
  | { kind: 'transfer' };

export function FinanceWorkspace({ initialView }: { initialView?: FinanceView }) {
  const params = useSearchParams();
  const view = financeViewOf(params.get('view') ?? initialView ?? null);
  const [searchQuery, setSearchQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState<ModalState>(() => {
    const novo = params.get('novo');
    if (novo === 'despesa') return { kind: 'entry', entryKind: 'expense' };
    if (novo === 'receita') return { kind: 'entry', entryKind: 'income' };
    if (novo === '1' && view === 'honorarios') return { kind: 'honorario' };
    return { kind: 'closed' };
  });
  const titleRef = useRef<HTMLHeadingElement>(null);

  function handleNew(action: FinanceNewAction) {
    if (action === 'expense') setModal({ kind: 'entry', entryKind: 'expense' });
    else if (action === 'income') setModal({ kind: 'entry', entryKind: 'income' });
    else if (action === 'honorario') setModal({ kind: 'honorario' });
    else setModal({ kind: 'transfer' });
  }

  function closeModal() {
    setModal({ kind: 'closed' });
    requestAnimationFrame(() => titleRef.current?.focus());
  }

  function refreshAll(message: string) {
    setNotice(message);
    invalidateWorkspaceAreas(['finance', 'honorarios']);
  }

  return (
    <CanvasPage width="wide" className="md:gap-5 md:pt-9">
      <FinanceHeader
        view={view}
        titleRef={titleRef}
        onNew={handleNew}
        search={
          view === 'entries' || view === 'honorarios' ? (
            <SearchField label="Procurar aqui" value={searchQuery} onChange={setSearchQuery} className="max-sm:w-full md:w-52" />
          ) : undefined
        }
      />

      {notice && (
        <p role="status" className="text-[13px] text-muted-foreground">
          {notice}
        </p>
      )}

      {view === 'overview' && <FinanceOverviewView />}
      {view === 'entries' && <FinanceEntriesView searchQuery={searchQuery} />}
      {view === 'honorarios' && <HonorariosPanel embedded externalQuery={searchQuery} />}
      {view === 'reports' && <FinanceReportsView />}

      {modal.kind === 'entry' && (
        <CreateEntryDialog
          initialKind={modal.entryKind}
          close={closeModal}
          saved={() => {
            closeModal();
            refreshAll(modal.entryKind === 'expense' ? 'Despesa cadastrada.' : 'Receita cadastrada.');
          }}
        />
      )}

      {modal.kind === 'honorario' && (
        <CreateHonorarioDialog
          clientId={params.get('clientId') ?? ''}
          caseId={params.get('caseId') ?? ''}
          close={closeModal}
          saved={() => {
            closeModal();
            refreshAll('Honorário cadastrado.');
          }}
        />
      )}

      {modal.kind === 'transfer' && (
        <TransferDialog
          close={closeModal}
          saved={() => {
            closeModal();
            refreshAll('Transferência registrada.');
          }}
        />
      )}
    </CanvasPage>
  );
}
