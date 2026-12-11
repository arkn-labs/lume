'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { portalProposalDto, type PortalProposal, type PortalProposalSummary } from '@/lib/honorarios/negotiation-contracts';
import { proposalDay, proposalMoney } from '@/lib/honorarios/quote-document';
import { parseAmount } from '@/components/honorarios/editor';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Failure, Field } from '@/components/honorarios/fields';
import { CheckCircleIcon, DownloadSimpleIcon } from '@/components/ui/icons';
import { Verdict, VerdictSubject, breakable } from '@/components/sign/sign-outcome';
import { cn } from '@/lib/utils';
import { dateTime, dueLabel, itemTitle, portalGet, portalPost, toneClass, useAction, type Tone } from './client';

/*
 * A fee proposal the office sent, read in the portal: what is hired, how much and how it is paid,
 * until when it is valid, and the office's notes for the client. The client accepts it (typed name
 * and "li e concordo", recorded with the version, its hash, the address and the browser), answers
 * with counterpoints (a message, and optionally another total or other payment conditions) or
 * declines it. The conversation about it follows under the proposal, oldest first.
 */

type Mode = 'read' | 'answer' | 'decline';

/** Where the proposal stands, in the client's words and its color. */
export function proposalLine(state: PortalProposalSummary['state'], validUntil: string | null): { text: string; tone: Tone } {
  switch (state) {
    case 'sent': {
      if (!validUntil) return { text: 'Para ler e responder', tone: 'pending' };
      // Waiting on the client is amber, as a signature is; the date in words follows `dueLabel`.
      const due = dueLabel(validUntil, 'Até');
      if (due.late) return { text: `Venceu em ${proposalDay(validUntil)}`, tone: 'late' };
      return { text: due.text === 'Vence hoje' ? 'Válida até hoje' : `Válida ${due.text.charAt(0).toLowerCase()}${due.text.slice(1)}`, tone: 'pending' };
    }
    case 'negotiating': return { text: 'Você respondeu. Aguardando o escritório', tone: 'quiet' };
    case 'accepted': return { text: 'Aceita', tone: 'done' };
    case 'declined': return { text: 'Recusada por você', tone: 'quiet' };
    case 'expired': return { text: validUntil ? `Venceu em ${proposalDay(validUntil)}` : 'Venceu', tone: 'late' };
    case 'withdrawn': return { text: 'Retirada pelo escritório', tone: 'quiet' };
    default: return { text: '', tone: 'quiet' };
  }
}

const fact = 'grid gap-1 border-b border-line py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-6';
const subheading = 'text-[17px] font-normal tracking-[-0.01em]';

