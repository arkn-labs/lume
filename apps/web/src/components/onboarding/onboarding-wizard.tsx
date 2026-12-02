'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeftIcon, ArrowRightIcon, CheckCircleIcon, CircleNotchIcon, FileTextIcon, UploadSimpleIcon, XIcon,
} from '@/components/ui/icons';
import { LumeLogo } from '@/components/lume-logo';
import { SegmentedBar } from '@/components/canvas/canvas-controls';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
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
import type { ProfileCard } from '@/lib/profile-contract';
import type { TemplateView } from '@/lib/agent-profile';
import { onboardingPromptSnoozeKey, type WizardStep } from '@/lib/onboarding-checklist';
import { TRIAL_DAYS } from '@/lib/billing/plan-copy';
import { APP_HOME_PATH } from '@/lib/access-paths';
import { DOCUMENT_ACCEPT } from '@/lib/ai-modalities';

type UploadedSample = { id: string; name: string; status: string };

type Props = {
  userId: string;
  officeId: string;
  sessionId: string | null;
  initialStep: WizardStep;
  userName: string;
  initialProfile: ProfileCard;
  initialOffice: OfficeProfileCard;
  initialTemplate: TemplateView | null;
  trialEndsAt: string | null;
  googleConfigured: boolean;
  gmailConnected: boolean;
};

const stepOrder: WizardStep[] = ['welcome', 'office', 'materials'];
const stepLabels: Record<WizardStep, string> = {
  welcome: 'Boas-vindas',
  office: 'Sobre o escritório',
  materials: 'Identidade e modelos',
};

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';
const formatDay = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

async function readError(response: Response, fallback: string) {
  try {
    const body = await response.json() as { error?: string; message?: string };
    return body.error || body.message || fallback;
  } catch {
    return fallback;
  }
}

