'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { portalAuthClient } from '@/lib/portal-auth-client';
import { authErrorMessage } from '@/lib/auth-validation';
import { AuthShell } from '@/components/auth-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Failure, Field } from '@/components/honorarios/fields';
import { cn } from '@/lib/utils';
import { portalCall } from './client';
import { LEGAL_VERSION } from '@/lib/legal-version';

type Props =
  | { mode: 'sign-in'; invite?: string; email?: string; next?: string; officeName?: string }
  | { mode: 'invite'; token: string; email: string; officeName: string; clientName: string; signedInEmail?: string };

const fieldClass = 'h-11 text-[15px] md:text-[15px]';
const linkClass = 'inline-flex min-h-11 items-center underline underline-offset-4';
const RESEND_SECONDS = 60;
const offline = 'Não foi possível conectar. Tente novamente.';

/** A POST to the portal's Better Auth, with the error code it answers (or the status when it sends none). */
async function portalAuthPost(path: string, body: Record<string, unknown>): Promise<{ ok: true } | { ok: false; code?: string; message: string }> {
  const response = await fetch(`/api/portal-auth${path}`, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (response.ok) return { ok: true };
  const failure = await response.json().catch(() => null) as { code?: unknown; message?: unknown } | null;
  const code = typeof failure?.code === 'string' ? failure.code : response.status === 429 ? 'TOO_MANY_REQUESTS' : undefined;
  return { ok: false, code, message: authErrorMessage(code) };
}

const errorText = (cause: unknown) => cause instanceof Error && !(cause instanceof TypeError) ? cause.message : offline;

function Terms({ inputRef, checked, onChange }: { inputRef?: React.Ref<HTMLInputElement>; checked?: boolean; onChange?: (checked: boolean) => void }) {
  return <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-relaxed">
    <input ref={inputRef} name="acceptTerms" type="checkbox" className="mt-1 size-4 shrink-0 accent-foreground" checked={checked} onChange={onChange ? event => onChange(event.target.checked) : undefined} />
    <span>Aceito os <Link href="/termos-de-uso" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">Termos de uso<span className="sr-only"> (abre em nova aba)</span></Link> e a <Link href="/politica-privacidade" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">Política de privacidade<span className="sr-only"> (abre em nova aba)</span></Link>.</span>
  </label>;
}

export function PortalAuthForm(props: Props) {
  return props.mode === 'sign-in' ? <SignIn {...props} /> : <Invite {...props} />;
}

type Step = 'email' | 'code' | 'password';

/**
 * The client's sign-in: the e-mail, then a 6-digit code sent to it. A password is the second path,
 * for whoever created one. A first entry (an invited address with no account yet) asks for the
 * Terms when the server says so, with the same code. After it, `next` or the invitation.
 */
function SignIn({ invite, email: initialEmail, next, officeName }: Extract<Props, { mode: 'sign-in' }>) {
  const router = useRouter();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState(initialEmail ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [needsTerms, setNeedsTerms] = useState(false);
  const [terms, setTerms] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const codeRef = useRef<HTMLInputElement>(null);
  const termsRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const address = email.trim().toLowerCase();

  useEffect(() => {
    if (step !== 'code' || resendAt <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [step, resendAt]);
  useEffect(() => { if (step === 'code') codeRef.current?.focus(); else if (step === 'password') passwordRef.current?.focus(); }, [step]);
  useEffect(() => { if (needsTerms) termsRef.current?.focus(); }, [needsTerms]);

  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));

  async function done() {
    // Signed in from an invitation: accept it here, so the person lands in the portal in one go.
    if (invite) {
      try { await portalCall(`/api/client-portal/invitations/${encodeURIComponent(invite)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); }
      catch { router.replace(`/client/invite/${encodeURIComponent(invite)}`); router.refresh(); return; }
      router.replace('/client'); router.refresh(); return;
    }
    router.replace(next ?? '/client'); router.refresh();
  }

  async function sendCode() {
    if (pending) return;
    setPending(true); setError(''); setNotice('');
    try {
      const result = await portalAuthPost('/email-otp/send-verification-otp', { email: address, type: 'sign-in' });
      if (!result.ok) {
        if (result.code === 'EMAIL_DELIVERY_UNAVAILABLE') {
          setStep('password');
          setError('O envio de código por e-mail está desligado. Entre com a sua senha ou peça ao escritório um novo link de convite.');
          return;
        }
        setError(result.message); return;
      }
      setCode(''); setResendAt(Date.now() + RESEND_SECONDS * 1000); setNow(Date.now());
      if (step === 'code') { setNotice('Enviamos um novo código.'); codeRef.current?.focus(); }
      setStep('code');
    } catch { setError(offline); }
    finally { setPending(false); }
  }

  async function signInWithCode(otp: string) {
    if (pending) return;
    if (needsTerms && !terms) { setError('Para o primeiro acesso, aceite os Termos de uso e a Política de privacidade.'); termsRef.current?.focus(); return; }
    setPending(true); setError(''); setNotice('');
    let signedIn = false;
    try {
      const result = await portalAuthPost('/sign-in/email-otp', { email: address, otp, ...(needsTerms ? { acceptedLegalVersion: LEGAL_VERSION } : {}) });
      if (result.ok) { signedIn = true; await done(); return; }
      if (result.code === 'LEGAL_ACCEPTANCE_REQUIRED') { setNeedsTerms(true); setError('É o seu primeiro acesso. Aceite os Termos para entrar com o mesmo código.'); return; }
      if (result.code === 'OTP_EXPIRED' || result.code === 'TOO_MANY_ATTEMPTS') { setCode(''); setResendAt(0); }
      setError(result.message);
      codeRef.current?.focus(); codeRef.current?.select();
    } catch { setError(offline); }
    finally { if (!signedIn) setPending(false); }
  }

  async function signInWithPassword() {
    if (pending) return;
    setPending(true); setError(''); setNotice('');
    let signedIn = false;
    try {
      const result = await portalAuthClient.signIn.email({ email: address, password });
      if (result.error) { setError(authErrorMessage(result.error.code)); passwordRef.current?.focus(); return; }
      signedIn = true; await done();
    } catch (cause) { setError(errorText(cause)); }
    finally { if (!signedIn) setPending(false); }
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 'email') void sendCode();
    else if (step === 'code') { if (code.length === 6) void signInWithCode(code); else { setError('Digite os 6 números do código.'); codeRef.current?.focus(); } }
    else void signInWithPassword();
  }

  function changeStep(next: Step) { setStep(next); setError(''); setNotice(''); setCode(''); setPassword(''); setNeedsTerms(false); setTerms(false); }

  const title = step === 'code' ? 'Digite o código' : step === 'password' ? 'Entre com senha' : 'Entre no portal';
  const subtitle = step === 'code'
    ? <span className="break-words">Se este e-mail tiver acesso ao portal, enviamos 6 números para {address}. O código vale por 10 minutos.</span>
    : invite && officeName ? <span className="break-words">Entre para aceitar o convite de {officeName}.</span>
    : 'Documentos, assinaturas, mensagens e pendências com o seu escritório.';
  const footer = step === 'code'
    ? <button type="button" className={cn(linkClass, 'self-start')} onClick={() => changeStep('email')}>Usar outro e-mail</button>
    : step === 'password'
      ? <div className="flex flex-wrap gap-x-6"><button type="button" className={linkClass} onClick={() => changeStep('email')}>Entrar com código</button><Link className={linkClass} href="/client/recover-password">Esqueci minha senha</Link></div>
      : null;

  return <AuthShell title={title} subtitle={subtitle} footer={footer}>
    <form onSubmit={submit} className="grid gap-5" noValidate={step === 'code'}>
      <fieldset disabled={pending} className="grid min-w-0 gap-4">
        {step !== 'code' && <Field label="E-mail">{id => <Input id={id} className={fieldClass} name="email" type="email" required maxLength={254} autoComplete="email" autoFocus={step === 'email' && !initialEmail} value={email} onChange={event => setEmail(event.target.value)} />}</Field>}
        {step === 'code' && <Field label="Código">{id => <Input ref={codeRef} id={id} className={cn(fieldClass, 'font-mono tracking-[0.3em] md:text-[17px] text-[17px]')} name="code"
          inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required aria-invalid={error ? true : undefined} value={code}
          onChange={event => {
            // Pasting "123 456" or "123-456" keeps the digits; a maxLength here would cut the paste before this runs.
            const digits = event.target.value.replace(/\D/g, '').slice(0, 6);
            setCode(digits);
            if (digits.length === 6 && !needsTerms && !pending) void signInWithCode(digits);
          }} />}</Field>}
        {step === 'password' && <Field label="Senha">{id => <Input ref={passwordRef} id={id} className={fieldClass} name="password" type="password" required maxLength={128} autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} />}</Field>}
        {step === 'code' && needsTerms && <Terms inputRef={termsRef} checked={terms} onChange={setTerms} />}
        <Button type="submit" size="lg" className="mt-1 w-full text-[15px]">{pending ? 'Aguarde…' : step === 'email' ? 'Enviar código' : 'Entrar'}</Button>
        {step === 'email' && <Button type="button" variant="ghost" size="lg" className="-mt-2 w-full text-[15px]" onClick={() => changeStep('password')}>Entrar com senha</Button>}
        {step === 'code' && <Button type="button" variant="ghost" size="lg" className="-mt-2 w-full text-[15px] tabular-nums" disabled={wait > 0} onClick={() => void sendCode()}>
          {wait > 0 ? `Reenviar em ${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, '0')}` : 'Reenviar código'}
        </Button>}
      </fieldset>
    </form>
    {step === 'code' && !error && <p className="mt-4 text-[13.5px] leading-relaxed text-muted-foreground">Não chegou em um minuto? Confira o spam.</p>}
    <div className="mt-4 grid gap-2"><Failure message={error} />{notice && <p role="status" className="text-[13.5px]">{notice}</p>}</div>
  </AuthShell>;
}

/**
 * The invitation: the office and the client, the name and the Terms, and "Entrar no portal",
 * which accepts it and opens a session at once. A password is optional. Signed in to the portal
 * with another address, the one button signs out and reloads the invitation.
 */
function Invite({ token, email, officeName, clientName, signedInEmail }: Extract<Props, { mode: 'invite' }>) {
  const router = useRouter();
  const [name, setName] = useState(clientName);
  const [withPassword, setWithPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [terms, setTerms] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const termsRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const mismatch = !!signedInEmail && signedInEmail.toLowerCase() !== email.toLowerCase();

  useEffect(() => { if (withPassword) passwordRef.current?.focus(); }, [withPassword]);

  async function accept(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (pending) return;
    if (!signedInEmail) {
      if (withPassword && password !== confirm) { setError('As senhas precisam ser iguais.'); return; }
      if (!terms) { setError('Para entrar, aceite os Termos de uso e a Política de privacidade.'); termsRef.current?.focus(); return; }
    }
    setPending(true); setError('');
    let accepted = false;
    try {
      const body = signedInEmail ? {} : { name: name.trim(), acceptedLegalVersion: LEGAL_VERSION, ...(withPassword ? { password } : {}) };
      await portalCall(`/api/client-portal/invitations/${encodeURIComponent(token)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      accepted = true;
      router.replace('/client'); router.refresh();
    } catch (cause) { setError(errorText(cause)); }
    finally { if (!accepted) setPending(false); }
  }

  async function switchAccount() {
    if (pending) return;
    setPending(true); setError('');
    try {
      const result = await portalAuthClient.signOut();
      if (result.error) { setError('Não foi possível sair. Tente novamente.'); setPending(false); return; }
      // A full reload, so the invitation reads the session afresh (and sends an existing account to sign in).
      window.location.reload();
    } catch { setError('Não foi possível sair. Tente novamente.'); setPending(false); }
  }

  const subtitle = <span className="break-words">Documentos, assinaturas, mensagens e pendências de {clientName} em um só lugar. O acesso é pelo e-mail {email}.</span>;
  const footer = !signedInEmail ? <Link className={cn(linkClass, 'self-start')} href={`/client/sign-in?invite=${encodeURIComponent(token)}`}>Já tenho acesso</Link> : undefined;

  return <AuthShell title={<>Seu portal com <span className="break-words">{officeName}</span></>} subtitle={subtitle} footer={footer}>
    {mismatch ? <div className="grid gap-5">
      <p className="text-[15px] leading-relaxed break-words">Este convite é para <strong className="font-medium">{email}</strong>. Você está no portal como {signedInEmail}.</p>
      <Button type="button" size="lg" className="h-auto min-h-11 w-full py-2.5 text-[15px] whitespace-normal" disabled={pending} onClick={() => void switchAccount()}>
        {pending ? 'Saindo…' : <span className="min-w-0 break-all">Sair e continuar como {email}</span>}
      </Button>
    </div> : <form onSubmit={accept} className="grid gap-5" noValidate>
      <fieldset disabled={pending} className="grid min-w-0 gap-4">
        {signedInEmail
          ? <p className="text-[15px] leading-relaxed break-words">Você está no portal como {signedInEmail}.</p>
          : <>
            <Field label="Seu nome">{id => <Input id={id} className={fieldClass} name="name" required minLength={2} maxLength={120} autoComplete="name" value={name} onChange={event => setName(event.target.value)} />}</Field>
            {withPassword && <>
              <Field label="Senha (8 ou mais caracteres)">{id => <Input ref={passwordRef} id={id} className={fieldClass} name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} />}</Field>
              <Field label="Repita a senha">{id => <Input id={id} className={fieldClass} type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={confirm} onChange={event => setConfirm(event.target.value)} />}</Field>
            </>}
            <Terms inputRef={termsRef} checked={terms} onChange={setTerms} />
          </>}
        <Button type="submit" size="lg" className="mt-1 w-full text-[15px]">{pending ? 'Aguarde…' : 'Entrar no portal'}</Button>
        {!signedInEmail && <Button type="button" variant="ghost" size="lg" className="-mt-2 w-full text-[15px]" aria-expanded={withPassword}
          onClick={() => { setWithPassword(value => !value); setPassword(''); setConfirm(''); setError(''); }}>
          {withPassword ? 'Entrar sem senha' : 'Prefiro criar uma senha'}
        </Button>}
      </fieldset>
      {!signedInEmail && <p className="text-[13.5px] leading-relaxed text-muted-foreground">{withPassword ? 'Com senha, você entra sem esperar o código.' : 'Nas próximas vezes, você entra com um código enviado a este e-mail.'}</p>}
    </form>}
    <div className="mt-4"><Failure message={error} /></div>
  </AuthShell>;
}

/** Leaves the portal: every portal session of the account ends, and an office session elsewhere stays. */
export function PortalSignOut({ className, variant = 'ghost', label = 'Sair' }: { className?: string; variant?: 'ghost' | 'outline'; label?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  return <div className="flex items-center gap-3"><Button className={cn('min-h-11', className)} variant={variant} disabled={pending} onClick={() => {
    setPending(true); setError('');
    void portalAuthClient.signOut().then(result => { if (result.error) { setError('Não foi possível sair. Tente novamente.'); return; } router.replace('/client/sign-in'); router.refresh(); })
      .catch(() => setError('Não foi possível sair. Tente novamente.')).finally(() => setPending(false));
  }}>{pending ? 'Saindo…' : label}</Button><Failure message={error} /></div>;
}
