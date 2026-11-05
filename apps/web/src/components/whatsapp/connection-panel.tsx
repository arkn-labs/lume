'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { adminQuietAction } from '@/components/admin/admin-blocks';
import { StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { connectionStatusDto, type ConnectionStatus } from '@/lib/whatsapp/domain';
import { requestMessage, useVisiblePoll, whatsappRequest } from './client';

const connectResult = z.object({ url: z.string().url().refine(value => value.startsWith('https://')) });
const disconnectResult = z.object({ status: z.string() });
const connectionLabels = {
  pending: 'Aguardando a conexão no WhatsApp Business.',
  connected: 'Conectado ao escritório.',
  reconnect_required: 'Reconexão necessária. As conversas já recebidas continuam disponíveis.',
  disconnecting: 'Desconectando a conta…',
  disconnected: 'Conta desconectada.',
} satisfies Record<NonNullable<ConnectionStatus['connection']>['status'], string>;
const connectionTones = {
  pending: 'warning',
  connected: 'success',
  reconnect_required: 'warning',
  disconnecting: 'muted',
  disconnected: 'muted',
} satisfies Record<NonNullable<ConnectionStatus['connection']>['status'], StatusTone>;

export function WhatsAppConnectionPanel({ initialStatus }: { initialStatus?: ConnectionStatus }) {
  const [status, setStatus] = useState<ConnectionStatus | null>(initialStatus ?? null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [action, setAction] = useState<'idle' | 'connecting' | 'disconnecting'>('idle');
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const actionController = useRef<AbortController | null>(null);

  const load = useCallback(async (signal: AbortSignal) => {
    try {
      const next = await whatsappRequest('status', connectionStatusDto, 'Não foi possível carregar a conexão do WhatsApp.', { signal });
      if (!signal.aborted) { setStatus(next); setError(''); }
    } catch (failure) {
      if (!signal.aborted) setError(requestMessage(failure, 'Não foi possível carregar a conexão do WhatsApp.'));
    }
  }, []);
  useVisiblePoll(load);
  useEffect(() => () => actionController.current?.abort(), []);

  async function connect() {
    if (actionController.current) return;
    const controller = new AbortController();
    actionController.current = controller;
    setAction('connecting'); setError(''); setNotice('');
    try {
      const result = await whatsappRequest('connect', connectResult, 'Não foi possível iniciar a conexão. Tente novamente.', { method: 'POST', signal: controller.signal });
      if (!controller.signal.aborted) window.location.assign(result.url);
    } catch (failure) {
      if (!controller.signal.aborted) setError(requestMessage(failure, 'Não foi possível iniciar a conexão.'));
    } finally {
      if (!controller.signal.aborted) setAction('idle');
      actionController.current = null;
    }
  }

  async function disconnect() {
    if (actionController.current) return;
    const controller = new AbortController();
    actionController.current = controller;
    setAction('disconnecting'); setError(''); setNotice('');
    try {
      await whatsappRequest('disconnect', disconnectResult, 'Não foi possível desconectar a conta. Tente novamente.', { method: 'POST', signal: controller.signal });
      if (!controller.signal.aborted) {
        setConfirmDisconnect(false);
        setNotice('Desconexão solicitada.');
        await load(controller.signal);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(requestMessage(failure, 'Não foi possível desconectar a conta.'));
    } finally {
      if (!controller.signal.aborted) setAction('idle');
      actionController.current = null;
    }
  }

  // Integrações shows WhatsApp only to the offices in its pilot; elsewhere a leftover connection stays out of sight.
  if (!status?.enabled) return null;
  const connection = status.connection;
  const busy = action !== 'idle';
  const connected = connection?.status === 'connected';
  const canConnect = status.configured && status.canManage && !connected && connection?.status !== 'disconnecting';

  const account = [connection?.label, connection?.number].filter(Boolean).join(', ');
  const quiet = 'text-[13px] leading-[1.45] text-muted-foreground';
  return <section aria-label="WhatsApp Business" className="flex flex-col gap-2">
    <div className="flex min-h-[54px] flex-wrap items-center gap-x-3 gap-y-2 py-1.5">
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-sm text-muted-foreground">W</span>
      <div className="min-w-0 flex-1 basis-40">
        <h2 className="truncate text-[14.5px] leading-[1.3] font-medium">WhatsApp Business</h2>
        <p className="truncate text-[13px] leading-[1.35] text-muted-foreground">{account || 'Nenhuma conta conectada'}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {connection && connection.status !== 'disconnected' && <Link href="/app/whatsapp" className={`${adminQuietAction} font-medium`}>Abrir conversas</Link>}
        {status.canManage && connection && connection.status !== 'disconnected' && <button type="button" disabled={busy || connection.status === 'disconnecting'} onClick={() => setConfirmDisconnect(true)} className={`${adminQuietAction} font-medium`}>Desconectar</button>}
        {canConnect && <Button variant="outline" disabled={busy} aria-label={connection?.status === 'reconnect_required' || connection?.status === 'pending' ? 'Reconectar WhatsApp' : 'Conectar WhatsApp'} onClick={() => void connect()}>{action === 'connecting' ? 'Abrindo conexão…' : connection?.status === 'reconnect_required' || connection?.status === 'pending' ? 'Reconectar' : 'Conectar'}</Button>}
      </div>
    </div>
    {connection && <StatusText tone={connectionTones[connection.status]} className="text-[13px]">{connectionLabels[connection.status]}</StatusText>}
    {error && <p role="alert" className="text-[13.5px] text-destructive">{error}</p>}
    {notice && <p role="status" className="text-[13.5px]">{notice}</p>}
    {!status.configured && <p className={quiet}>A conexão com o WhatsApp ainda precisa ser configurada pela plataforma.</p>}
    {!status.canManage && <p className={quiet}>Um administrador do escritório pode conectar ou desconectar a conta.</p>}
    <Dialog open={confirmDisconnect} onOpenChange={setConfirmDisconnect}>
      <DialogContent>
        <DialogHeader><DialogTitle>Desconectar o WhatsApp?</DialogTitle><DialogDescription>O Tensor Jud deixará de receber e enviar mensagens desta conta. Você poderá conectar a conta novamente em Integrações.</DialogDescription></DialogHeader>
        <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setConfirmDisconnect(false)}>Cancelar</Button><Button disabled={busy} onClick={() => void disconnect()}>{action === 'disconnecting' ? 'Desconectando…' : 'Desconectar'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}
