'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  CheckIcon,
  CircleNotchIcon,
  FileDocIcon,
  FileTextIcon,
  ScalesIcon,
  UploadSimpleIcon,
  XIcon,
} from '@/components/ui/icons';
import { LumeLogo } from '@/components/lume-logo';
import { HorizonBackdrop } from '@/components/shell/horizon-backdrop';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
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
  const [extractionFailed, setExtractionFailed] = useState(false);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const docxInputRef = useRef<HTMLInputElement>(null);
  const samplesInputRef = useRef<HTMLInputElement>(null);
  const areaSearchId = useId();

  const stepIndex = stepOrder.indexOf(step);
  const filteredAreas = useMemo(() => {
    // "civel" finds "Cível": accents are not part of what the person is looking for.
    const plain = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
    const q = plain(areaSearch.trim());
    if (!q) return legalAreas;
    return legalAreas.filter(area => plain(legalAreaLabels[area]).includes(q));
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
    // Areas and tone are what the Justisia writes from; "Pular" stays for who wants to decide later.
    if (!selectedAreas.length || !writingTone) {
      setError(!selectedAreas.length ? 'Escolha ao menos uma área de atuação.' : 'Escolha o tom de redação do escritório.');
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
      setExtractionFailed(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível enviar os arquivos.');
    } finally {
      setBusy('');
      if (samplesInputRef.current) samplesInputRef.current.value = '';
    }
  }

  async function handleFinish(options?: { skipExtraction?: boolean }) {
    setBusy('finish');
    setError('');
    try {
      if (samples.length > 0 && !extractionQueued && !options?.skipExtraction) {
        let styleError = '';
        try {
          const styleRes = await fetch('/api/agent/style-extraction', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            cache: 'no-store',
            body: JSON.stringify({ kind: 'documents', documentIds: samples.map(item => item.id) }),
          });
          if (!styleRes.ok) {
            styleError = await readError(styleRes, 'Não foi possível iniciar a análise de estilo dos modelos.');
          }
        } catch {
          styleError = 'Não foi possível iniciar a análise de estilo dos modelos.';
        }
        if (styleError) {
          setExtractionFailed(true);
          setError(`${styleError} Tente novamente ou continue para o escritório — você pode iniciar a análise depois em Personalizar Justisia.`);
          setBusy('');
          return;
        }
        setExtractionQueued(true);
        setExtractionFailed(false);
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

  const heroMeta: Record<WizardStep, { title: string; subtitle: string }> = {
    welcome: {
      title: `${first ? `Olá, ${first}.` : 'Boas-vindas.'} Vamos deixar a Justisia com a cara do seu escritório.`,
      subtitle: 'Em menos de dois minutos, você informa sua atuação, envia sua logo ou timbrado e compartilha exemplos da sua escrita.',
    },
    office: {
      title: 'Sobre você e o escritório',
      subtitle: 'Esses dados aparecem no cabeçalho dos documentos e orientam a Justisia nas peças e pesquisas.',
    },
    materials: {
      title: 'Identidade visual e modelos',
      subtitle: 'Tudo aqui é opcional. Você pode subir agora ou ajustar depois em Perfil → Personalizar Justisia.',
    },
  };
  const activeHero = heroMeta[step];

  return (
    <div className="relative min-h-dvh w-full overflow-x-hidden bg-background text-foreground">
      <HorizonBackdrop />

      {/* Top Horizon HUD bar */}
      <header className="relative z-20 mx-auto flex h-14 w-full max-w-[1040px] items-center justify-between gap-3 px-4 md:px-8">
        <div className="horizon-hud-pill inline-flex h-8 items-center gap-2 px-2.5 text-[13px] font-medium text-foreground">
          <LumeLogo className="size-4 text-foreground" />
          <span>Justisia</span>
        </div>

        <nav
          aria-label="Etapas da configuração inicial"
          className="horizon-hud-pill hidden h-8 items-center gap-0.5 p-0.5 md:inline-flex"
        >
          {/* The welcome only announces the two steps; it is not one of them. */}
          {stepOrder.slice(1).map((key, position) => {
            const index = position + 1;
            const current = key === step;
            const completed = index < stepIndex;
            return (
              <button
                key={key}
                type="button"
                disabled={Boolean(busy) || current}
                onClick={() => {
                  if (index < stepIndex) void goToStep(key);
                  else if (key === 'office' && step === 'welcome') void goToStep('office');
                }}
                aria-current={current ? 'step' : undefined}
                className={cn(
                  'inline-flex h-7 items-center gap-1.5 rounded-[5px] px-2.5 text-[12px] font-medium transition-colors duration-150 ease-(--ease)',
                  current
                    ? 'bg-card text-foreground shadow-2xs dark:bg-selected'
                    : completed
                      ? 'cursor-pointer text-foreground/85 hover:bg-accent'
                      : 'text-muted-foreground',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'grid size-4 place-items-center rounded-full text-[10.5px] font-semibold tabular-nums',
                    current
                      ? 'bg-primary text-primary-foreground'
                      : completed
                        ? 'bg-success/15 text-success-ink'
                        : 'bg-muted text-muted-foreground',
                  )}
                >
                  {completed ? <CheckIcon className="size-2.5" /> : index}
                </span>
                <span>{stepLabels[key]}</span>
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          disabled={Boolean(busy)}
          onClick={() => void handleSkipAll()}
          className="horizon-hud-pill inline-flex h-8 items-center px-3 text-[12.5px] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
        >
          {busy === 'skip' ? 'Abrindo…' : 'Pular por enquanto'}
        </button>
      </header>

      <main
        id="main-content"
        className="relative z-10 mx-auto flex w-full max-w-[1040px] flex-col gap-6 px-4 pt-6 pb-12 md:gap-7 md:px-8 md:pt-10"
      >
        {/* Atmospheric hero header over the Horizon sky */}
        <div className="mx-auto flex max-w-[680px] flex-col items-center gap-2 text-center">
          <p className="text-xs font-medium text-white/85 drop-shadow-[0_1px_6px_rgba(10,32,68,0.45)] dark:text-foreground/75 dark:drop-shadow-none">
            {stepIndex === 0 ? 'Configuração inicial · 2 etapas' : `Configuração inicial · Etapa ${stepIndex} de ${stepOrder.length - 1}`}
          </p>
          <h1
            id={`onboarding-${step}-title`}
            className="font-heading text-[24px] leading-[1.15] font-medium tracking-[-0.025em] text-balance text-white drop-shadow-[0_1px_12px_rgba(10,32,68,0.48)] dark:text-foreground dark:drop-shadow-[0_1px_10px_rgba(0,0,0,0.45)] md:text-[32px]"
          >
            {activeHero.title}
          </h1>
          <p className="max-w-[58ch] text-[14px] leading-relaxed text-pretty text-white/90 drop-shadow-[0_1px_8px_rgba(10,32,68,0.45)] dark:text-foreground/75 dark:drop-shadow-none md:text-[15px]">
            {activeHero.subtitle}
          </p>
        </div>

        {/* Elevated Horizon card */}
        <div className="horizon-composer-card flex w-full flex-col gap-5 rounded-2xl p-5 text-foreground md:p-8">
          {/* STEP 1: WELCOME */}
          {step === 'welcome' && (
            <section aria-labelledby="onboarding-welcome-title" className="flex flex-col gap-5">
              <ol className="grid gap-3 md:grid-cols-2">
                <li className="horizon-card flex flex-col gap-2 bg-pane/70 p-4.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="grid size-8 place-items-center rounded-lg border border-border bg-card text-foreground">
                      <ScalesIcon className="size-4" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-[11px] font-medium text-muted-foreground">01</span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[14.5px] font-medium text-foreground">Perfil e áreas de atuação</span>
                    <span className="text-[13px] leading-relaxed text-muted-foreground">
                      Informe suas áreas do direito, OAB, comarca e o tom de redação preferido do escritório.
                    </span>
                  </div>
                </li>
                <li className="horizon-card flex flex-col gap-2 bg-pane/70 p-4.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="grid size-8 place-items-center rounded-lg border border-border bg-card text-foreground">
                      <FileDocIcon className="size-4" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-[11px] font-medium text-muted-foreground">02</span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[14.5px] font-medium text-foreground">Identidade visual e modelos</span>
                    <span className="text-[13px] leading-relaxed text-muted-foreground">
                      Envie sua logo ou timbrado Word para exportação e peças de referência para a Justisia redigir no seu padrão.
                    </span>
                  </div>
                </li>
              </ol>

              {trialEndsAt && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-pane/60 px-4 py-3 text-[13px]">
                  <p className="flex items-center gap-2 text-foreground">
                    <CheckCircleIcon className="size-4 shrink-0 text-success" aria-hidden="true" />
                    <span>
                      <span className="font-medium">Teste grátis de {TRIAL_DAYS} dias</span>, sem cartão, até {formatDay(trialEndsAt)}.
                    </span>
                  </p>
                  <p className="text-muted-foreground">Ajuste tudo depois em Perfil → Personalizar Justisia.</p>
                </div>
              )}

              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => void handleSkipAll()}>
                  Ir direto para o escritório
                </Button>
                <Button type="button" className="rounded-lg px-5" disabled={Boolean(busy)} onClick={() => void goToStep('office')}>
                  Começar configuração
                  <ArrowRightIcon className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </section>
          )}

          {/* STEP 2: OFFICE INFO & PRACTICE AREA */}
          {step === 'office' && (
            <section aria-labelledby="onboarding-office-title" className="flex flex-col gap-5">
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Left column: identity, tone, and practice summary */}
                <div className="flex flex-col gap-4 lg:col-span-6">
                  <div className="grid gap-1.5">
                    <label htmlFor="onb-office-name" className="text-[13px] font-medium">Nome do escritório</label>
                    <Input id="onb-office-name" value={officeName} onChange={e => setOfficeName(e.target.value)} maxLength={160} placeholder="Ex.: Silva & Costa Advocacia" className="h-9" />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="grid gap-1.5">
                      <label htmlFor="onb-oab" className="text-[13px] font-medium">Sua OAB <span className="font-normal text-muted-foreground">(opcional)</span></label>
                      <Input id="onb-oab" value={oab} onChange={e => setOab(e.target.value)} maxLength={40} placeholder="Ex.: OAB/SP 123.456" className="h-9" />
                    </div>
                    <div className="grid gap-1.5">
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
                            className={cn(
                              'flex flex-col items-start gap-0.5 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              active
                                ? 'border-foreground bg-selected'
                                : 'border-border bg-pane/50 hover:border-border-strong hover:bg-pane',
                            )}
                          >
                            <span className="flex w-full items-center justify-between gap-2 text-[13px] font-medium">
                              <span>{meta.label}</span>
                              {active && <CheckIcon className="size-3.5 shrink-0 text-foreground" aria-hidden="true" />}
                            </span>
                            <span className="text-[11.5px] leading-snug text-muted-foreground">{meta.detail}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid gap-1.5">
                    <label htmlFor="onb-summary" className="text-[13px] font-medium">
                      Como o escritório trabalha <span className="font-normal text-muted-foreground">(opcional)</span>
                    </label>
                    <Textarea
                      id="onb-summary"
                      value={practiceSummary}
                      onChange={e => setPracticeSummary(e.target.value)}
                      maxLength={600}
                      rows={2}
                      className="min-h-[68px] text-sm"
                      placeholder="Ex.: Atuamos para empresas de médio porte no contencioso trabalhista e consultivo preventivo no TRT-2."
                    />
                  </div>
                </div>

                {/* Right column: full legal areas selector */}
                <div className="flex flex-col gap-2 lg:col-span-6">
                  <div className="flex items-baseline justify-between gap-2">
                    <label htmlFor={areaSearchId} className="text-[13px] font-medium">Áreas de atuação</label>
                    <span className="text-[12px] text-muted-foreground tabular-nums">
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
                  <div className="flex max-h-56 flex-1 flex-wrap content-start gap-1.5 overflow-y-auto rounded-xl border border-border bg-pane/70 p-3 lg:max-h-none">
                    {filteredAreas.map(area => {
                      const active = selectedAreas.includes(area);
                      return (
                        <button
                          key={area}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleArea(area)}
                          className={cn(
                            'rounded-full border px-3 py-1 text-[12.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            active
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-card text-foreground hover:border-border-strong hover:bg-accent',
                          )}
                        >
                          {legalAreaLabels[area]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => void goToStep('welcome')}>
                  <ArrowLeftIcon className="size-4" aria-hidden="true" />
                  Voltar
                </Button>
                <Button type="button" className="rounded-lg px-5" disabled={Boolean(busy)} onClick={() => void handleSaveOfficeStep()}>
                  {busy === 'office' && <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                  Salvar e continuar
                  <ArrowRightIcon className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </section>
          )}

          {/* STEP 3: LOGO, LETTERHEAD & SAMPLES (balanced 2-column Horizon layout) */}
          {step === 'materials' && (
            <section aria-labelledby="onboarding-materials-title" className="flex flex-col gap-5">
              <div className="grid items-stretch gap-4 lg:grid-cols-12">
                {/* Left column: Logo & Word Letterhead */}
                <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-pane/70 p-5 lg:col-span-6">
                  <div className="flex flex-col gap-3.5">
                    <div className="flex flex-col gap-1">
                      <h2 className="text-[14.5px] font-medium text-foreground">Logo e timbrado para exportação</h2>
                      <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                        Envie a logo para gerar PDF e Word timbrados automaticamente, ou suba seu arquivo Word (.docx) com timbrado pronto.
                      </p>
                    </div>

                    {/* Mini paper letterhead preview */}
                    <div className="flex flex-col gap-3 rounded-xl border border-border bg-white p-4 text-[#121A26] shadow-2xs">
                      <div className="flex items-center gap-3 border-b border-black/10 pb-3">
                        {office.logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={office.logoUrl} alt={`Logo de ${office.officeName}`} className="size-10 shrink-0 rounded object-contain" />
                        ) : (
                          <div className="flex size-10 shrink-0 items-center justify-center rounded-md border border-dashed border-black/15 bg-[#F6F7FA] text-[11px] font-medium text-[#5D6979]">
                            Logo
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-serif text-[14px] font-semibold text-[#121A26]">{office.officeName || officeName}</p>
                          <p className="truncate text-[11.5px] text-[#5D6979]">
                            {[oab || office.societyRegistration, location || office.address].filter(Boolean).join(' · ') || 'Cabeçalho padrão nos documentos exportados'}
                          </p>
                        </div>
                      </div>
                      <div aria-hidden="true" className="flex flex-col gap-1.5 px-0.5">
                        <div className="h-2 w-2/5 rounded-full bg-black/[0.08]" />
                        <div className="h-1.5 w-full rounded-full bg-black/[0.05]" />
                        <div className="h-1.5 w-4/5 rounded-full bg-black/[0.05]" />
                      </div>
                    </div>

                    {template && (
                      <div className="flex flex-col gap-1 rounded-lg border border-success/25 bg-success/5 px-3 py-2 text-[12.5px]">
                        <p className="flex items-center gap-1.5 text-success-ink">
                          <CheckCircleIcon className="size-4 shrink-0" aria-hidden="true" />
                          Timbrado Word: <span className="truncate font-medium">{template.name}</span>
                        </p>
                        {template.warnings?.map((warning, i) => (
                          <p key={i} className="text-[12px] text-warning-ink">{warning}</p>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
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
                      {busy === 'docx' ? <CircleNotchIcon className="size-4 animate-spin" aria-hidden="true" /> : <FileDocIcon className="size-4" aria-hidden="true" />}
                      {template ? 'Trocar timbrado .docx' : 'Enviar timbrado .docx'}
                    </Button>
                  </div>
                </div>

                {/* Right column: Style reference samples */}
                <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-pane/70 p-5 lg:col-span-6">
                  <div className="flex flex-col gap-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-1">
                        <h2 className="text-[14.5px] font-medium text-foreground">Exemplos de peças, minutas ou contratos</h2>
                        <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                          Envie de 1 a 5 exemplos do escritório. A Justisia analisa seu estilo em segundo plano e cria um Guia de Estilo revisável (sem guardar dados de clientes).
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
                        {samples.length}/5
                      </span>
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

                    {samples.length > 0 ? (
                      <ul className="flex max-h-40 flex-col gap-1.5 overflow-y-auto">
                        {samples.map(item => (
                          <li key={item.id} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-[12.5px]">
                            <span className="flex min-w-0 items-center gap-2">
                              <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                              <span className="truncate font-medium text-foreground">{item.name}</span>
                            </span>
                            <button
                              type="button"
                              aria-label={`Remover ${item.name} da lista`}
                              onClick={() => {
                                setSamples(prev => prev.filter(entry => entry.id !== item.id));
                                setExtractionFailed(false);
                              }}
                              className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                            >
                              <XIcon className="size-3.5" aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        onClick={() => samplesInputRef.current?.click()}
                        className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong bg-card/70 px-4 py-7 text-center transition-colors hover:border-ring hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
                      >
                        <span className="grid size-9 place-items-center rounded-lg border border-border bg-pane text-muted-foreground">
                          {busy === 'samples' ? (
                            <CircleNotchIcon className="size-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <UploadSimpleIcon className="size-4" aria-hidden="true" />
                          )}
                        </span>
                        <span className="text-[13px] font-medium text-foreground">Selecionar peças ou minutas de referência</span>
                        <span className="text-[12px] text-muted-foreground">PDF ou Word (.docx) · até 5 arquivos</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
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
                </div>
              </div>

              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => void goToStep('office')}>
                  <ArrowLeftIcon className="size-4" aria-hidden="true" />
                  Voltar
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  {extractionFailed && samples.length > 0 && (
                    <Button type="button" variant="outline" className="rounded-lg" disabled={Boolean(busy)} onClick={() => void handleFinish({ skipExtraction: true })}>
                      Continuar sem analisar
                    </Button>
                  )}
                  <Button type="button" className="rounded-lg px-5" disabled={Boolean(busy)} onClick={() => void handleFinish()}>
                    {busy === 'finish' && <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                    {extractionFailed && samples.length > 0 ? 'Tentar novamente' : 'Ir para o escritório'}
                    <ArrowRightIcon className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