export function ProposalView({ base, summary, officeName, reload, headingRef }: {
  base: string; summary: PortalProposalSummary; officeName: string; reload: () => void; headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const url = `${base}/proposals/${encodeURIComponent(summary.id)}`;
  const [proposal, setProposal] = useState<PortalProposal | null>(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<Mode>('read');
  const [done, setDone] = useState('');
  const doneHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void portalGet(url, portalProposalDto, controller.signal).then(setProposal)
      .catch(cause => { if (!controller.signal.aborted) setLoadError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Não foi possível abrir a proposta.'); });
    return () => controller.abort();
  }, [url, attempt]);
  useEffect(() => { if (done === 'accepted') doneHeading.current?.focus(); }, [done]);

  /** Every answer returns the proposal as it now stands; the lists behind it reload too. */
  const after = useCallback((next: unknown, what: string) => {
    setProposal(portalProposalDto.parse(next)); setMode('read'); setDone(what); reload();
  }, [reload]);

  const title = proposal?.content?.title ?? summary.title;
  const line = proposalLine(proposal?.state ?? summary.state, proposal?.validUntil ?? summary.validUntil);
  const header = <header className="grid gap-2">
    <h2 id={`proposal-${summary.id}`} ref={headingRef} tabIndex={-1} className={cn(itemTitle, title.length > 36 && 'text-[22px] md:text-[24px]')}>{breakable(title)}</h2>
    <p className={cn('text-[13.5px]', toneClass[line.tone])}>{line.text}</p>
  </header>;

  if (loadError) return <article className="grid min-w-0 gap-6" aria-labelledby={`proposal-${summary.id}`}>
    {header}
    <div role="alert" className="grid justify-items-start gap-3">
      <p className="text-[15px] text-destructive">{loadError}</p>
      <Button variant="outline" onClick={() => { setLoadError(''); setAttempt(value => value + 1); }}>Tentar novamente</Button>
    </div>
  </article>;
  if (!proposal) return <article className="grid min-w-0 gap-6" aria-labelledby={`proposal-${summary.id}`}>
    {header}
    <div role="status" className="grid gap-4"><span className="sr-only">Abrindo a proposta…</span>
      <div aria-hidden="true" className="h-9 w-48 rounded-md bg-muted" />
      <div aria-hidden="true" className="grid gap-2">{[0, 1, 2].map(index => <div key={index} className="h-4 rounded-md bg-muted" style={{ width: `${90 - index * 18}%` }} />)}</div>
    </div>
  </article>;

  if (done === 'accepted' && proposal.acceptance) return <div className="grid min-w-0 gap-8">
    <Verdict tone="success" icon={CheckCircleIcon} filled title="Proposta aceita" headingRef={doneHeading}>
      <VerdictSubject>{title}</VerdictSubject>
    </Verdict>
    <div className="grid min-w-0 gap-6 md:pl-11">
      <Accepted proposal={proposal} />
      <p className="max-w-[60ch] text-[14px] leading-relaxed text-muted-foreground">{officeName || 'O escritório'} já foi avisado e combina com você os próximos passos.</p>
    </div>
  </div>;

  const content = proposal.content;
  return <article className="grid min-w-0 gap-8" aria-labelledby={`proposal-${summary.id}`}>
    {header}
    {done && done !== 'accepted' && <p role="status" className="-mt-4 text-[14px] text-success-ink">{done === 'answered' ? 'Resposta enviada. O escritório foi avisado.' : 'Você recusou a proposta. O escritório foi avisado.'}</p>}
    {!content ? <p className="max-w-[60ch] text-[15px] leading-relaxed text-muted-foreground">O escritório retirou esta proposta. A conversa sobre ela continua abaixo.</p> : <>
      <Totals proposal={proposal} />
      <section aria-labelledby={`scope-${proposal.id}`} className="grid gap-2">
        <h3 id={`scope-${proposal.id}`} className={subheading}>O que está incluído</h3>
        <p className="max-w-[62ch] break-words whitespace-pre-wrap text-[15px] leading-relaxed">{content.scope}</p>
      </section>
      <section aria-labelledby={`fees-${proposal.id}`} className="grid gap-2">
        <h3 id={`fees-${proposal.id}`} className={subheading}>Honorários</h3>
        <dl className="grid border-t border-line text-[15px]">
          {content.components.map((item, index) => <div key={index} className={fact}>
            <dt className="grid min-w-0 gap-0.5">
              <span className="font-medium [overflow-wrap:anywhere]">{item.label}</span>
              <span className="text-[13.5px] text-muted-foreground">{item.method}. {item.due === 'success' ? 'Devido no êxito' : 'Devido na contratação'}{item.condition ? `: ${item.condition}` : '.'}</span>
            </dt>
            <dd className="tabular-nums sm:text-right">{proposalMoney(item.totalCents)}{item.due === 'success' && <span className="ml-1 text-[13px] text-muted-foreground">estimados</span>}</dd>
          </div>)}
        </dl>
      </section>
      <section aria-labelledby={`pay-${proposal.id}`} className="grid gap-2">
        <h3 id={`pay-${proposal.id}`} className={subheading}>Como será pago</h3>
        <p className="max-w-[62ch] break-words whitespace-pre-wrap text-[15px] leading-relaxed">{content.paymentTerms}</p>
      </section>
      {content.notes && <section aria-labelledby={`notes-${proposal.id}`} className="grid gap-2">
        <h3 id={`notes-${proposal.id}`} className={subheading}>Observações do escritório</h3>
        <p className="max-w-[62ch] break-words whitespace-pre-wrap text-[15px] leading-relaxed">{content.notes}</p>
      </section>}
      <div className="grid justify-items-start gap-2">
        {content.reference && <p className="max-w-[62ch] text-[13px] text-muted-foreground">{content.reference}</p>}
        {proposal.pdfUrl && <Button asChild variant="outline"><a href={proposal.pdfUrl}><DownloadSimpleIcon aria-hidden="true" className="size-4" />Baixar a proposta em PDF</a></Button>}
      </div>
    </>}
    {proposal.acceptance && <Accepted proposal={proposal} />}
    <Conversation proposal={proposal} officeName={officeName} />
    {(proposal.actions.accept || proposal.actions.answer || proposal.actions.decline) && <section aria-label="Sua resposta" className="grid gap-5 border-t border-border pt-6">
      {mode === 'answer' ? <AnswerForm url={url} total={content?.totalCents ?? null} cancel={() => setMode('read')} done={next => after(next, 'answered')} />
        : mode === 'decline' ? <DeclineForm url={url} cancel={() => setMode('read')} done={next => after(next, 'declined')} />
        : <>
          {proposal.actions.accept ? <AcceptForm url={url} proposal={proposal} done={next => after(next, 'accepted')} />
            : proposal.state === 'expired' && <p className="max-w-[60ch] text-[15px] leading-relaxed">Esta proposta não pode mais ser aceita. Escreva ao escritório para pedir uma nova versão.</p>}
          <div className="flex flex-wrap gap-2">
            {proposal.actions.answer && <Button variant={proposal.actions.accept ? 'outline' : 'default'} onClick={() => setMode('answer')}>Responder com meus pontos</Button>}
            {proposal.actions.decline && <Button variant="outline" onClick={() => setMode('decline')}>Recusar a proposta</Button>}
          </div>
        </>}
    </section>}
  </article>;
}

/** The amount, the leading fact: the total, and its parts when there is a part on success. */
function Totals({ proposal }: { proposal: PortalProposal }) {
  const content = proposal.content!;
  const both = content.contractedCents > 0 && content.contingentCents > 0;
  return <div className="grid gap-3">
    <div className="grid gap-1">
      <p className="text-[13px] text-muted-foreground">{content.contingentCents > 0 ? 'Total estimado' : 'Total'}</p>
      <p className="text-[36px] leading-none tracking-[-0.02em] tabular-nums">{proposalMoney(content.totalCents)}</p>
    </div>
    {both && <p className="text-[14px] text-muted-foreground tabular-nums">{proposalMoney(content.contractedCents)} na contratação e {proposalMoney(content.contingentCents)} estimados no êxito.</p>}
    <p className="text-[14px] text-muted-foreground">
      Versão {proposal.version}, enviada em {new Date(proposal.sentAt).toLocaleDateString('pt-BR')}{content.caseName ? `, para o caso ${content.caseName}` : ''}.
      {content.validUntil ? ` Válida até ${proposalDay(content.validUntil)}.` : ''}
    </p>
  </div>;
}

/** The record of the acceptance, as the client can read it again. */
function Accepted({ proposal }: { proposal: PortalProposal }) {
  const acceptance = proposal.acceptance!;
  const row = 'grid gap-1 border-b border-line py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-6';
  return <dl className="grid border-t border-line text-[15px]" aria-label="Registro do aceite">
    <div className={row}><dt className="text-[14px] text-muted-foreground">Aceita por</dt><dd className="min-w-0 break-words">{acceptance.signerName}</dd></div>
    <div className={row}><dt className="text-[14px] text-muted-foreground">Quando</dt><dd className="tabular-nums">{dateTime(acceptance.acceptedAt)}</dd></div>
    <div className={row}><dt className="text-[14px] text-muted-foreground">Versão</dt><dd className="tabular-nums">{acceptance.version}</dd></div>
    <div className={row}><dt className="text-[14px] text-muted-foreground">Também guardado</dt><dd>Seu IP, o navegador e o SHA-256 desta versão</dd></div>
  </dl>;
}

/** Each step, oldest first: the versions sent, the messages of each side, the answer that closed it. */
function Conversation({ proposal, officeName }: { proposal: PortalProposal; officeName: string }) {
  const office = officeName || 'Escritório';
  const say = (event: PortalProposal['events'][number]) => {
    switch (event.kind) {
      case 'sent': return `${office} enviou a versão ${event.version}`;
      case 'office_message': return office;
      case 'withdrawn': return `${office} retirou a proposta`;
      case 'client_message': return 'Você';
      case 'accepted': return `Você aceitou a versão ${event.version}`;
      case 'declined': return 'Você recusou a proposta';
    }
  };
  return <section aria-labelledby={`talk-${proposal.id}`} className="grid gap-4">
    <h3 id={`talk-${proposal.id}`} className={subheading}>Conversa sobre a proposta</h3>
    <ol className="grid gap-4">
      {proposal.events.map((event, index) => {
        const mine = event.author === 'client';
        return <li key={index} className={cn('grid max-w-[62ch] gap-1.5', mine && 'justify-self-end')}>
          <p className={cn('text-[13px] text-muted-foreground', mine && 'text-right')}>{say(event)}, <span className="tabular-nums">{dateTime(event.at)}</span></p>
          {(event.body || event.proposedTotalCents || event.proposedPaymentTerms) && <div className={cn('grid gap-2 text-[15px] leading-relaxed', mine && 'rounded-[20px] bg-muted px-4 py-3')}>
            {event.body && <p className="break-words whitespace-pre-wrap">{event.body}</p>}
            {event.proposedTotalCents && <p><span className="text-muted-foreground">Total proposto: </span><span className="tabular-nums">{proposalMoney(event.proposedTotalCents)}</span></p>}
            {event.proposedPaymentTerms && <p className="break-words whitespace-pre-wrap"><span className="text-muted-foreground">Condições propostas: </span>{event.proposedPaymentTerms}</p>}
          </div>}
        </li>;
      })}
    </ol>
  </section>;
}

function AcceptForm({ url, proposal, done }: { url: string; proposal: PortalProposal; done: (next: unknown) => void }) {
  const [name, setName] = useState('');
  const [agree, setAgree] = useState(false);
  const action = useAction();
  const key = useRef(crypto.randomUUID());
  const words = name.trim().split(/\s+/).filter(Boolean).length;
  async function accept(event: React.FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      done(await portalPost(url, { action: 'accept', version: proposal.version, contentSha256: proposal.contentSha256, fullName: name, accept: agree, idempotencyKey: key.current }));
    });
  }
  return <form onSubmit={event => void accept(event)} className="grid max-w-xl min-w-0 gap-5" noValidate>
    <fieldset className="grid min-w-0 gap-5" disabled={action.pending}>
      <legend className={cn(subheading, 'mb-1')}>Aceitar a proposta</legend>
      <Field label="Seu nome completo">{id => <Input id={id} className="text-[16px]" autoComplete="name" autoCapitalize="words" required minLength={5} maxLength={160} value={name} onChange={event => setName(event.target.value)} />}</Field>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[14px] leading-relaxed">
        <input type="checkbox" className="mt-1 size-5 shrink-0 accent-foreground" checked={agree} onChange={event => setAgree(event.target.checked)} />
        <span><strong className="font-medium">Li e concordo.</strong> {proposal.acceptanceText}</span>
      </label>
      <Button type="submit" size="lg" className="w-full sm:w-fit" disabled={words < 2 || !agree}>{action.pending ? 'Aceitando…' : 'Aceitar a proposta'}</Button>
      {words < 2 && name.trim() && <p className="text-[13px] text-muted-foreground">Digite nome e sobrenome.</p>}
      <p className="text-[12.5px] leading-relaxed text-muted-foreground">Fica registrado: data e hora, IP, navegador, a versão e o SHA-256 da proposta. Aceite eletrônico simples, sem certificado ICP-Brasil.</p>
    </fieldset>
    <Failure message={action.error} />
  </form>;
}

