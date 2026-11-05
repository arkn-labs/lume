'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { ArrowUpRightIcon, DotsThreeIcon } from '@/components/ui/icons';
import { CanvasPage, CanvasSection, viewTitle } from '@/components/canvas/canvas-page';
import { StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { CanvasMeta } from '@/components/shell/shell-context';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adsStatus, adsStatusLabel, type AdsStatus } from '@/lib/ads/contracts';
import { cn } from '@/lib/utils';

const apiFailure = z.object({ error: z.string() });

async function readStatus(signal?: AbortSignal) {
  const response = await fetch('/api/ads/connection', { cache: 'no-store', signal });
  const body: unknown = await response.json();
  if (!response.ok) throw new Error(apiFailure.safeParse(body).data?.error ?? 'Não foi possível carregar a conexão.');
  return adsStatus.parse(body);
}

/** Green running or approved, amber paused or awaiting, red rejected. A value the Lume does not know stays muted. */
function stateTone(value: string | null | undefined): StatusTone {
  switch (value) {
    case 'active': case 'approved': return 'success';
    case 'paused': case 'pending': case 'in_review': case 'pending_review': return 'warning';
    case 'rejected': return 'danger';
    default: return 'muted';
  }
}

/** A fact with a state: its name, one line of detail and the state in color at the end. */
function StateRow({ title, detail, state }: { title: string; detail?: ReactNode; state: string | null | undefined }) {
  return <div className="flex min-h-[54px] items-center gap-3 py-1.5">
    <div className="min-w-0 flex-1">
      <p className="text-[14.5px] leading-[1.3] font-medium break-words">{title}</p>
      {detail && <p className="text-[13px] leading-[1.35] text-muted-foreground break-words">{detail}</p>}
    </div>
    <StatusText tone={stateTone(state)} className="shrink-0 text-[13px]">{adsStatusLabel(state)}</StatusText>
  </div>;
}

