import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native';
import { localDate } from '@k5/contracts/agenda';
import { money, type HonorariosOptions } from '@k5/contracts/honorarios';
import { oabCatalog } from '@k5/contracts/honorarios-catalog';
import { feeUfLabels, priceFees, type FeePricing, type FeeQuote } from '@k5/contracts/honorarios-quotes';
import { ChoiceField, type Option } from '@/components/choice-field';
import { PricingSummary } from '@/components/honorarios/pricing-summary';
import { AllocationFields, ComponentFields } from '@/components/honorarios/quote-parts';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { honorariosOptions } from '@/lib/honorarios';
import { saveQuote } from '@/lib/honorarios-quotes';
import { newPortalKey } from '@/lib/portal';
import { emptyComponent, initialFields, quoteTerms, type ComponentDraft, type QuoteFields } from '@/lib/quote-draft';
import { useColors } from '@/lib/theme';

const MAX_COMPONENTS = 20;
const multiline = { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 } as const;
const HTTPS = /^https:\/\//i;
const ufOptions = (['PE', 'RS'] as const).map(value => ({ value, label: feeUfLabels[value] }));

function referenceOptions(uf: QuoteFields['uf']): Option[] {
  return [{ value: '', label: 'Outra atividade, consultar tabela integral' }, ...oabCatalog.filter(item => item.uf === uf).map(item => ({ value: item.id, label: `${item.code} · ${item.area} · ${item.label}` }))];
}

/** The chosen activity of the OAB table: the published amount, the rule and the page it is on. */
function ReferenceNote({ referenceId }: { referenceId: string }) {
  const colors = useColors();
  const reference = oabCatalog.find(item => item.id === referenceId);
  if (!reference) return null;
  return (
    <View style={{ gap: 8, borderRadius: 8, backgroundColor: colors.muted, paddingHorizontal: 14, paddingVertical: 12 }}>
      <Text selectable style={{ color: colors.foreground, fontSize: 15 }}>{money(reference.fixedCents)}{reference.percent ? ` · referência percentual: ${reference.percent}` : ''}</Text>
      <Text selectable style={{ color: colors.foreground, fontSize: 15 }}>{reference.rule}</Text>
      <Pressable accessibilityRole="link" onPress={() => { if (HTTPS.test(reference.source)) Linking.openURL(reference.source).catch(() => undefined); }} hitSlop={4}>
        <Text style={{ color: colors.brandInk, fontSize: 15, textDecorationLine: 'underline' }}>Abrir OAB-{reference.uf}, edição 2026, página {reference.page}</Text>
      </Pressable>
      <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Referência consultada em 04/10/2026. Confira vigência e enquadramento. As colunas da tabela não são somadas automaticamente.</Text>
    </View>
  );
}

/**
 * The web's proposal editor, in the screen's place: the title, the client and the case, the state and date of the
 * service, the OAB activity, the scope and payment terms, the components, the split and the reasons. "Conferir
 * composição" prices it here, as the web does; saving sends it to the server, which prices it again. The same fields
 * retried keep their idempotency key.
 */
