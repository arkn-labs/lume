'use client';

import { useState } from 'react';
import { CanvasRow } from '@/components/canvas/canvas-page';
import { StatusText } from '@/components/canvas/canvas-controls';
import { Button } from '@/components/ui/button';
import { SIGN_IN_PATH } from '@/lib/access-paths';
import type { OpenSession } from '@/lib/office-audit/sessions';
import { queryErrorMessage, useWorkspaceQuery } from '@/lib/query/workspace-query';
import { ProfileSectionHead } from './section-head';

const zone = 'America/Sao_Paulo';
const hour = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short', timeZone: zone });
const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: zone });

/** When a session was last used, in words: "Agora", "Ontem às 18:20" or "12/10/2026 às 18:20". */
function lastUsed(iso: string) {
  const at = new Date(iso);
  const now = new Date();
  if (now.getTime() - at.getTime() < 5 * 60_000) return 'Agora';
  const dayOf = (value: Date) => date.format(value);
  const clock = hour.format(at);
  if (dayOf(at) === dayOf(now)) return `Hoje às ${clock}`;
  if (dayOf(at) === dayOf(new Date(now.getTime() - 86_400_000))) return `Ontem às ${clock}`;
  return `${dayOf(at)} às ${clock}`;
}

/**
 * Perfil > Sessões e dispositivos (docs/plano-auditoria-escritorio.md, frente 2): where the account
 * is open now, with the address masked, and a way to end one session or all of them. Each ending
 * is an event of the office's Atividade.
 */
export function SessionsSection() {
  const sessions = useWorkspaceQuery<{ sessions: OpenSession[] }>(['sessions'], '/api/session/devices');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function end(id: string) {
    setBusy(id); setError('');
    try {
      const response = await fetch(`/api/session/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? 'Não foi possível encerrar a sessão.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível encerrar a sessão.'); }
    finally { setBusy(null); }
  }

  async function endAll() {
    setBusy('all'); setError('');
    try {
      const response = await fetch('/api/session/global-logout', { method: 'POST' });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? 'Não foi possível sair dos dispositivos.');
      window.location.assign(SIGN_IN_PATH);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível sair dos dispositivos.'); setBusy(null); }
  }

  const list = sessions.data?.sessions ?? [];
  return (
    <section aria-labelledby="profile-sessions" className="grid gap-[18px]">
      <ProfileSectionHead id="profile-sessions" title="Sessões e dispositivos">Veja onde sua conta está aberta. Se não reconhecer um acesso, encerre a sessão e troque a senha.</ProfileSectionHead>
      <div className="grid content-start gap-3">
        {sessions.isPending && <p role="status" className="text-[13.5px] text-muted-foreground">Carregando as sessões…</p>}
        {sessions.isError && <p role="alert" className="text-[13.5px] text-muted-foreground">{queryErrorMessage(sessions.error, 'Não foi possível carregar as sessões.')}</p>}
        {list.length > 0 && <ul aria-label="Sessões abertas" className="flex flex-col gap-0.5">
          {list.map(session => (
            <li key={session.id}>
              <CanvasRow stacked title={session.device}
                detail={`${lastUsed(session.lastUsedAt)}${session.ip ? `, endereço ${session.ip}` : ''}`}
                meta={session.current ? <StatusText tone="success">Este dispositivo</StatusText>
                  : <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => void end(session.id)}
                    aria-label={`Encerrar a sessão de ${session.device}`} className="font-sans max-md:min-h-11">{busy === session.id ? 'Encerrando…' : 'Encerrar'}</Button>} />
            </li>
          ))}
        </ul>}
        {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}
        <Button type="button" variant="outline" disabled={busy !== null} onClick={() => void endAll()} className="justify-self-start">
          {busy === 'all' ? 'Saindo…' : 'Sair de todos os dispositivos'}
        </Button>
      </div>
    </section>
  );
}
