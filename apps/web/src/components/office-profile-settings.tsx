'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircleIcon, CircleNotchIcon, UploadSimpleIcon } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { InlineError, SettingsSection, errorMessage } from '@/components/agent-settings-parts';
import {
  legalAreaLabels,
  legalAreas,
  officeLogoMaxBytes,
  WRITING_TONES,
  writingToneMeta,
  type LegalArea,
  type OfficeProfileCard,
  type WritingTone,
} from '@/lib/office-profile-contract';
import type { StyleExtractionJobView } from '@/lib/style-extraction';

const docStatusLabels: Record<StyleExtractionJobView['status'], string> = {
  queued: 'Aguardando os documentos',
  running: 'Analisando…',
  completed: 'Concluída',
  failed: 'Falhou',
};

const gmailStatusLabels: Record<StyleExtractionJobView['status'], string> = {
  queued: 'Na fila',
  running: 'Analisando…',
  completed: 'Concluída',
  failed: 'Falhou',
};

const statusTone: Record<StyleExtractionJobView['status'], string> = {
  queued: 'text-brand-ink',
  running: 'text-brand-ink',
  completed: 'text-success-ink',
  failed: 'text-destructive',
};

export function OfficeProfileSettings({
  initialProfile,
  initialJobs,
  gmailConnected,
}: {
  initialProfile: OfficeProfileCard;
  initialJobs: StyleExtractionJobView[];
  gmailConnected: boolean;
}) {
  const [profile, setProfile] = useState(initialProfile);
  const [jobs, setJobs] = useState(initialJobs);
  const [officeName, setOfficeName] = useState(initialProfile.officeName);
  const [selectedAreas, setSelectedAreas] = useState<LegalArea[]>(initialProfile.legalAreas);
  const [writingTone, setWritingTone] = useState<'' | WritingTone>(initialProfile.writingTone);
  const [practiceSummary, setPracticeSummary] = useState(initialProfile.practiceSummary);
  const [societyRegistration, setSocietyRegistration] = useState(initialProfile.societyRegistration);
  const [address, setAddress] = useState(initialProfile.address);
  const [phone, setPhone] = useState(initialProfile.phone);
  const [email, setEmail] = useState(initialProfile.email);
  const [website, setWebsite] = useState(initialProfile.website);
  const [footerText, setFooterText] = useState(initialProfile.footerText);
  const [busy, setBusy] = useState<'' | 'save' | 'logo' | 'gmail' | 'docs'>('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const logoRef = useRef<HTMLInputElement>(null);

  function toggleArea(area: LegalArea) {
    setSelectedAreas(prev => (prev.includes(area) ? prev.filter(item => item !== area) : [...prev, area]));
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    setBusy('save');
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/office/profile', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          officeName,
          legalAreas: selectedAreas,
          writingTone,
          practiceSummary,
          societyRegistration,
          address,
          phone,
          email,
          website,
          footerText,
        }),
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'Não foi possível salvar os dados do escritório.'));
      const { officeProfile } = await res.json() as { officeProfile: OfficeProfileCard };
      setProfile(officeProfile);
      setNotice('Dados do escritório salvos.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar os dados do escritório.');
    } finally {
      setBusy('');
    }
  }

  async function uploadLogo(file: File) {
    if (file.size > officeLogoMaxBytes) {
      setError('A logo precisa ter até 512 KB (PNG, JPEG ou WebP).');
      return;
    }
    setBusy('logo');
    setError('');
    setNotice('');
    try {
      const form = new FormData();
      form.set('file', file);
      const res = await fetch('/api/office/logo', { method: 'PUT', body: form, cache: 'no-store' });
      if (!res.ok) throw new Error(await errorMessage(res, 'Não foi possível enviar a logo.'));
      const { officeProfile } = await res.json() as { officeProfile: OfficeProfileCard };
      setProfile(officeProfile);
      setNotice('Logo atualizada.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível enviar a logo.');
    } finally {
      setBusy('');
      if (logoRef.current) logoRef.current.value = '';
    }
  }

  async function removeLogo() {
    setBusy('logo');
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/office/logo', { method: 'DELETE', cache: 'no-store' });
      if (!res.ok) throw new Error(await errorMessage(res, 'Não foi possível remover a logo.'));
      const { officeProfile } = await res.json() as { officeProfile: OfficeProfileCard };
      setProfile(officeProfile);
      setNotice('Logo removida.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível remover a logo.');
    } finally {
      setBusy('');
    }
  }

  async function analyzeGmailSent() {
    setBusy('gmail');
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/agent/style-extraction', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ kind: 'gmail_sent' }),
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'Não foi possível iniciar a análise dos e-mails enviados.'));
      const { job } = await res.json() as { job: StyleExtractionJobView };
      setJobs(prev => [job, ...prev.slice(0, 4)]);
      setNotice('Análise dos seus e-mails enviados iniciada em segundo plano. O guia aparecerá em Regras de escrita.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível iniciar a análise dos e-mails.');
    } finally {
      setBusy('');
    }
  }

  async function reanalyzeDocuments(documentIds: string[]) {
    setBusy('docs');
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/agent/style-extraction', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ kind: 'documents', documentIds }),
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'Não foi possível iniciar a reanálise das minutas.'));
      const { job } = await res.json() as { job: StyleExtractionJobView };
      setJobs(prev => [job, ...prev.filter(item => item.id !== job.id).slice(0, 9)]);
      setNotice('Reanálise de estilo dos modelos iniciada. O guia será atualizado em Regras de escrita.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível iniciar a reanálise das minutas.');
    } finally {
      setBusy('');
    }
  }

  const latestDocsJob = jobs.find(job => job.sourceKind === 'documents');
  const latestGmailJob = jobs.find(job => job.sourceKind === 'gmail_sent');
  const hasActiveJob =
    latestDocsJob?.status === 'queued' || latestDocsJob?.status === 'running'
    || latestGmailJob?.status === 'queued' || latestGmailJob?.status === 'running';

  useEffect(() => {
    if (!hasActiveJob) return;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch('/api/agent/style-extraction', { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const data = await res.json() as { jobs?: StyleExtractionJobView[] };
        if (!cancelled && Array.isArray(data.jobs)) setJobs(data.jobs);
      } catch {
        // Ignore transient polling failures; next interval retries.
      }
    }, 6_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [hasActiveJob]);

  return (
    <SettingsSection
      id="office-identity-heading"
      title="Perfil e identidade do escritório"
      description="Áreas de atuação, tom de redação, logo e dados institucionais usados automaticamente pela Justisia e nas exportações em PDF e Word."
      meter={<p className="text-[12.5px] text-muted-foreground">{profile.hasLogo ? 'Logo configurada' : 'Sem logo'}</p>}
    >
      <div className="flex flex-col gap-5">
        {/* Logo + live preview */}
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3.5">
          {profile.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.logoUrl} alt={`Logo de ${profile.officeName}`} className="size-11 shrink-0 rounded object-contain" />
          ) : (
            <div className="flex size-11 shrink-0 items-center justify-center rounded bg-muted text-xs font-medium text-muted-foreground">
              Logo
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{officeName || profile.officeName}</p>
            <p className="truncate text-[12.5px] text-muted-foreground">
              {[societyRegistration, phone, email].filter(Boolean).join(' · ') || 'Envie a logo para gerar cabeçalho timbrado em PDF e Word.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={logoRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              tabIndex={-1}
              onChange={e => { const f = e.target.files?.[0]; if (f) void uploadLogo(f); }}
            />
            <Button type="button" variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => logoRef.current?.click()}>
              {busy === 'logo' ? <CircleNotchIcon className="size-4 animate-spin" aria-hidden="true" /> : <UploadSimpleIcon className="size-4" aria-hidden="true" />}
              {profile.hasLogo ? 'Trocar logo' : 'Enviar logo'}
            </Button>
            {profile.hasLogo && (
              <Button type="button" variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => void removeLogo()}>
                Remover
              </Button>
            )}
          </div>
        </div>

        <form onSubmit={e => void saveProfile(e)} className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1">
              <label htmlFor="set-office-name" className="text-[13px] font-medium">Nome do escritório</label>
              <Input id="set-office-name" value={officeName} onChange={e => setOfficeName(e.target.value)} maxLength={160} />
            </div>
            <div className="grid gap-1">
              <label htmlFor="set-society" className="text-[13px] font-medium">Registro OAB / CNPJ</label>
              <Input id="set-society" value={societyRegistration} onChange={e => setSocietyRegistration(e.target.value)} maxLength={80} placeholder="Ex.: OAB/SP 12.345 · CNPJ 00.000.000/0001-00" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1">
              <label htmlFor="set-phone" className="text-[13px] font-medium">Telefone</label>
              <Input id="set-phone" value={phone} onChange={e => setPhone(e.target.value)} maxLength={40} placeholder="(11) 3333-4444" />
            </div>
            <div className="grid gap-1">
              <label htmlFor="set-email" className="text-[13px] font-medium">E-mail institucional</label>
              <Input id="set-email" type="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={160} placeholder="contato@escritorio.adv.br" />
            </div>
            <div className="grid gap-1">
              <label htmlFor="set-website" className="text-[13px] font-medium">Site</label>
              <Input id="set-website" value={website} onChange={e => setWebsite(e.target.value)} maxLength={160} placeholder="escritorio.adv.br" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1">
              <label htmlFor="set-address" className="text-[13px] font-medium">Endereço</label>
              <Input id="set-address" value={address} onChange={e => setAddress(e.target.value)} maxLength={240} placeholder="Av. Paulista, 1000 · São Paulo/SP" />
            </div>
            <div className="grid gap-1">
              <label htmlFor="set-footer" className="text-[13px] font-medium">Rodapé dos documentos</label>
              <Input id="set-footer" value={footerText} onChange={e => setFooterText(e.target.value)} maxLength={240} placeholder="Opcional; padrão usa o título do documento" />
            </div>
          </div>

          <div className="grid gap-2">
            <span className="text-[13px] font-medium">Áreas de atuação</span>
            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-border bg-pane p-2.5">
              {legalAreas.map(area => {
                const active = selectedAreas.includes(area);
                return (
                  <button
                    key={area}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleArea(area)}
                    className={`rounded-full px-2.5 py-1 text-[12.5px] transition-colors ${
                      active ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground hover:bg-selected'
                    }`}
                  >
                    {legalAreaLabels[area]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-2">
            <span className="text-[13px] font-medium">Tom de redação padrão</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {WRITING_TONES.map(tone => {
                const active = writingTone === tone;
                return (
                  <button
                    key={tone}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setWritingTone(active ? '' : tone)}
                    className={`flex flex-col items-start gap-0.5 rounded-xl border px-3 py-2 text-left transition-colors ${
                      active ? 'border-foreground bg-selected' : 'border-border bg-card hover:border-border-strong'
                    }`}
                  >
                    <span className="text-[13px] font-medium">{writingToneMeta[tone].label}</span>
                    <span className="text-[12px] text-muted-foreground">{writingToneMeta[tone].detail}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-1">
            <label htmlFor="set-summary" className="text-[13px] font-medium">Resumo da atuação</label>
            <Textarea id="set-summary" value={practiceSummary} onChange={e => setPracticeSummary(e.target.value)} maxLength={600} rows={2} />
          </div>

          <InlineError message={error} />
          {notice && <p role="status" className="text-[13px] text-success-ink">{notice}</p>}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={Boolean(busy)}>
              {busy === 'save' && <CircleNotchIcon className="size-4 animate-spin" aria-hidden="true" />}
              Salvar perfil do escritório
            </Button>
            {gmailConnected && (
              <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => void analyzeGmailSent()}>
                {busy === 'gmail' && <CircleNotchIcon className="size-4 animate-spin" aria-hidden="true" />}
                Analisar estilo dos e-mails enviados
              </Button>
            )}
          </div>
        </form>

        {(latestDocsJob || latestGmailJob) && (
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-pane px-3.5 py-2.5 text-[12.5px] text-muted-foreground">
            {latestDocsJob && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex min-w-0 flex-wrap items-center gap-1.5">
                  {latestDocsJob.status === 'completed' && <CheckCircleIcon className="size-3.5 shrink-0 text-success" aria-hidden="true" />}
                  {(latestDocsJob.status === 'queued' || latestDocsJob.status === 'running') && (
                    <CircleNotchIcon className="size-3.5 shrink-0 animate-spin text-brand-ink motion-reduce:animate-none" aria-hidden="true" />
                  )}
                  <span>Análise de estilo das minutas:</span>
                  <span className={`font-medium ${statusTone[latestDocsJob.status]}`}>
                    {docStatusLabels[latestDocsJob.status]}
                  </span>
                  {latestDocsJob.errorMessage ? ` — ${latestDocsJob.errorMessage}` : ''}
                </p>
                {latestDocsJob.sourceDocumentIds.length > 0
                  && (latestDocsJob.status === 'completed' || latestDocsJob.status === 'failed') && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={Boolean(busy)}
                    onClick={() => void reanalyzeDocuments(latestDocsJob.sourceDocumentIds)}
                  >
                    {busy === 'docs' && <CircleNotchIcon className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                    Reanalisar
                  </Button>
                )}
              </div>
            )}
            {latestGmailJob && (
              <p className="flex flex-wrap items-center gap-1.5">
                {latestGmailJob.status === 'completed' && <CheckCircleIcon className="size-3.5 shrink-0 text-success" aria-hidden="true" />}
                {(latestGmailJob.status === 'queued' || latestGmailJob.status === 'running') && (
                  <CircleNotchIcon className="size-3.5 shrink-0 animate-spin text-brand-ink motion-reduce:animate-none" aria-hidden="true" />
                )}
                <span>Análise de e-mails enviados:</span>
                <span className={`font-medium ${statusTone[latestGmailJob.status]}`}>
                  {gmailStatusLabels[latestGmailJob.status]}
                </span>
                {latestGmailJob.errorMessage ? ` — ${latestGmailJob.errorMessage}` : ''}
              </p>
            )}
          </div>
        )}
      </div>
    </SettingsSection>
  );
}