function AnswerForm({ url, total, cancel, done }: { url: string; total: number | null; cancel: () => void; done: (next: unknown) => void }) {
  const [body, setBody] = useState('');
  const [amount, setAmount] = useState('');
  const [terms, setTerms] = useState('');
  const [amountError, setAmountError] = useState('');
  const action = useAction();
  const key = useRef<{ fingerprint: string; key: string } | null>(null);
  const first = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  async function send(event: React.FormEvent) {
    event.preventDefault();
    const cents = amount.trim() ? parseAmount(amount) : null;
    if (amount.trim() && cents === null) { setAmountError('Digite o valor como 12.000,00.'); return; }
    setAmountError('');
    const payload = { action: 'answer', body, ...(cents ? { proposedTotalCents: cents } : {}), ...(terms.trim() ? { proposedPaymentTerms: terms.trim() } : {}) };
    const fingerprint = JSON.stringify(payload);
    if (key.current?.fingerprint !== fingerprint) key.current = { fingerprint, key: crypto.randomUUID() };
    const idempotencyKey = key.current.key;
    await action.run(async () => { done(await portalPost(url, { ...payload, idempotencyKey })); });
  }
  return <form onSubmit={event => void send(event)} className="grid max-w-xl min-w-0 gap-5" noValidate>
    <fieldset className="grid min-w-0 gap-5" disabled={action.pending}>
      <legend className={cn(subheading, 'mb-1')}>Responder com seus pontos</legend>
      <Field label="O que você quer ajustar ou perguntar">{id => <Textarea ref={first} id={id} className="min-h-32 text-[16px]" required maxLength={4000} value={body} onChange={event => setBody(event.target.value)} />}</Field>
      <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <Field label="Outro valor total (opcional)">{id => <Input id={id} inputMode="decimal" className="text-[16px]" placeholder={total ? proposalMoney(total).replace('R$ ', '') : undefined} aria-invalid={amountError ? true : undefined}
          aria-describedby={amountError ? `${id}-error` : undefined} value={amount} onChange={event => setAmount(event.target.value)} />}</Field>
        <Field label="Outras condições de pagamento (opcional)">{id => <Input id={id} className="text-[16px]" maxLength={2000} value={terms} onChange={event => setTerms(event.target.value)} />}</Field>
      </div>
      {amountError && <p className="-mt-3 text-xs text-destructive">{amountError}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!body.trim()}>{action.pending ? 'Enviando…' : 'Enviar resposta'}</Button>
        <Button type="button" variant="ghost" onClick={cancel}>Cancelar</Button>
      </div>
    </fieldset>
    <Failure message={action.error} />
  </form>;
}

