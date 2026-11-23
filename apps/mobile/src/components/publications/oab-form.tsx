import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/text';
import { localDate } from '@k5/contracts/agenda';
import { oabIdentitySchema, oabSearchInputSchema, ufSchema, type OabJob, type OabWatch } from '@k5/contracts/judicial/oab-publications';
import { ChoiceField } from '@/components/choice-field';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { civilDate, typedDate } from '@/lib/dates';
import { newPortalKey } from '@/lib/portal';
import { searchOab, watchOab } from '@/lib/publications';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

/** "Consultar OAB" searches a period once; "Acompanhar OAB" only asks for the inscription. */
export type OabFormMode = 'search' | 'watch';

const RECENT_DAYS = 6;
const ufOptions = ufSchema.options.map(value => ({ value, label: value }));
const failureOf = (cause: unknown) => (cause instanceof ApiRequestError ? cause.message : 'Não foi possível concluir. Tente novamente.');

/** The last seven days, today included, as the web's dialog opens. */
function recentPeriod() {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - RECENT_DAYS);
  return { from: typedDate(localDate(start)), to: typedDate(localDate(end)) };
}

/**
 * The web's OAB dialog, in the screen's place: the number and the state, and for a search the period (up to 31 days).
 * A search hands back its collection, which the screen follows until it ends; a watch hands back the watch.
 */
export function OabForm({ mode, available, defaultUf, back, searched, watched }: {
  mode: OabFormMode; available: boolean; defaultUf: string; back: () => void;
  searched: (job: OabJob, label: string) => void; watched: (watch: OabWatch) => void;
}) {
  const colors = useColors();
  const [oabNumber, setOabNumber] = useState('');
  const [uf, setUf] = useState(defaultUf);
  const [period, setPeriod] = useState(recentPeriod);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function search() {
    const from = civilDate(period.from);
    const to = civilDate(period.to);
    if (!from || !to) return setError('Informe as datas como dd/mm/aaaa.');
    const parsed = oabSearchInputSchema.safeParse({ oabNumber, uf, from, to, idempotencyKey: newPortalKey() });
    if (!parsed.success) {
      // A refine of a field reads "Invalid input" in zod 4; only the number's rule and the period's own say something useful.
      const issue = parsed.error.issues[0];
      return setError(issue && (issue.path.length === 0 || issue.path[0] === 'oabNumber') ? issue.message : 'Confira a OAB e o período.');
    }
    const value = await searchOab(parsed.data);
    searched(value.job, `OAB ${parsed.data.oabNumber}/${parsed.data.uf}`);
  }
  async function watch() {
    const parsed = oabIdentitySchema.safeParse({ oabNumber, uf });
    if (!parsed.success) return setError('Informe a OAB e a UF para acompanhar.');
    const value = await watchOab(parsed.data);
    watched(value.watch);
  }
  async function submit() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await (mode === 'watch' ? watch() : search());
    } catch (cause) {
      setError(failureOf(cause));
    } finally {
      setBusy(false);
    }
  }

  const edit = (set: (text: string) => void) => (text: string) => { set(text); setError(''); };
  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>{mode === 'watch' ? 'Acompanhar OAB' : 'Consultar OAB'}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>{mode === 'watch'
          ? 'O Lume consulta o DJEN algumas vezes ao dia, mesmo fechado, e traz as publicações novas desta inscrição.'
          : 'Busque as publicações de uma inscrição no DJEN em um período.'}</Text>
      </View>
      <TextField label="Número da OAB" value={oabNumber} onChangeText={edit(setOabNumber)} maxLength={20} autoCapitalize="characters" autoCorrect={false}
        autoComplete="off" placeholder="Número e letra, se houver" editable={!busy} />
      <ChoiceField label="UF" value={uf} options={ufOptions} onChange={value => { setUf(value); setError(''); }} />
      {mode === 'search' ? (
        <>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}><TextField label="Disponibilizadas de" value={period.from} onChangeText={edit(text => setPeriod(current => ({ ...current, from: text })))} placeholder="dd/mm/aaaa" maxLength={10} keyboardType="numbers-and-punctuation" editable={!busy} /></View>
            <View style={{ flex: 1 }}><TextField label="Até" value={period.to} onChangeText={edit(text => setPeriod(current => ({ ...current, to: text })))} placeholder="dd/mm/aaaa" maxLength={10} keyboardType="numbers-and-punctuation" editable={!busy} /></View>
          </View>
          <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Até 31 dias por busca.</Text>
        </>
      ) : null}
      {!available ? <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>O DJEN não está disponível agora.</Text> : null}
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
      <PrimaryButton label={mode === 'watch' ? 'Acompanhar esta OAB' : 'Buscar publicações'} busyLabel={mode === 'watch' ? 'Ativando…' : 'Consultando…'}
        busy={busy} disabled={!available} onPress={() => void submit()} />
      <QuietButton label="Cancelar" disabled={busy} onPress={back} />
    </View>
  );
}
