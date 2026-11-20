'use client';
import { useState } from 'react';
import { z } from 'zod';
import { portalManageDto, type PortalManage } from '@/lib/client-portal/contracts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Facts } from '@/components/agenda-detail';
import { Failure, Field } from '@/components/honorarios/fields';
import { dateTime, portalMutation, useAction } from './client';
import { WhatsAppButton, whatsappText, type PortalContact } from './whatsapp';

const states = { invited: 'Convidado, aguardando o primeiro acesso', active: 'Ativo', expired: 'Convite expirado', revoked: 'Desativado' } as const;
const result = portalManageDto.extend({ invitationPath: z.string(), delivery: z.enum(['sent', 'failed', 'not_configured']) });
const deliveryNotice = {
  sent: (email: string) => `Convite enviado para ${email}. O link vale por 7 dias e abre o portal sem senha.`,
  failed: () => 'O e-mail não foi enviado. Envie o link pelo WhatsApp ou copie e mande por outro canal.',
  not_configured: () => 'O envio de e-mail está desligado. Envie o link pelo WhatsApp ou copie e mande por outro canal.',
} as const;

/**
 * Where the lawyer turns the client's portal access on and off: the e-mail, the invitation (sent by
 * e-mail, resent, or copied), the state and the last access. Turning it off ends the client's
 * portal sessions at once.
 */
export function AccessPanel({ clientId, initialEmail, contact, data, onData }: { clientId: string; initialEmail: string; contact: PortalContact; data: PortalManage; onData: (data: PortalManage) => void }) {
  const [email, setEmail] = useState(data.access?.email ?? initialEmail);
  const [link, setLink] = useState('');
  const action = useAction();
  const access = data.access;
  const pendingInvite = access?.state === 'invited' || access?.state === 'expired';

  async function issue(operation: 'invite' | 'resend') {
    await action.run(async () => {
      const body = result.parse(await portalMutation(operation, operation === 'invite' ? { clientId, email, version: access?.version ?? 0 } : { clientId, version: access?.version }));
      onData(body); setLink(new URL(body.invitationPath, window.location.origin).href);
      return deliveryNotice[body.delivery](body.access?.email ?? email);
    });
  }
  async function disable() {
    await action.run(async () => {
      onData(portalManageDto.parse(await portalMutation('revoke', { clientId, version: access?.version }))); setLink('');
      return 'Acesso desativado. O cliente saiu do portal na hora.';
    });
  }
  async function copy() { await action.run(async () => { await navigator.clipboard.writeText(link); return 'Link copiado.'; }); }

  const sent = access?.inviteSentAt ? `enviado por e-mail em ${dateTime(access.inviteSentAt)}`
    : access?.inviteDelivery === 'failed' ? 'o envio por e-mail falhou; use o link' : access?.inviteDelivery === 'not_configured' ? 'não enviado por e-mail; use o link' : null;
  return <div className="flex min-w-0 flex-col gap-5">
    <p className="max-w-[68ch] text-[14.5px] leading-relaxed text-muted-foreground md:text-sm">
      O cliente abre o convite e já entra no portal. Nas outras vezes, entra em <span className="font-mono text-[13px]">/client</span> com um código de 6 números enviado ao e-mail dele, ou com uma senha, se criar uma.
      O que você publica, pede ou escreve aqui é tudo o que ele vê. Observações internas e casos do Cofre permanecem no escritório.
    </p>
    <Facts items={[
      { label: 'Situação', value: access ? states[access.state] : 'Sem acesso ao portal' },
      { label: 'E-mail do acesso', value: access ? <span className="break-all">{access.email}</span> : 'Ainda não informado' },
      { label: 'Último acesso', value: access?.lastAccessAt ? dateTime(access.lastAccessAt) : access?.acceptedAt ? 'Sem registro' : 'Nunca entrou' },
      ...(access && pendingInvite ? [{ label: 'Convite', value: [access.state === 'expired' ? 'expirou' : access.expiresAt ? `vale até ${dateTime(access.expiresAt)}` : '', sent].filter(Boolean).join(' · ') || 'sem envio registrado' }] : []),
      ...(access?.state === 'active' && access.acceptedAt ? [{ label: 'Acesso ativado em', value: dateTime(access.acceptedAt) }] : []),
    ]} />
    {(!access || access.state === 'revoked' || access.state === 'active') && <form className="flex max-w-xl flex-col gap-3" noValidate={false} onSubmit={event => { event.preventDefault(); void issue('invite'); }}>
      <Field label={!access ? 'E-mail para o acesso ao portal' : access.state === 'revoked' ? 'E-mail para reativar o acesso' : 'Trocar o e-mail do acesso'}>
        {id => <Input id={id} className="max-md:h-11" type="email" required maxLength={254} autoComplete="off" value={email} disabled={action.pending} onChange={event => setEmail(event.target.value)} />}
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={action.pending || (access?.state === 'active' && email.trim().toLowerCase() === access.email.toLowerCase())}>
          {!access ? 'Liberar acesso ao portal' : access.state === 'revoked' ? 'Reativar acesso' : 'Convidar com este e-mail'}
        </Button>
      </div>
      {access?.state === 'active' && <p className="text-[12.5px] text-muted-foreground">Convidar com outro e-mail encerra o acesso atual até que o novo convite seja aceito.</p>}
    </form>}
    {pendingInvite && <div className="flex flex-wrap gap-2">
      <Button disabled={action.pending} onClick={() => void issue('resend')}>Reenviar convite</Button>
      {link && <WhatsAppButton contact={contact} text={whatsappText.invite(contact, link)} />}
      {link && <Button variant="outline" disabled={action.pending} onClick={() => void copy()}>Copiar link do convite</Button>}
    </div>}
    {link && <Field label="Link do convite (de uso único)">{id => <Input id={id} readOnly className="max-md:h-11" value={link} onFocus={event => event.target.select()} />}</Field>}
    {access && access.state !== 'revoked' && <div>
      <AlertDialog>
        <AlertDialogTrigger asChild><Button variant="outline" disabled={action.pending}>Desativar acesso ao portal</Button></AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desativar o acesso do cliente?</AlertDialogTitle>
            <AlertDialogDescription>O cliente sai do portal agora e não vê mais nada até você reativar. Documentos, mensagens e pendências ficam guardados aqui. Assinaturas já feitas continuam registradas.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={() => void disable()}>Desativar acesso</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>}
    <Failure message={action.error} />{action.notice && <p role="status" className="text-[13.5px]">{action.notice}</p>}
  </div>;
}
