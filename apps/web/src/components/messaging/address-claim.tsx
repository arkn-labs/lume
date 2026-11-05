'use client';

import Link from 'next/link';
import { accessPath } from '@/lib/access-paths';
import { useRef, useState } from 'react';
import { z } from 'zod';
import { claimAddressOutput } from '@/lib/personal-chat/domain';
import { AuthShell } from '@/components/auth-shell';
import { MessageAttachment } from '@/components/message-attachment';
import { Button } from '@/components/ui/button';
import { jsonPost, messageError, messageRequest } from './client';

export function AddressClaim({ token, email }: { token: string; email: string }) {
  const [result, setResult] = useState<z.infer<typeof claimAddressOutput> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  async function claim() {
    if (running.current) return;
    running.current = true; setBusy(true); setError('');
    try { setResult(await messageRequest('address-claims', claimAddressOutput, jsonPost({ token }))); }
    catch (failure) { setError(messageError(failure)); }
    finally { running.current = false; setBusy(false); }
  }
  return <AuthShell title={result ? 'Endereço confirmado' : 'Confirmar seu endereço'} footer={<Link href="/app/messages" className="inline-flex min-h-11 items-center underline underline-offset-4">Mensagens</Link>}>
    {result ? <div className="space-y-5">
      <p role="status" className="text-sm leading-relaxed">{result.document ? 'O documento compartilhado está disponível para sua conta.' : 'As novas mensagens desta conversa aparecerão no Tensor Jud. Os e-mails anteriores continuam na sua caixa de e-mail.'}</p>
      {result.document && <div className="border-y py-5">
        <MessageAttachment filename={result.document.name} mimeType={result.document.mimeType} url={result.document.contentUrl} downloadUrl={`${result.document.contentUrl}?download=1`} />
        <p className="mt-2 text-xs text-muted-foreground">Versão {result.document.version}</p>
      </div>}
      <Button asChild><Link href={`/app/messages?thread=${encodeURIComponent(result.threadId)}`}>Abrir conversa</Link></Button>
    </div> : <div className="space-y-5">
      <p className="text-sm leading-relaxed">Você está conectado como <span className="break-all font-medium">{email}</span>. Continue se este é o endereço que recebeu o convite.</p>
      <p className="text-sm text-muted-foreground">A confirmação permite receber novas mensagens no Tensor Jud. O acesso a documentos e casos depende do convite recebido.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button disabled={busy} onClick={() => void claim()}>{busy ? 'Confirmando…' : 'Confirmar meu endereço'}</Button>
      <p><Link href={accessPath("entrar", { messageClaim: token })} className="text-sm underline underline-offset-4">Entrar com outra conta</Link></p>
    </div>}
  </AuthShell>;
}
