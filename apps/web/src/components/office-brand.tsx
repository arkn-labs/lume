'use client';

import { useEffect, useRef, useState } from 'react';
import { CanvasPage, viewTitle } from '@/components/canvas/canvas-page';
import { InlineError, errorMessage } from '@/components/agent-settings-parts';
import { OfficeNavigation } from '@/components/office-navigation';
import { Button } from '@/components/ui/button';
import { CircleNotchIcon, DownloadSimpleIcon, TrashIcon, UploadSimpleIcon } from '@/components/ui/icons';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  HEADER_VARIANTS, letterheadMargin, officeLetterheadMaxBytes, officeLogoMaxBytes,
  type OfficeHeaderVariant, type OfficeProfileCard,
} from '@/lib/office-profile-contract';

const variantLabels: Record<OfficeHeaderVariant, string> = {
  'logo-left': 'Logo à esquerda, contato à direita', 'two-column': 'Nome à esquerda, contato à direita', simple: 'Só o nome do escritório', minimal: 'Nome pequeno, em uma linha',
};
const selectClass = 'h-9 w-full min-w-0 rounded-[7px] border border-input bg-background px-2.5 text-[13.5px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 max-md:h-11 max-md:text-base';
type Busy = '' | 'save' | 'logo' | 'paper' | 'sample';
type Draft = Pick<OfficeProfileCard, 'societyRegistration' | 'address' | 'phone' | 'email' | 'website' | 'footerText' | 'headerVariant' | 'brandColor' | 'letterheadTop' | 'letterheadBottom' | 'letterheadSide'>;
const draftOf = (profile: OfficeProfileCard): Draft => ({
  societyRegistration: profile.societyRegistration, address: profile.address, phone: profile.phone, email: profile.email, website: profile.website, footerText: profile.footerText,
  headerVariant: profile.headerVariant, brandColor: profile.brandColor, letterheadTop: profile.letterheadTop, letterheadBottom: profile.letterheadBottom, letterheadSide: profile.letterheadSide,
});

/** The A4 page as the documents will come out: the stationery (or the generated header) and the box the text uses. */
function PagePreview({ profile, draft }: { profile: OfficeProfileCard; draft: Draft }) {
  const paper = profile.letterheadUrl;
  // A4 is 210 × 297 mm; the box is drawn in the same proportions.
  const box = paper
    ? { top: `${draft.letterheadTop / 2.97}%`, bottom: `${draft.letterheadBottom / 2.97}%`, left: `${draft.letterheadSide / 2.1}%`, right: `${draft.letterheadSide / 2.1}%` }
    : { top: '17%', bottom: '9%', left: '9%', right: '9%' };
  const color = /^#[0-9A-Fa-f]{6}$/.test(draft.brandColor) ? draft.brandColor : undefined;
  return <figure className="flex flex-col gap-2">
    <div className="relative aspect-[210/297] w-full overflow-hidden rounded-[6px] border border-border bg-white shadow-(--shadow-float)">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {paper && <img src={paper} alt="" className="absolute inset-0 size-full" />}
      {!paper && <div className="absolute inset-x-[9%] top-[6%] flex items-center gap-[4%] border-b border-neutral-300 pb-[3%]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {profile.logoUrl && draft.headerVariant === 'logo-left' && <img src={profile.logoUrl} alt="" className="h-[7cqw] max-h-9 w-auto max-w-[40%] object-contain" />}
        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-neutral-900" style={{ color }}>{profile.officeName}</span>
        {draft.headerVariant !== 'simple' && draft.headerVariant !== 'minimal' && <span className="max-w-[45%] truncate text-right text-[7.5px] leading-tight text-neutral-500">{[draft.phone, draft.email].filter(Boolean).join(' · ')}</span>}
      </div>}
      <div className="absolute flex flex-col gap-[3.5%] border border-dashed border-brand/70 bg-brand-soft/40 p-[3%]" style={box}>
        <span className="h-[3.2%] w-2/5 rounded-[2px]" style={{ backgroundColor: color ?? '#171717' }} />
        {[96, 100, 92, 100, 70, 0, 100, 94, 100, 58].map((width, index) => width ? <span key={index} className="h-[1.6%] rounded-[2px] bg-neutral-300" style={{ width: `${width}%` }} /> : <span key={index} className="h-[1%]" />)}
      </div>
    </div>
    <figcaption className="text-[12.5px] text-muted-foreground">{paper ? 'A área tracejada é onde o texto entra no seu papel timbrado.' : 'Sem papel timbrado, o cabeçalho é montado com a logo e os dados abaixo.'}</figcaption>
  </figure>;
}

