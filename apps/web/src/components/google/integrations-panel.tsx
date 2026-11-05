'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { adminQuietAction } from '@/components/admin/admin-blocks';
import { useSearchParams } from '@/components/lume/canvas-navigation';
import { CanvasHeader, CanvasPage } from '@/components/canvas/canvas-page';
import { CanvasMeta } from '@/components/shell/shell-context';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { googleCall, type GoogleStatus } from './client';

type Module = GoogleStatus['modules'][number]['module'];

const callbackMessages: Record<string, string> = {
  connected: 'Conta Google conectada.',
  partial: 'Conta conectada. Autorize os recursos que quer usar.',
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

const stateTone = (state: string): StatusTone => state === 'Conectado' ? 'success' : state === 'Reconexão necessária' || state === 'Acesso não autorizado' ? 'warning' : 'muted';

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

  const callback = notice || callbackMessages[params.get('google') ?? ''];
  return <CanvasPage>
    <CanvasMeta title="Integrações" subject={{ kind: 'module', slug: 'integrations', title: 'Integrações' }} />
    <div className="flex flex-col gap-[22px]">
      <CanvasHeader title="Integrações" />
      {error && <p role="alert" className="text-[13.5px] text-destructive">{error}</p>}
      {callback && <p role="status" className="text-[13.5px]">{callback}</p>}
      <section aria-label="Conta Google" className="flex flex-col gap-3">
        {!status ? error ? <div><Button variant="outline" disabled={Boolean(busy)} onClick={() => void perform('refresh', refresh)}>Tentar novamente</Button></div>
          : <p role="status" className="text-[13.5px] text-muted-foreground">Carregando integrações…</p> : <>
          <div className="flex min-h-[54px] items-center gap-3 py-1.5">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-sm text-muted-foreground">G</span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[14.5px] leading-[1.3] font-medium">Conta Google</h2>
              <p className="truncate text-[13px] leading-[1.35] text-muted-foreground">{status.connection?.email ?? 'Nenhuma conta conectada'}</p>
            </div>
            {status.connection && <button type="button" aria-label="Desconectar conta Google" disabled={Boolean(busy)} onClick={() => setDisconnect(true)} className={cn(adminQuietAction, 'shrink-0 font-medium')}>Desconectar</button>}
          </div>
          {!status.configured && <p className="text-[13.5px]">A integração Google ainda não foi configurada neste ambiente. O responsável pela plataforma precisa configurar o projeto Google Cloud.</p>}
          <ul aria-label="Recursos do Google" className="grid gap-2.5 sm:grid-cols-2">
            {status.modules.map(item => {
              const available = status.configured && item.rolledOut && item.enabledByOffice;
              const connected = status.connection?.status === 'active' && item.granted;
              const action = status.connection?.status === 'reauth_required' || connected ? 'Reconectar' : 'Conectar';
              const state = moduleState(status, item);
              return <li key={item.module} className="flex min-h-[68px] items-center gap-3 rounded-[18px] bg-canvas px-4 py-3.5">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[14.5px] leading-[1.3] font-medium">{item.label}</span>
                  <StatusText tone={stateTone(state)} className="text-[13px]">{state}</StatusText>
                </span>
                {available && <button type="button" aria-label={`${action} ${item.label}`} disabled={Boolean(busy)} onClick={() => void connect(item.module)}
                  className={cn(adminQuietAction, 'shrink-0 font-medium', !connected && 'text-foreground')}>
                  {busy === item.module ? 'Abrindo Google…' : action}
                </button>}
              </li>;
            })}
          </ul>
          <p className="max-w-[56ch] text-[13px] leading-[1.45] text-muted-foreground">E-mails, arquivos e agenda pessoal não são compartilhados com os demais integrantes do escritório. Drive e Docs usam a mesma permissão do Google. Sair do Tensor Jud encerra sua sessão, mas a sincronização continua.</p>
        </>}
      </section>
    </div>
    {children}
    <Dialog open={disconnect} onOpenChange={setDisconnect}><DialogContent><DialogHeader><DialogTitle>Desconectar a conta Google?</DialogTitle><DialogDescription>O Tensor Jud interromperá a sincronização e revogará o acesso a todas as integrações. Os arquivos já importados permanecem no Cofre.</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" disabled={Boolean(busy)} onClick={() => setDisconnect(false)}>Cancelar</Button><Button disabled={Boolean(busy)} onClick={() => void perform('disconnect', async () => { const response = await fetch('/api/integrations/google/disconnect', { method: 'POST' }); if (!response.ok) throw new Error((await response.json()).error); setDisconnect(false); await refresh(); setNotice('Conta desconectada.'); })}>{busy === 'disconnect' ? 'Desconectando…' : 'Desconectar'}</Button></DialogFooter></DialogContent></Dialog>
  </CanvasPage>;
}
