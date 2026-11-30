'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { InitialsAvatar, StatusText } from '@/components/canvas/canvas-controls';
import { CanvasRow, CanvasSection, CanvasSectionLink } from '@/components/canvas/canvas-page';
import { RowsLoading } from '@/components/agenda-rows';
import { openKinds, overviewLine, portalHidden } from '@/components/client-portal/office-status';
import { Button } from '@/components/ui/button';
import { portalOverviewDto, type PortalOverviewItem } from '@/lib/client-portal/overview-contracts';
import { officeHref } from '@k5/contracts/office-routes';
import { useWorkspaceQuery } from '@/lib/query/workspace-query';

const SHOWN = 5;
// Kept per browser: an office that had something with its clients sees the section's shape while it
// loads, so nothing below jumps; one that never used the portal sees nothing at all.
const SEEN_KEY = 'lume:inicio-com-clientes';
const noSubscription = () => () => undefined;
const readSeen = () => { try { return window.localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; } };
function rememberSeen(seen: boolean) {
  try { if (seen) window.localStorage.setItem(SEEN_KEY, '1'); else window.localStorage.removeItem(SEEN_KEY); } catch { /* storage off */ }
}

function Group({ title, items, now }: { title: string; items: PortalOverviewItem[]; now: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, SHOWN);
  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <h3 className="font-heading text-[17px] font-normal tracking-[-0.01em]">{title}</h3>
      <div className="flex flex-col gap-0.5">
        {shown.map((item) => {
          const line = overviewLine(item, now);
          return <CanvasRow key={`${item.kind}:${item.id}`} stacked icon={<InitialsAvatar name={item.clientName} />} title={item.clientName} detail={item.title}
            meta={<StatusText tone={line.tone}>{line.text}</StatusText>} status={line.when} href={item.href}
            label={`${item.clientName}: ${line.text}, ${item.title}, ${line.when}`} />;
        })}
      </div>
      {items.length > SHOWN && <Button variant="ghost" size="sm" className="-ml-3 self-start text-muted-foreground" aria-expanded={all} onClick={() => setAll((value) => !value)}>
        {all ? 'Mostrar menos' : `Mostrar mais ${items.length - SHOWN}`}
      </Button>}
    </section>
  );
}

/**
 * "Com clientes" on Início: what waits in the client portal (unanswered messages, late requests,
 * unsigned documents), then what arrived in the last days. Only when there is something; hidden for
 * people who only see shared cases. Each row opens the client's portal on the right tab.
 */
export function WithClients({ hidden }: { hidden: boolean }) {
  const overview = useWorkspaceQuery<unknown>(['client-portal-overview'], '/api/client-portal/overview');
  const parsed = useMemo(() => overview.data === undefined ? null : portalOverviewDto.safeParse(overview.data), [overview.data]);
  const seen = useSyncExternalStore(noSubscription, readSeen, () => false);
  const items = useMemo(() => parsed?.success ? parsed.data.items : [], [parsed]);
  const now = useMemo(() => parsed?.success ? Date.parse(parsed.data.generatedAt) : 0, [parsed]);
  const open = items.filter((item) => openKinds.has(item.kind));
  const recent = items.filter((item) => !openKinds.has(item.kind));

  const loaded = Boolean(parsed?.success);
  useEffect(() => { if (loaded) rememberSeen(items.length > 0); }, [loaded, items.length]);

  if (portalHidden(overview.error)) return null;
  const failed = (overview.error && !loaded) || parsed?.success === false;
  const loading = !parsed && !overview.error;
  if (loading && !seen) return null;
  if (!loading && !failed && !items.length) return null;

  return (
    <div data-inicio-below hidden={hidden} className="mx-auto w-full max-w-[720px]">
      <CanvasSection title="Com clientes" label="Com clientes" action={<CanvasSectionLink href={officeHref('clients')}>Ver clientes</CanvasSectionLink>}>
        {loading ? <RowsLoading label="Carregando o que está com os clientes" rows={2} />
          : failed ? <div className="flex flex-wrap items-center gap-2 text-[13.5px] text-muted-foreground">
            Não foi possível carregar o portal dos clientes.
            <Button variant="outline" size="sm" onClick={() => void overview.refetch()}>Tentar novamente</Button>
          </div>
          : <div className="flex flex-col gap-6">
            {open.length > 0 && <Group title="Em aberto" items={open} now={now} />}
            {recent.length > 0 && <Group title="Nos últimos 7 dias" items={recent} now={now} />}
          </div>}
      </CanvasSection>
    </div>
  );
}