export function OnboardingWizard({
  userId,
  officeId,
  sessionId,
  initialStep,
  userName,
  initialProfile,
  initialOffice,
  initialTemplate,
  trialEndsAt,
  googleConfigured,
  gmailConnected,
}: Props) {
  const router = useRouter();
  const [step, setStep] = useState<WizardStep>(initialStep);
  const [busy, setBusy] = useState<string>('');
  const [error, setError] = useState('');

  // Step 2: Office & lawyer info
  const [officeName, setOfficeName] = useState(initialOffice.officeName);
  const [oab, setOab] = useState(initialProfile.oab);
  const [location, setLocation] = useState(initialProfile.location);
  const [selectedAreas, setSelectedAreas] = useState<LegalArea[]>(initialOffice.legalAreas);
  const [areaSearch, setAreaSearch] = useState('');
  const [writingTone, setWritingTone] = useState<'' | WritingTone>(initialOffice.writingTone);
  const [practiceSummary, setPracticeSummary] = useState(initialOffice.practiceSummary);

  // Step 3: Visual identity & reference models
  const [office, setOffice] = useState<OfficeProfileCard>(initialOffice);
  const [template, setTemplate] = useState<TemplateView | null>(initialTemplate);
  const [samples, setSamples] = useState<UploadedSample[]>([]);
  const [extractionQueued, setExtractionQueued] = useState(false);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const docxInputRef = useRef<HTMLInputElement>(null);
  const samplesInputRef = useRef<HTMLInputElement>(null);
  const areaSearchId = useId();

  const stepIndex = stepOrder.indexOf(step);
  const filteredAreas = useMemo(() => {
    const q = areaSearch.trim().toLowerCase();
    if (!q) return legalAreas;
    return legalAreas.filter(area => legalAreaLabels[area].toLowerCase().includes(q));
  }, [areaSearch]);

  async function persistOnboarding(payload: Record<string, unknown>) {
    const response = await fetch('/api/onboarding', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error(await readError(response, 'Não foi possível salvar seu progresso.'));
  }

  async function handleSkipAll() {
    setBusy('skip');
    setError('');
    try {
      // Snooze the login reminder for this current session only so skipping does not flash the pop-up right away.
      try {
        const key = onboardingPromptSnoozeKey(userId, officeId);
        if (sessionId) localStorage.setItem(key, sessionId);
        else sessionStorage.setItem(key, 'tab');
      } catch {
        // Ignore private browser storage errors.
      }
      await persistOnboarding({ wizardSkip: true });
      router.replace(APP_HOME_PATH);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível avançar agora.');
      setBusy('');
    }
  }

  async function goToStep(next: WizardStep) {
    setError('');
    setStep(next);
    void persistOnboarding({ wizardStep: next }).catch(() => undefined);
  }

  async function handleSaveOfficeStep() {
    if (officeName.trim().length < 2) {
      setError('Informe o nome do escritório (mínimo 2 caracteres).');
      return;
    }
    setBusy('office');
    setError('');
    try {
      const [officeRes, profileRes] = await Promise.all([
        fetch('/api/office/profile', {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({
            officeName: officeName.trim(),
            legalAreas: selectedAreas,
            writingTone,
            practiceSummary: practiceSummary.trim(),
          }),
        }),
        fetch('/api/profile', {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({
            name: initialProfile.name,
            headline: selectedAreas.slice(0, 3).map(area => legalAreaLabels[area]).join(', ') || initialProfile.headline,
            oab: oab.trim(),
            location: location.trim(),
            bio: initialProfile.bio,
          }),
        }),
      ]);
      if (!officeRes.ok) throw new Error(await readError(officeRes, 'Não foi possível salvar os dados do escritório.'));
      if (!profileRes.ok) throw new Error(await readError(profileRes, 'Não foi possível salvar seus dados profissionais.'));
      const updatedOffice = (await officeRes.json() as { officeProfile: OfficeProfileCard }).officeProfile;
      setOffice(updatedOffice);
      await persistOnboarding({ wizardStep: 'materials' });
      setStep('materials');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar os dados.');
    } finally {
      setBusy('');
    }
  }

  async function handleUploadLogo(file: File) {
    if (file.size > officeLogoMaxBytes) {
      setError('A logo precisa ter até 512 KB (PNG, JPEG ou WebP).');
      return;
    }
    setBusy('logo');
    setError('');
    try {
      const form = new FormData();
      form.set('file', file);
      const res = await fetch('/api/office/logo', { method: 'PUT', body: form, cache: 'no-store' });
      if (!res.ok) throw new Error(await readError(res, 'Não foi possível enviar a logo.'));
      const data = await res.json() as { officeProfile: OfficeProfileCard };
      setOffice(data.officeProfile);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível enviar a logo.');
    } finally {
      setBusy('');
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  }

  async function handleRemoveLogo() {
    setBusy('logo');
    setError('');
    try {
      const res = await fetch('/api/office/logo', { method: 'DELETE', cache: 'no-store' });
      if (!res.ok) throw new Error(await readError(res, 'Não foi possível remover a logo.'));
      const data = await res.json() as { officeProfile: OfficeProfileCard };
      setOffice(data.officeProfile);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível remover a logo.');
    } finally {
      setBusy('');
    }
  }

  async function handleUploadDocxTemplate(file: File) {
    if (!file.name.toLowerCase().endsWith('.docx')) {
      setError('Envie o timbrado em Word (.docx). PDF não preserva cabeçalho e rodapé editáveis.');
      return;
    }
    setBusy('docx');
    setError('');
    try {
      const form = new FormData();
      form.set('file', file);
      form.set('scope', 'library');
      const uploadRes = await fetch('/api/vault/documents', { method: 'POST', body: form, cache: 'no-store' });
      if (!uploadRes.ok) throw new Error(await readError(uploadRes, 'Não foi possível enviar o arquivo .docx.'));
      const { document } = await uploadRes.json() as { document: { id: string } };
      const setRes = await fetch('/api/agent/template', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ scope: 'personal', documentId: document.id }),
      });
      if (!setRes.ok) throw new Error(await readError(setRes, 'Não foi possível salvar o modelo timbrado.'));
      const templates = await setRes.json() as { personal: TemplateView | null; office: TemplateView | null };
      setTemplate(templates.personal ?? templates.office);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o timbrado.');
    } finally {
      setBusy('');
      if (docxInputRef.current) docxInputRef.current.value = '';
    }
  }

  async function handleUploadSamples(files: FileList) {
    const remainingSlots = Math.max(0, 5 - samples.length);
    const batch = Array.from(files).slice(0, remainingSlots);
    if (!batch.length) {
      setError('Você pode enviar até 5 modelos de referência na configuração inicial.');
      return;
    }
    setBusy('samples');
    setError('');
    try {
      const uploaded: UploadedSample[] = [];
      for (const file of batch) {
        const form = new FormData();
        form.set('file', file);
        form.set('scope', 'library');
        const res = await fetch('/api/vault/documents', { method: 'POST', body: form, cache: 'no-store' });
        if (!res.ok) throw new Error(await readError(res, `Não foi possível enviar "${file.name}".`));
        const { document } = await res.json() as { document: UploadedSample };
        uploaded.push(document);
      }
      setSamples(prev => [...prev, ...uploaded]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível enviar os arquivos.');
    } finally {
      setBusy('');
      if (samplesInputRef.current) samplesInputRef.current.value = '';
    }
  }

  async function handleFinish() {
    setBusy('finish');
    setError('');
    try {
      if (samples.length > 0 && !extractionQueued) {
        await fetch('/api/agent/style-extraction', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({ kind: 'documents', documentIds: samples.map(item => item.id) }),
        }).catch(() => undefined);
        setExtractionQueued(true);
      }
      await persistOnboarding({ wizardComplete: true });
      router.replace(APP_HOME_PATH);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível concluir a configuração.');
      setBusy('');
    }
  }

  function toggleArea(area: LegalArea) {
    setSelectedAreas(prev => (prev.includes(area) ? prev.filter(item => item !== area) : [...prev, area]));
  }

  const first = firstName(userName);

  return (
    <div
      className="flex min-h-dvh w-full flex-col items-center justify-center px-4 py-4 md:px-6 md:py-5"
      style={{ background: 'var(--office-sky)' }}
    >
      <main
        id="main-content"
        className="flex w-full max-w-[1040px] flex-col gap-5 rounded-[20px] border border-border bg-card p-5 text-foreground shadow-[var(--shadow-sheet)] md:px-9 md:py-7"
      >
        {/* Compact top bar: Logo + inline progress + skip */}
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line pb-4">
          <div className="flex items-center gap-2.5">
            <LumeLogo className="size-5 text-foreground" />
            <span className="font-heading text-[17px] tracking-[-0.015em]">Justisia</span>
          </div>

          <div className="order-3 flex w-full flex-col gap-1.5 md:order-2 md:w-[340px]">
            <SegmentedBar
              units
              label={`Etapa ${stepIndex + 1} de ${stepOrder.length}: ${stepLabels[step]}`}
              parts={[
                { value: stepIndex + 1, tone: 'lume' },
                { value: stepOrder.length - (stepIndex + 1), tone: 'muted' },
              ]}
            />
            <p className="text-[12px] text-muted-foreground md:text-center">
              Etapa {stepIndex + 1} de {stepOrder.length} · {stepLabels[step]}
            </p>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={Boolean(busy)}
            onClick={() => void handleSkipAll()}
            className="order-2 text-muted-foreground md:order-3"
          >
            {busy === 'skip' ? 'Abrindo…' : 'Pular por enquanto'}
          </Button>
        </header>

        {/* STEP 1: WELCOME */}
        {step === 'welcome' && (
          <section aria-labelledby="onboarding-welcome-title" className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <h1 id="onboarding-welcome-title" className="font-heading text-[26px] leading-[1.15] font-normal tracking-[-0.02em] md:text-[32px]">
                {first ? `Olá, ${first}.` : 'Boas-vindas.'} Vamos deixar a Justisia com a cara do seu escritório.
              </h1>
              <p className="max-w-[68ch] text-[15px] leading-[1.55] text-muted-foreground">
                Em menos de dois minutos, você informa sua atuação, envia sua logo ou timbrado e compartilha exemplos da sua escrita. A Justisia passa a redigir no seu padrão desde o primeiro documento.
              </p>
            </div>

            <ol className="grid gap-3 md:grid-cols-3">
              <li className="flex flex-col gap-1.5 rounded-xl border border-border bg-pane p-4">
                <span className="text-[12px] font-medium text-muted-foreground">Etapa 1</span>
                <span className="text-[14.5px] font-medium">Perfil e área de atuação</span>
                <span className="text-[13px] leading-snug text-muted-foreground">Suas áreas do direito, OAB e o tom de redação preferido.</span>
              </li>
              <li className="flex flex-col gap-1.5 rounded-xl border border-border bg-pane p-4">
                <span className="text-[12px] font-medium text-muted-foreground">Etapa 2</span>
                <span className="text-[14.5px] font-medium">Identidade visual e modelos</span>
                <span className="text-[13px] leading-snug text-muted-foreground">Logo ou timbrado Word para exportar PDFs e peças já formatadas, mais minutas de referência.</span>
              </li>
              <li className="flex flex-col gap-1.5 rounded-xl border border-border bg-pane p-4">
                <span className="text-[12px] font-medium text-muted-foreground">Etapa 3</span>
                <span className="text-[14.5px] font-medium">Guia opcional no escritório</span>
                <span className="text-[13px] leading-snug text-muted-foreground">Um passo a passo curto para criar seu primeiro caso, gerar uma peça com fontes conferidas e exportar.</span>
              </li>
            </ol>

            {trialEndsAt && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/60 px-4 py-3 text-[13px]">
                <p>
                  <span className="font-medium">Teste grátis de {TRIAL_DAYS} dias</span>, sem cartão, até {formatDay(trialEndsAt)}.
                </p>
                <p className="text-muted-foreground">Ajuste tudo depois em Perfil → Personalizar Justisia.</p>
              </div>
            )}

            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => void handleSkipAll()}>
                Ir direto para o escritório
              </Button>
              <Button type="button" className="rounded-full px-6" disabled={Boolean(busy)} onClick={() => void goToStep('office')}>
                Começar configuração
                <ArrowRightIcon className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </section>
        )}

        {/* STEP 2: OFFICE INFO & PRACTICE AREA (2-column wide layout, no desktop scroll) */}
        {step === 'office' && (
          <section aria-labelledby="onboarding-office-title" className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h1 id="onboarding-office-title" className="font-heading text-[22px] leading-[1.2] font-normal tracking-[-0.02em] md:text-[26px]">
                Sobre você e o escritório
              </h1>
              <p className="text-[13.5px] leading-[1.5] text-muted-foreground">
                Esses dados aparecem no cabeçalho dos documentos e orientam a Justisia nas peças, pesquisas e e-mails.
              </p>
            </div>

            <div className="grid gap-5 lg:grid-cols-12">
              {/* Left column: identity, tone, and practice summary */}
              <div className="flex flex-col gap-3.5 lg:col-span-6">
                <div className="grid gap-1">
                  <label htmlFor="onb-office-name" className="text-[13px] font-medium">Nome do escritório</label>
                  <Input id="onb-office-name" value={officeName} onChange={e => setOfficeName(e.target.value)} maxLength={160} placeholder="Ex.: Silva & Costa Advocacia" className="h-9" />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="grid gap-1">
                    <label htmlFor="onb-oab" className="text-[13px] font-medium">Sua OAB <span className="font-normal text-muted-foreground">(opcional)</span></label>
                    <Input id="onb-oab" value={oab} onChange={e => setOab(e.target.value)} maxLength={40} placeholder="Ex.: OAB/SP 123.456" className="h-9" />
                  </div>
                  <div className="grid gap-1">
                    <label htmlFor="onb-location" className="text-[13px] font-medium">Cidade / Comarca <span className="font-normal text-muted-foreground">(opcional)</span></label>
                    <Input id="onb-location" value={location} onChange={e => setLocation(e.target.value)} maxLength={120} placeholder="Ex.: Recife, PE" className="h-9" />
                  </div>
                </div>

                <div className="grid gap-1.5">
                  <span className="text-[13px] font-medium">Tom de redação preferido</span>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {WRITING_TONES.map(tone => {
                      const active = writingTone === tone;
                      const meta = writingToneMeta[tone];
                      return (
                        <button
                          key={tone}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setWritingTone(active ? '' : tone)}
                          className={`flex flex-col items-start gap-0.5 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            active ? 'border-foreground bg-selected' : 'border-border bg-background hover:border-border-strong'
                          }`}
                        >
                          <span className="text-[13px] font-medium">{meta.label}</span>
                          <span className="text-[11.5px] leading-snug text-muted-foreground">{meta.detail}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-1">
                  <label htmlFor="onb-summary" className="text-[13px] font-medium">
                    Como o escritório trabalha <span className="font-normal text-muted-foreground">(opcional)</span>
                  </label>
                  <Textarea
                    id="onb-summary"
                    value={practiceSummary}
                    onChange={e => setPracticeSummary(e.target.value)}
                    maxLength={600}
                    rows={2}
                    className="min-h-[60px] text-sm"
                    placeholder="Ex.: Atuamos para empresas de médio porte no contencioso trabalhista e consultivo preventivo no TRT-2."
                  />
                </div>
              </div>

              {/* Right column: full legal areas selector */}
              <div className="flex flex-col gap-2 lg:col-span-6">
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor={areaSearchId} className="text-[13px] font-medium">Áreas de atuação</label>
                  <span className="text-[12px] text-muted-foreground">
                    {selectedAreas.length ? `${selectedAreas.length} selecionada${selectedAreas.length === 1 ? '' : 's'}` : 'Escolha uma ou mais'}
                  </span>
                </div>
                <Input
                  id={areaSearchId}
                  value={areaSearch}
                  onChange={e => setAreaSearch(e.target.value)}
                  placeholder="Filtrar áreas (ex.: trabalhista, cível, tributário…)"
                  className="h-9 text-sm"
                />
                <div className="flex max-h-52 flex-1 flex-wrap content-start gap-1.5 overflow-y-auto rounded-xl border border-border bg-pane p-3 lg:max-h-none">
                  {filteredAreas.map(area => {
                    const active = selectedAreas.includes(area);
                    return (
                      <button
                        key={area}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleArea(area)}
                        className={`rounded-full px-3 py-1 text-[12.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          active
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted text-foreground hover:bg-selected'
                        }`}
                      >
                        {legalAreaLabels[area]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => void goToStep('welcome')}>
                <ArrowLeftIcon className="size-4" aria-hidden="true" />
                Voltar
              </Button>
              <Button type="button" className="rounded-full px-6" disabled={Boolean(busy)} onClick={() => void handleSaveOfficeStep()}>
                {busy === 'office' && <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                Salvar e continuar
                <ArrowRightIcon className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </section>
        )}

        {/* STEP 3: LOGO, LETTERHEAD, SAMPLES & GMAIL (2-column wide layout, no desktop scroll) */}
        {step === 'materials' && (
          <section aria-labelledby="onboarding-materials-title" className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h1 id="onboarding-materials-title" className="font-heading text-[22px] leading-[1.2] font-normal tracking-[-0.02em] md:text-[26px]">
                Identidade visual e modelos do escritório
              </h1>
              <p className="text-[13.5px] leading-[1.5] text-muted-foreground">
                Tudo aqui é opcional. Você pode subir agora ou ajustar depois em Perfil → Personalizar Justisia.
              </p>
            </div>

            <div className="grid gap-4 lg:grid-cols-12">
              {/* Left column: Logo & Word Letterhead */}
              <div className="flex flex-col gap-3 rounded-xl border border-border bg-pane p-4 lg:col-span-6">
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-[14.5px] font-medium">Logo e timbrado para exportação</h2>
                  <p className="text-[12.5px] leading-snug text-muted-foreground">
                    Envie a logo para gerar PDF e Word timbrados automaticamente, ou suba seu arquivo Word (.docx) com timbrado pronto.
                  </p>
                </div>

                {/* Live header preview */}
                <div className="flex items-center gap-3 rounded-lg border border-border bg-background px-4 py-3">
                  {office.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={office.logoUrl} alt={`Logo de ${office.officeName}`} className="size-10 shrink-0 rounded object-contain" />
                  ) : (
                    <div className="flex size-10 shrink-0 items-center justify-center rounded bg-muted text-xs font-medium text-muted-foreground">
                      Logo
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium">{office.officeName || officeName}</p>
                    <p className="truncate text-[12px] text-muted-foreground">
                      {[oab || office.societyRegistration, location || office.address].filter(Boolean).join(' · ') || 'Cabeçalho padrão nos documentos exportados'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    tabIndex={-1}
                    onChange={e => { const f = e.target.files?.[0]; if (f) void handleUploadLogo(f); }}
                  />
                  <Button type="button" variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => logoInputRef.current?.click()}>
                    {busy === 'logo' ? <CircleNotchIcon className="size-4 animate-spin" aria-hidden="true" /> : <UploadSimpleIcon className="size-4" aria-hidden="true" />}
                    {office.hasLogo ? 'Trocar logo' : 'Enviar logo (PNG/JPG)'}
                  </Button>
                  {office.hasLogo && (
                    <Button type="button" variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => void handleRemoveLogo()}>
                      Remover logo
                    </Button>
                  )}

                  <input
                    ref={docxInputRef}
                    type="file"
                    accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="sr-only"
                    tabIndex={-1}
                    onChange={e => { const f = e.target.files?.[0]; if (f) void handleUploadDocxTemplate(f); }}
                  />
                  <Button type="button" variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => docxInputRef.current?.click()}>
                    {busy === 'docx' ? <CircleNotchIcon className="size-4 animate-spin" aria-hidden="true" /> : <FileTextIcon className="size-4" aria-hidden="true" />}
                    {template ? 'Trocar timbrado .docx' : 'Enviar timbrado .docx'}
                  </Button>
                </div>

                {template && (
                  <div className="flex flex-col gap-1 text-[12.5px]">
                    <p className="flex items-center gap-1.5 text-success-ink">
                      <CheckCircleIcon className="size-4 shrink-0" aria-hidden="true" />
                      Timbrado Word configurado: <span className="font-medium">{template.name}</span>
                    </p>
                    {template.warnings?.map((warning, i) => (
                      <p key={i} className="text-[12px] text-warning-ink">{warning}</p>
                    ))}
                  </div>
                )}
              </div>

              {/* Right column: Samples + Gmail */}
              <div className="flex flex-col gap-4 lg:col-span-6">
                <div className="flex flex-col gap-3 rounded-xl border border-border bg-pane p-4">
                  <div className="flex flex-col gap-0.5">
                    <h2 className="text-[14.5px] font-medium">Exemplos de peças, minutas ou contratos</h2>
                    <p className="text-[12.5px] leading-snug text-muted-foreground">
                      Envie de 1 a 5 exemplos do escritório. A Justisia analisa seu estilo em segundo plano e cria um Guia de Estilo revisável (sem guardar dados de clientes).
                    </p>
                  </div>

                  <input
                    ref={samplesInputRef}
                    type="file"
                    multiple
                    accept={DOCUMENT_ACCEPT}
                    className="sr-only"
                    tabIndex={-1}
                    onChange={e => { if (e.target.files?.length) void handleUploadSamples(e.target.files); }}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={Boolean(busy) || samples.length >= 5}
                      onClick={() => samplesInputRef.current?.click()}
                    >
                      {busy === 'samples' ? <CircleNotchIcon className="size-4 animate-spin" aria-hidden="true" /> : <UploadSimpleIcon className="size-4" aria-hidden="true" />}
                      {samples.length ? `Adicionar mais (${samples.length}/5)` : 'Enviar modelos de referência'}
                    </Button>
                  </div>

                  {samples.length > 0 && (
                    <ul className="flex max-h-32 flex-col gap-1.5 overflow-y-auto">
                      {samples.map(item => (
                        <li key={item.id} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-1.5 text-[12.5px]">
                          <span className="flex min-w-0 items-center gap-2">
                            <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                            <span className="truncate">{item.name}</span>
                          </span>
                          <button
                            type="button"
                            aria-label={`Remover ${item.name} da lista`}
                            onClick={() => setSamples(prev => prev.filter(entry => entry.id !== item.id))}
                            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                          >
                            <XIcon className="size-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {googleConfigured && (
                  <div className="flex flex-col gap-2 rounded-xl border border-border bg-pane p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-col gap-0.5">
                        <h2 className="text-[14.5px] font-medium">Estilo de e-mails automático (Gmail)</h2>
                        <p className="text-[12.5px] leading-snug text-muted-foreground">
                          {gmailConnected
                            ? 'Gmail conectado. A Justisia analisa seus últimos e-mails enviados automaticamente para seguir sua saudação, tom e assinatura.'
                            : 'Ao conectar o Gmail em Integrações, a Justisia aprende automaticamente seu jeito de escrever a partir dos seus e-mails enviados.'}
                        </p>
                      </div>
                      {!gmailConnected && (
                        <Button asChild variant="outline" size="sm" className="shrink-0">
                          <Link href="/app/integrations">Conectar depois</Link>
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => void goToStep('office')}>
                <ArrowLeftIcon className="size-4" aria-hidden="true" />
                Voltar
              </Button>
              <Button type="button" className="rounded-full px-6" disabled={Boolean(busy)} onClick={() => void handleFinish()}>
                {busy === 'finish' && <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                Ir para o escritório
                <ArrowRightIcon className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