function verifiedOn(value: string) {
  const date = new Date(value);
  return `${date.toLocaleDateString('pt-BR')} às ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

export function AdsConnection() {
  const [status, setStatus] = useState<AdsStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ text: string; tone: StatusTone } | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [editKey, setEditKey] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  async function reload() {
    setLoading(true); setError('');
    try {
      setStatus(await readStatus());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível carregar a conexão.');
    } finally { setLoading(false); }
  }

  useEffect(() => {
    const controller = new AbortController();
    void readStatus(controller.signal).then(value => {
      if (!controller.signal.aborted) setStatus(value);
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Não foi possível carregar a conexão.');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  async function mutate(method: 'POST' | 'PATCH' | 'DELETE') {
    if (!status || pending) return;
    setPending(true); setError(''); setNotice(null);
    const body = { expectedVersion: status.connection?.version ?? null, ...(method === 'POST' ? { apiKey } : {}) };
    setApiKey('');
    try {
      const response = await fetch('/api/ads/connection', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result: unknown = await response.json();
      if (!response.ok) throw new Error(apiFailure.safeParse(result).data?.error ?? 'Não foi possível concluir. Tente novamente.');
      setStatus(adsStatus.parse(result));
      setEditKey(false); setConfirmDisconnect(false);
      setNotice(method === 'DELETE' ? { text: 'Conexão removida do Tensor Jud.', tone: 'muted' } : { text: 'Acesso à conta verificado.', tone: 'success' });
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível concluir. Tente novamente.'); }
    finally { setPending(false); }
  }

  const connection = status?.connection;
  const quiet = 'text-[13.5px] text-muted-foreground';
  return <CanvasPage width="wide" className="md:gap-5 md:pt-9">
    <CanvasMeta title="Anúncios" subject={{ kind: 'module', slug: 'ads', title: 'Anúncios' }} />
    <header className="flex items-center gap-3">
      <h1 className={cn(viewTitle, 'min-w-0 flex-1')}>Anúncios</h1>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Mais ações de Anúncios" className="text-muted-foreground"><DotsThreeIcon aria-hidden="true" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild><a href="https://ads.openai.com" target="_blank" rel="noopener noreferrer"><ArrowUpRightIcon aria-hidden="true" />Abrir OpenAI Ads<span className="sr-only">, abre em nova aba</span></a></DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
    <CanvasSection title="Conta do ChatGPT Ads" label="Conta do ChatGPT Ads" className="max-w-[720px] md:mt-2.5">
      <p className={cn(quiet, 'max-w-[56ch]')}>Conecte a conta de anúncios do escritório e confira o acesso à OpenAI. O Tensor Jud só valida a conexão: criar, publicar e gerir campanhas ainda não está disponível aqui.</p>
      {notice && <p role="status" className="text-[13.5px]"><StatusText tone={notice.tone}>{notice.text}</StatusText></p>}
      {error && <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-[13.5px] text-destructive">{error}</p>
        <Button variant="outline" disabled={pending || loading} onClick={() => void reload()}>Recarregar conexão</Button></div>}
      {loading ? <p role="status" className={quiet}>Carregando conexão…</p> : status && <>
        {connection ? <>
          <div className="flex flex-col">
            <StateRow title={connection.account.name} detail={<span className="font-mono text-[12.5px]">{connection.account.id}</span>} state={connection.account.status} />
            <StateRow title="Revisão da marca" detail={connection.account.review?.reason} state={connection.account.review?.status} />
            <StateRow title="Revisão da conta" detail={connection.account.account_integrity_review?.review?.reason} state={connection.account.account_integrity_review?.review?.status} />
          </div>
          <p className={cn(quiet, 'tabular-nums')}>Moeda {connection.account.currency_code}, fuso horário {connection.account.timezone}. Última verificação em {verifiedOn(connection.verifiedAt)}.</p>
          <p className="max-w-[60ch] text-[13px] text-muted-foreground">O acesso à API não confirma a liberação para veicular anúncios. Países disponíveis, revisões e condições de veiculação precisam ser conferidos no OpenAI Ads.</p>
          {status.canManage && <div className="flex flex-wrap gap-2">
            <Button disabled={pending} onClick={() => void mutate('PATCH')}>{pending ? 'Aguarde…' : 'Verificar novamente'}</Button>
            <Button variant="outline" disabled={pending} onClick={() => { setEditKey(value => !value); setApiKey(''); }}>Atualizar chave</Button>
            <Button variant="ghost" disabled={pending} onClick={() => setConfirmDisconnect(true)}>Desconectar</Button>
          </div>}
          {confirmDisconnect && <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
            <p className="text-[13.5px]">Desconectar remove a chave do Tensor Jud. Campanhas existentes continuam no OpenAI Ads; esta ação não pausa anúncios nem revoga a chave na OpenAI.</p>
            <div className="flex flex-wrap gap-2"><Button variant="destructive" disabled={pending} onClick={() => void mutate('DELETE')}>Confirmar desconexão</Button>
              <Button variant="ghost" disabled={pending} onClick={() => setConfirmDisconnect(false)}>Cancelar</Button></div>
          </div>}
        </> : <p className={quiet}>Nenhuma conta de anúncios conectada.</p>}
        {status.canManage && (!connection || editKey) && <form className="flex max-w-xl flex-col items-start gap-3" onSubmit={event => { event.preventDefault(); void mutate('POST'); }}>
          <div className="flex w-full flex-col gap-1.5">
            <Label htmlFor="ads-api-key" className="text-xs font-normal text-muted-foreground">Chave da Ads API</Label>
            <Input id="ads-api-key" type="password" autoComplete="off" spellCheck={false} maxLength={2000} required disabled={pending}
              className="h-11 md:h-9" value={apiKey} onChange={event => setApiKey(event.target.value)} aria-describedby="ads-key-help" />
            <p id="ads-key-help" className="text-xs leading-5 text-muted-foreground">Use a chave da conta do escritório, criada nas configurações do OpenAI Ads. Ela será armazenada criptografada e não será exibida novamente.</p>
          </div>
          <Button type="submit" disabled={pending || !apiKey.trim()}>{pending ? 'Verificando…' : connection ? 'Verificar e atualizar chave' : 'Verificar e conectar'}</Button>
        </form>}
        {!status.canManage && <p className={quiet}>Um administrador do escritório pode conectar e verificar a conta.</p>}
      </>}
    </CanvasSection>
  </CanvasPage>;
}
