'use client';
import Link from 'next/link';
import { useState } from 'react';
import { AuthShell } from '@/components/auth-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Failure, Field } from '@/components/honorarios/fields';
import { PortalSignOut } from './auth-form';
import { portalPost } from './client';

const fieldClass = 'h-11 text-[15px] md:text-[15px]';

/**
 * The portal account, in the access frame: a password is optional (the 6-digit code always works),
 * so the form creates the first one or changes it, and can end the sessions on other devices.
 */
export function PortalAccount({ email, hasPassword: initial }: { email: string; hasPassword: boolean }) {
  const [hasPassword, setHasPassword] = useState(initial);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [others, setOthers] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (pending) return;
    if (password.length < 8) { setError('Use pelo menos 8 caracteres na senha.'); return; }
    if (password !== confirm) { setError('As senhas precisam ser iguais.'); return; }
    setPending(true); setError(''); setNotice('');
    try {
      await portalPost('/api/client-portal/password', { newPassword: password, ...(hasPassword ? { currentPassword: current } : {}), revokeOtherSessions: others });
      setNotice(`${hasPassword ? 'Senha trocada.' : 'Senha criada.'}${others ? ' Os outros aparelhos saíram do portal.' : ''}`);
      setHasPassword(true); setCurrent(''); setPassword(''); setConfirm(''); setOthers(false);
    } catch (cause) { setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Não foi possível conectar. Tente novamente.'); }
    finally { setPending(false); }
  }

  return <AuthShell title="Sua conta" subtitle={<span className="break-words">Você entra no portal como {email}.</span>}
    footer={<Link className="inline-flex min-h-11 items-center self-start underline underline-offset-4" href="/client">Voltar ao portal</Link>}>
    <form onSubmit={submit} className="grid gap-5" noValidate>
      <div className="grid gap-1.5">
        <h2 className="text-[17px] font-medium">{hasPassword ? 'Trocar senha' : 'Criar senha'}</h2>
        <p className="text-[14px] leading-relaxed text-muted-foreground">{hasPassword ? 'Você entra com a senha ou com o código enviado por e-mail.' : 'Hoje você entra com o código enviado por e-mail. Com senha, entra sem esperar o código.'}</p>
      </div>
      <fieldset disabled={pending} className="grid min-w-0 gap-4">
        {hasPassword && <Field label="Senha atual">{id => <Input id={id} className={fieldClass} type="password" required maxLength={128} autoComplete="current-password" value={current} onChange={event => setCurrent(event.target.value)} />}</Field>}
        <Field label={hasPassword ? 'Nova senha (8 ou mais caracteres)' : 'Senha (8 ou mais caracteres)'}>{id => <Input id={id} className={fieldClass} type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} />}</Field>
        <Field label="Repita a senha">{id => <Input id={id} className={fieldClass} type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={confirm} onChange={event => setConfirm(event.target.value)} />}</Field>
        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-relaxed">
          <input type="checkbox" className="mt-1 size-4 shrink-0 accent-foreground" checked={others} onChange={event => setOthers(event.target.checked)} />
          <span>Sair dos outros aparelhos</span>
        </label>
        <Button type="submit" size="lg" className="mt-1 w-full text-[15px]">{pending ? 'Aguarde…' : hasPassword ? 'Trocar senha' : 'Criar senha'}</Button>
      </fieldset>
      <div className="grid gap-2"><Failure message={error} />{notice && <p role="status" className="text-[13.5px] text-success-ink">{notice}</p>}</div>
    </form>
    <div className="mt-6 border-t pt-5">
      <PortalSignOut variant="outline" label="Sair do portal" className="w-full text-[15px]" />
    </div>
  </AuthShell>;
}