/** Escritório > Marca: what every PDF the office exports looks like. */
export function OfficeBrand() {
  const [profile, setProfile] = useState<OfficeProfileCard | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<Busy>('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const logoRef = useRef<HTMLInputElement>(null);
  const paperRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/office/profile', { cache: 'no-store' })
      .then(async response => { if (!response.ok) throw new Error(await errorMessage(response, 'Não foi possível abrir a marca do escritório.')); return response.json() as Promise<{ officeProfile: OfficeProfileCard }>; })
      .then(({ officeProfile }) => { if (active) { setProfile(officeProfile); setDraft(draftOf(officeProfile)); } })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Não foi possível abrir a marca do escritório.'); });
    return () => { active = false; };
  }, []);

  /** An image goes up on its own; what is typed in the form stays as it is. */
  async function image(kind: 'logo' | 'letterhead', file: File | null) {
    const paper = kind === 'letterhead';
    if (file && file.size > (paper ? officeLetterheadMaxBytes : officeLogoMaxBytes)) { setError(paper ? 'O papel timbrado precisa ter até 2 MB.' : 'A logo precisa ter até 512 KB.'); return; }
    setBusy(paper ? 'paper' : 'logo'); setError(''); setNotice('');
    try {
      const body = file ? new FormData() : undefined;
      if (file) body!.set('file', file);
      const response = await fetch(`/api/office/${kind}`, { method: file ? 'PUT' : 'DELETE', body, cache: 'no-store' });
      if (!response.ok) throw new Error(await errorMessage(response, 'Não foi possível concluir. Tente novamente.'));
      const { officeProfile } = await response.json() as { officeProfile: OfficeProfileCard };
      setProfile(officeProfile);
      setNotice(paper ? (file ? 'Papel timbrado atualizado.' : 'Papel timbrado removido.') : file ? 'Logo atualizada.' : 'Logo removida.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível concluir. Tente novamente.'); }
    finally { setBusy(''); if (logoRef.current) logoRef.current.value = ''; if (paperRef.current) paperRef.current.value = ''; }
  }

  async function save() {
    if (!draft) return false;
    setBusy('save'); setError(''); setNotice('');
    try {
      const response = await fetch('/api/office/profile', { method: 'PATCH', headers: { 'content-type': 'application/json' }, cache: 'no-store', body: JSON.stringify(draft) });
      if (!response.ok) throw new Error(await errorMessage(response, 'Não foi possível salvar a marca.'));
      const { officeProfile } = await response.json() as { officeProfile: OfficeProfileCard };
      setProfile(officeProfile); setDraft(draftOf(officeProfile)); setNotice('Marca salva.');
      return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a marca.'); return false; }
    finally { setBusy(''); }
  }

  async function sample() {
    if (!await save()) return;
    setBusy('sample');
    try {
      const response = await fetch('/api/office/brand-sample', { cache: 'no-store' });
      if (!response.ok) throw new Error(await errorMessage(response, 'Não foi possível gerar o PDF de exemplo.'));
      const url = URL.createObjectURL(await response.blob());
      const link = Object.assign(document.createElement('a'), { href: url, download: 'exemplo-da-marca.pdf' });
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível gerar o PDF de exemplo.'); }
    finally { setBusy(''); }
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(current => current ? { ...current, [key]: value } : current);
  const margin = (key: 'letterheadTop' | 'letterheadBottom' | 'letterheadSide', label: string, range: { min: number; max: number }) => <div className="grid gap-1.5">
    <Label htmlFor={`brand-${key}`}>{label}</Label>
    <Input id={`brand-${key}`} type="number" inputMode="numeric" min={range.min} max={range.max} step={1} value={draft?.[key] ?? ''}
      onChange={event => { const value = Math.round(Number(event.target.value)); if (Number.isFinite(value)) set(key, Math.min(range.max, Math.max(0, value))); }}
      onBlur={() => { if (draft) set(key, Math.min(range.max, Math.max(range.min, draft[key]))); }} />
  </div>;
  const text = (key: 'societyRegistration' | 'address' | 'phone' | 'email' | 'website', label: string, maxLength: number, type = 'text') => <div className="grid gap-1.5">
    <Label htmlFor={`brand-${key}`}>{label}</Label>
    <Input id={`brand-${key}`} type={type} maxLength={maxLength} value={draft?.[key] ?? ''} onChange={event => set(key, event.target.value)} />
  </div>;
  const section = 'grid gap-4 border-t border-border pt-6';
  const heading = 'text-[17px] tracking-[-0.01em]';
  const hint = 'text-[13px] leading-relaxed text-muted-foreground';

  return <CanvasPage className="gap-5 md:gap-5">
    <header className="flex items-center gap-3"><h1 className={`${viewTitle} min-w-0 flex-1`}>Escritório</h1></header>
    <OfficeNavigation module="office" view="brand" />
    {!profile || !draft ? (error ? <InlineError message={error} /> : <p role="status" className="text-sm text-muted-foreground">Carregando a marca…</p>) :
      <div className="grid min-w-0 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(220px,300px)]">
        <form className="grid min-w-0 content-start gap-8" onSubmit={event => { event.preventDefault(); void save(); }}>
          <p className={`${hint} max-w-[62ch]`}>Os PDFs que a Justisia gera para o escritório (minutas, contratos, propostas) saem com esta marca.</p>

          <section aria-labelledby="brand-logo" className="grid gap-4">
            <h2 id="brand-logo" className={heading}>Logo</h2>
            <div className="flex flex-wrap items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {profile.logoUrl ? <img src={profile.logoUrl} alt={`Logo de ${profile.officeName}`} className="h-12 w-auto max-w-[220px] object-contain" />
                : <span className={hint}>Nenhuma logo enviada.</span>}
              <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={event => void image('logo', event.target.files?.[0] ?? null)} />
              <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => logoRef.current?.click()}>
                {busy === 'logo' ? <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <UploadSimpleIcon aria-hidden="true" />}{profile.hasLogo ? 'Trocar logo' : 'Enviar logo'}
              </Button>
              {profile.hasLogo && <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => void image('logo', null)}><TrashIcon aria-hidden="true" />Remover</Button>}
            </div>
            <p className={hint}>PNG, JPEG ou WebP, até 512 KB. A logo sai nas proporções do arquivo, sem ser esticada.</p>
          </section>

          <section aria-labelledby="brand-color" className={section}>
            <h2 id="brand-color" className={heading}>Cor</h2>
            <div className="flex flex-wrap items-end gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="brand-color-hex">Cor dos títulos</Label>
                <div className="flex items-center gap-2">
                  <input type="color" aria-label="Escolher a cor" value={/^#[0-9A-Fa-f]{6}$/.test(draft.brandColor) ? draft.brandColor : '#171717'} onChange={event => set('brandColor', event.target.value.toUpperCase())}
                    className="size-9 shrink-0 cursor-pointer rounded-[7px] border border-input bg-background p-1 max-md:size-11" />
                  <Input id="brand-color-hex" className="w-32 font-mono" placeholder="#1452AE" maxLength={7} value={draft.brandColor} onChange={event => set('brandColor', event.target.value.trim())}
                    aria-invalid={draft.brandColor !== '' && !/^#[0-9A-Fa-f]{6}$/.test(draft.brandColor) || undefined} />
                </div>
              </div>
              {draft.brandColor && <Button type="button" variant="ghost" onClick={() => set('brandColor', '')}>Usar preto</Button>}
            </div>
          </section>

          <section aria-labelledby="brand-paper" className={section}>
            <h2 id="brand-paper" className={heading}>Papel timbrado</h2>
            <p className={`${hint} max-w-[62ch]`}>Envie a página A4 do seu papel timbrado como imagem. No Canva: Compartilhar, Baixar, PNG. Com ele, os PDFs usam a sua página inteira e o texto entra na área que você definir.</p>
            <div className="flex flex-wrap items-center gap-3">
              <input ref={paperRef} type="file" accept="image/png,image/jpeg" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={event => void image('letterhead', event.target.files?.[0] ?? null)} />
              <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => paperRef.current?.click()}>
                {busy === 'paper' ? <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <UploadSimpleIcon aria-hidden="true" />}{profile.hasLetterhead ? 'Trocar papel timbrado' : 'Enviar papel timbrado'}
              </Button>
              {profile.hasLetterhead && <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => void image('letterhead', null)}><TrashIcon aria-hidden="true" />Remover</Button>}
            </div>
            {profile.hasLetterhead && <div className="grid gap-4 sm:grid-cols-3">
              {margin('letterheadTop', 'Margem de cima (mm)', letterheadMargin.top)}
              {margin('letterheadBottom', 'Margem de baixo (mm)', letterheadMargin.bottom)}
              {margin('letterheadSide', 'Margens laterais (mm)', letterheadMargin.side)}
            </div>}
          </section>

          <section aria-labelledby="brand-header" className={section}>
            <h2 id="brand-header" className={heading}>Cabeçalho e rodapé</h2>
            {profile.hasLetterhead && <p className={hint}>Com papel timbrado, o cabeçalho e o rodapé são os da sua página. Estes dados continuam valendo para o Word e para a Justisia citar o escritório.</p>}
            <div className="grid gap-1.5 sm:max-w-md">
              <Label htmlFor="brand-variant">Formato do cabeçalho</Label>
              <select id="brand-variant" className={selectClass} value={draft.headerVariant} onChange={event => set('headerVariant', event.target.value as OfficeHeaderVariant)}>
                {HEADER_VARIANTS.map(variant => <option key={variant} value={variant}>{variantLabels[variant]}</option>)}
              </select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {text('societyRegistration', 'Registro da sociedade na OAB', 80)}
              {text('phone', 'Telefone', 40, 'tel')}
              {text('email', 'E-mail', 160, 'email')}
              {text('website', 'Site', 160)}
            </div>
            {text('address', 'Endereço', 240)}
            <div className="grid gap-1.5">
              <Label htmlFor="brand-footer">Texto do rodapé</Label>
              <Textarea id="brand-footer" maxLength={240} value={draft.footerText} onChange={event => set('footerText', event.target.value)} />
            </div>
          </section>

          {error && <InlineError message={error} />}
          {notice && !error && <p role="status" className="text-[13.5px] text-success-ink">{notice}</p>}
          <div className="flex flex-wrap gap-2 border-t border-border pt-5">
            <Button type="submit" disabled={Boolean(busy)}>{busy === 'save' ? 'Salvando…' : 'Salvar marca'}</Button>
            <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => void sample()}>
              {busy === 'sample' ? <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <DownloadSimpleIcon aria-hidden="true" />}Salvar e baixar um PDF de exemplo
            </Button>
          </div>
        </form>
        <aside aria-label="Prévia da página" className="min-w-0 max-lg:max-w-[300px] lg:sticky lg:top-6 lg:self-start"><PagePreview profile={profile} draft={draft} /></aside>
      </div>}
  </CanvasPage>;
}