function DeclineForm({ url, cancel, done }: { url: string; cancel: () => void; done: (next: unknown) => void }) {
  const [reason, setReason] = useState('');
  const action = useAction();
  const key = useRef(crypto.randomUUID());
  const first = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  async function decline(event: React.FormEvent) {
    event.preventDefault();
    await action.run(async () => { done(await portalPost(url, { action: 'decline', ...(reason.trim() ? { reason: reason.trim() } : {}), idempotencyKey: key.current })); });
  }
  return <form onSubmit={event => void decline(event)} className="grid max-w-xl min-w-0 gap-5" noValidate>
    <fieldset className="grid min-w-0 gap-5" disabled={action.pending}>
      <legend className={cn(subheading, 'mb-1')}>Recusar a proposta</legend>
      <p className="text-[14px] leading-relaxed text-muted-foreground">A negociação desta proposta termina. O escritório pode enviar outra proposta depois.</p>
      <Field label="Motivo (opcional)">{id => <Textarea ref={first} id={id} className="min-h-24 text-[16px]" maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} />}</Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive">{action.pending ? 'Recusando…' : 'Recusar a proposta'}</Button>
        <Button type="button" variant="ghost" onClick={cancel}>Cancelar</Button>
      </div>
    </fieldset>
    <Failure message={action.error} />
  </form>;
}