export function QuoteEditor({ seed, back, saved }: { seed: FeeQuote | null; back: () => void; saved: (quote: FeeQuote) => void }) {
  const colors = useColors();
  const [options, setOptions] = useState<HonorariosOptions | null>(null);
  const [loadFailure, setLoadFailure] = useState('');
  const [title, setTitle] = useState(seed?.title ?? 'Proposta de honorários');
  const [clientId, setClientId] = useState(seed?.clientId ?? '');
  const [caseId, setCaseId] = useState(seed?.caseId ?? '');
  const [fields, setFields] = useState<QuoteFields>(() => initialFields(seed, localDate(new Date())));
  const [preview, setPreview] = useState<FeePricing | null>(seed?.pricing ?? null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    let live = true;
    honorariosOptions('create')
      .then(found => { if (live) setOptions(found); })
      .catch(cause => { if (live) setLoadFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar os clientes e os casos.'); });
    return () => { live = false; };
  }, []);

  const touched = () => { setPreview(null); setError(''); };
  const edit = (patch: Partial<QuoteFields>) => { setFields(current => ({ ...current, ...patch })); touched(); };
  const editComponent = (index: number, patch: Partial<ComponentDraft>) => edit({ components: fields.components.map((item, at) => (at === index ? { ...item, ...patch } : item)) });

  async function submit(save: boolean) {
    if (running.current) return;
    setError('');
    const result = quoteTerms(title, fields);
    if ('error' in result) return setError(result.error);
    try {
      setPreview(priceFees(result.terms));
    } catch (cause) {
      return setError(cause instanceof Error ? cause.message : 'Confira a proposta.');
    }
    if (!save) return;
    if (!clientId) return setError('Selecione o cliente antes de salvar.');
    const draft = { ...(seed ? { id: seed.id } : {}), expectedVersion: seed?.version ?? 0, title: title.trim(), clientId, caseId: caseId || null, terms: result.terms };
    const fingerprint = JSON.stringify(draft);
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, key: newPortalKey() };
    running.current = true; setBusy(true);
    try {
      saved(await saveQuote(draft, attempt.current.key));
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível salvar.');
    } finally {
      running.current = false; setBusy(false);
    }
  }

  if (loadFailure) return <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.foreground, fontSize: 16 }}>{loadFailure}</Text>;
  if (!options) return <ActivityIndicator accessibilityLabel="Abrindo o editor…" color={colors.brand} style={{ paddingVertical: 32 }} />;

  const clientOptions: Option[] = [{ value: '', label: 'Selecione um cliente' }, ...options.clients.map(item => ({ value: item.id, label: item.name }))];
  const caseOptions: Option[] = [{ value: '', label: 'Nenhum caso' }, ...options.cases.map(item => ({ value: item.id, label: item.name }))];
  const editable = !busy;
  return (
    <View style={{ gap: 18 }}>
      <View style={{ gap: 4 }}>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{seed ? `Revisão da versão ${seed.version}` : 'Nova proposta'}</Text>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>{seed ? seed.title : 'Nova proposta'}</Text>
      </View>
      <TextField label="Título da proposta" value={title} onChangeText={value => { setTitle(value); touched(); }} maxLength={180} editable={editable} />
      <ChoiceField label="Cliente" value={clientId} options={clientOptions} onChange={value => { setClientId(value); touched(); }} />
      <ChoiceField label="Caso (opcional)" value={caseId} options={caseOptions} onChange={value => { setCaseId(value); touched(); }} />
      <ChoiceField label="UF do serviço" value={fields.uf} options={ufOptions} onChange={value => { if ((value === 'PE' || value === 'RS') && value !== fields.uf) edit({ uf: value, referenceId: '' }); }} />
      <TextField label="Data de referência do serviço" value={fields.serviceOn} onChangeText={serviceOn => edit({ serviceOn })} placeholder="dd/mm/aaaa" maxLength={10} keyboardType="numbers-and-punctuation" editable={editable} />
      <ChoiceField label="Atividade na tabela OAB 2026" value={fields.referenceId} options={referenceOptions(fields.uf)} onChange={referenceId => edit({ referenceId })} />
      <ReferenceNote referenceId={fields.referenceId} />
      <TextField label="Escopo, atos e instâncias incluídos" value={fields.scope} onChangeText={scope => edit({ scope })} maxLength={4000} multiline style={multiline} editable={editable} />
      <TextField label="Condições de pagamento, despesas e hipótese de acordo" value={fields.paymentTerms} onChangeText={paymentTerms => edit({ paymentTerms })} maxLength={4000} multiline style={multiline} editable={editable} />

      <View style={{ gap: 16 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Composição dos honorários</Text>
        {fields.components.map((item, index) => (
          <ComponentFields key={index} index={index} item={item} removable={fields.components.length > 1} editable={editable}
            onChange={patch => editComponent(index, patch)} onRemove={() => edit({ components: fields.components.filter((_, at) => at !== index) })} />
        ))}
        <QuietButton label="Adicionar componente" disabled={!editable || fields.components.length >= MAX_COMPONENTS} onPress={() => edit({ components: [...fields.components, emptyComponent()] })} />
      </View>

      <AllocationFields allocations={fields.allocations} editable={editable} onChange={allocations => edit({ allocations })} />
      <TextField label="Justificativa e observações da precificação" value={fields.justification} onChangeText={justification => edit({ justification })} maxLength={2000} multiline style={multiline} editable={editable} />

      {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{error}</Text> : null}
      <PrimaryButton label="Salvar proposta" busyLabel="Salvando…" busy={busy} onPress={() => void submit(true)} />
      <QuietButton label="Conferir composição" disabled={busy} onPress={() => void submit(false)} />
      <QuietButton bare label="Voltar" disabled={busy} onPress={back} />
      {preview ? <PricingSummary pricing={preview} folded={false} /> : null}
    </View>
  );
}
