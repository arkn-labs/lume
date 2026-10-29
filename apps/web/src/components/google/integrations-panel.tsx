'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { CalendarBlankIcon, EnvelopeIcon, FileTextIcon, HardDriveIcon, type AppIcon } from '@/components/ui/icons';
import { useSearchParams } from '@/components/lume/canvas-navigation';
import { CanvasHeader, CanvasPage, CanvasSection } from '@/components/canvas/canvas-page';
import { CanvasMeta } from '@/components/shell/shell-context';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { googleCall, type GoogleStatus } from './client';

type Module = GoogleStatus['modules'][number]['module'];

const moduleIcons: Record<Module, AppIcon> = { gmail: EnvelopeIcon, calendar: CalendarBlankIcon, drive: HardDriveIcon, docs: FileTextIcon };
const callbackMessages: Record<string, string> = {
  connected: 'Conta Google conectada.',
  partial: 'Conta conectada com acesso parcial. Autorize os recursos que deseja usar.',
  denied: 'A autorização foi cancelada no Google.',
  invalid: 'A autorização expirou ou mudou. Inicie a conexão novamente.',
  other_account: 'Use a conta já conectada ou desconecte-a antes de trocar.',
  account_in_use: 'Esta conta Google já está vinculada a outro integrante.',
  failed: 'Não foi possível concluir a conexão. Tente novamente.',
  not_configured: 'A integração Google ainda não foi configurada neste ambiente.',
};

function moduleState(status: GoogleStatus, item: GoogleStatus['modules'][number]) {
  if (!status.configured) return 'Aguardando configuração da plataforma';
  if (!item.rolledOut) return 'Ainda não liberado';
  if (!item.enabledByOffice) return 'Desativado no escritório';
  if (status.connection?.status === 'reauth_required') return 'Reconexão necessária';
  if (item.granted) return 'Conectado';
  return status.connection ? 'Acesso não autorizado' : 'Não conectado';
}

/** Integrações: the person's Google account and resources, and below them the office's other connections (`children`). The Lume's permission is chosen in the composer, not here. */
export function IntegrationsPanel({ children }: { children?: ReactNode }) {
  const params = useSearchParams();
  const [status, setStatus] = useState<GoogleStatus | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [disconnect, setDisconnect] = useState(false);

  const refresh = useCallback(async () => {
    setStatus(await googleCall<GoogleStatus>('status'));
  }, []);

  useEffect(() => {
    let active = true;
    googleCall<GoogleStatus>('status').then(connection => {
      if (active) setStatus(connection);
    }).catch(failure => {
      if (active) setError(failure instanceof Error ? failure.message : 'Não foi possível carregar as integrações.');
    });
    return () => { active = false; };
  }, []);

  async function perform(name: string, action: () => Promise<void>) {
    setBusy(name); setError(''); setNotice('');
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível concluir.'); }
    finally { setBusy(''); }
  }

  async function connect(module: Module) {
    await perform(module, async () => {
      const response = await fetch('/api/integrations/google/connect', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ modules: [module] }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? 'Não foi possível abrir a autorização do Google.');
      window.location.assign(body.url);
    });
  }

  const quiet = 'text-[13.5px] text-muted-foreground';
  const callback = notice || callbackMessages[params.get('google') ?? ''];
  return <CanvasPage className="md:gap-8">
    <CanvasMeta title="Integrações" subject={{ kind: 'module', slug: 'integrations', title: 'Integrações' }} />
    <div className="flex flex-col gap-4 md:gap-5">
      <CanvasHeader eyebrow="Contas e serviços ligados ao Lume" title="Integrações" />
    </div>
    {error && <p role="alert" className="text-[13.5px] text-destructive">{error}</p>}
    {callback && <p role="status" className="text-[13.5px]">{callback}</p>}
    <div className="flex flex-col gap-10">
      <CanvasSection title="Google" label="Conta Google" action={status && <span className="truncate text-[13px] text-muted-foreground">
        {status.connection ? `${status.connection.email} · ${status.connection.status === 'active' ? 'conectada' : 'reconexão necessária'}` : 'Nenhuma conta conectada'}</span>}>
        {!status ? error ? <div><Button variant="outline" disabled={Boolean(busy)} onClick={() => void perform('refresh', refresh)}>Tentar novamente</Button></div>
          : <p role="status" className={quiet}>Carregando integrações…</p> : <>
          <p className={quiet}>Autorize cada recurso separadamente. E-mails, arquivos e agenda pessoal não são compartilhados com os demais integrantes do escritório.</p>
          {!status.configured && <p className="text-[13.5px]">A integração Google ainda não foi configurada neste ambiente. O responsável pela plataforma precisa configurar o projeto Google Cloud.</p>}
          <div role="list" aria-label="Recursos do Google" className="flex flex-col gap-0.5">
            {status.modules.map(item => {
              const available = status.configured && item.rolledOut && item.enabledByOffice;
              const connected = status.connection?.status === 'active' && item.granted;
              const action = status.connection?.status === 'reauth_required' || connected ? 'Reconectar' : 'Conectar';
              const Icon = moduleIcons[item.module];
              return <div role="listitem" key={item.module} className="-mx-2 flex min-h-14 items-center gap-3 rounded-[10px] px-2 py-2 md:-mx-3 md:rounded-md md:px-3">
                <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <span className="flex min-w-0 flex-1 flex-col gap-px">
                  <span className="truncate text-sm font-medium">{item.label}</span>
                  <span className="truncate text-[12.5px] text-muted-foreground">{moduleState(status, item)}</span>
                </span>
                <Button variant="outline" aria-label={`${action} ${item.label}`} disabled={!available || Boolean(busy)} onClick={() => void connect(item.module)}>
                  {busy === item.module ? 'Abrindo Google…' : action}
                </Button>
              </div>;
            })}
          </div>
          <p className="text-xs text-muted-foreground">Drive e Docs usam a mesma permissão do Google; ao autorizar um, o outro também pode aparecer como conectado. Sair do Lume encerra sua sessão, mas a sincronização continua.</p>
          {status.connection && <div className="flex flex-col items-start gap-2">
            <Button variant="outline" disabled={Boolean(busy)} onClick={() => setDisconnect(true)}>Desconectar conta Google</Button>
            <p className="text-xs text-muted-foreground">A desconexão encerra o acesso de todas as integrações. Cópias já importadas permanecem no Cofre.</p>
          </div>}
        </>}
      </CanvasSection>
      {children}
    </div>
    <Dialog open={disconnect} onOpenChange={setDisconnect}><DialogContent><DialogHeader><DialogTitle>Desconectar a conta Google?</DialogTitle><DialogDescription>O Lume interromperá a sincronização e revogará o acesso a todas as integrações. Os arquivos já importados permanecem no Cofre.</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" disabled={Boolean(busy)} onClick={() => setDisconnect(false)}>Cancelar</Button><Button disabled={Boolean(busy)} onClick={() => void perform('disconnect', async () => { const response = await fetch('/api/integrations/google/disconnect', { method: 'POST' }); if (!response.ok) throw new Error((await response.json()).error); setDisconnect(false); await refresh(); setNotice('Conta desconectada.'); })}>{busy === 'disconnect' ? 'Desconectando…' : 'Desconectar'}</Button></DialogFooter></DialogContent></Dialog>
  </CanvasPage>;
}
