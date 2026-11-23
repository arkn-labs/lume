import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { localDate } from '@k5/contracts/agenda';
import type { OabJob, OabPublication, OabWatch } from '@k5/contracts/judicial/oab-publications';
import { actLabel, courtLine, formatCnj, processTitle, type ProcessGroup } from '@k5/contracts/judicial/publication-display';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

const jobProblems: Partial<Record<OabJob['status'], string>> = {
  failed: 'A última consulta ao DJEN falhou.', cancelled: 'A consulta foi cancelada.', quarantined: 'A resposta do DJEN precisa de revisão.',
};
const watchLabels: Record<OabWatch['status'], string> = { active: 'Ativo', paused: 'Pausado', suspended: 'Suspenso', cancelled: 'Encerrado' };

export const registration = (value: { oabNumber: string; uf: string }) => `OAB ${value.oabNumber}/${value.uf}`;
export const waiting = (job: OabJob | null | undefined) => job?.status === 'queued' || job?.status === 'running';
const dateOnly = (value: string | null) => (value ? new Date(value.length <= 10 ? `${value}T12:00:00Z` : value).toLocaleDateString('pt-BR') : '—');
const dateTime = (value: string) => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const shortDateTime = (value: string | number) => new Date(value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** "Hoje", "Ontem" or the date, as the web's headings of the days. */
export function dayLabel(day: string, today: string) {
  if (day === today) return 'Hoje';
  const yesterday = new Date(`${today}T12:00:00`);
  yesterday.setDate(yesterday.getDate() - 1);
  return day === localDate(yesterday) ? 'Ontem' : dateOnly(day);
}

/** Only trouble with the collection, in one line: it is running, it failed or it is partial. A finished one says nothing. */
export function JobStatus({ job }: { job: OabJob | null | undefined }) {
  const colors = useColors();
  if (!job) return null;
  if (waiting(job)) return <Text accessibilityRole="text" style={{ color: colors.mutedForeground, fontSize: 14 }}>Consultando o DJEN…</Text>;
  const problem = job.errorMessage ?? jobProblems[job.status];
  if (problem) return <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{problem}</AlertText>;
  const notes = [
    !job.coverage.complete ? 'Cobertura incompleta: as publicações abaixo podem não ser todas as do período.' : '',
    job.coverage.rejected > 0 ? `${job.coverage.rejected} registro(s) da fonte não puderam ser interpretados.` : '',
  ].filter(Boolean);
  return notes.length ? <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{notes.join(' ')}</Text> : null;
}

/** One act: its name, which opens the text, and when it was made available, published and collected. */
function PublicationItem({ publication }: { publication: OabPublication }) {
  const colors = useColors();
  const [shown, setShown] = useState(false);
  const revision = publication.revisionKind === 'errata' ? 'Errata' : publication.revisionKind === 'republication' ? 'Republicação' : null;
  const act = `${actLabel(publication)}${revision ? ` · ${revision}` : ''}`;
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: shown }} accessibilityLabel={`${act}, ${shown ? 'ocultar texto' : 'ler'}`} onPress={() => setShown(value => !value)}
        style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, borderRadius: 6, backgroundColor: pressed ? colors.accent : 'transparent' })}>
        <Text style={{ color: colors.mutedForeground, fontSize: 13, width: 14 }}>{shown ? '▾' : '▸'}</Text>
        <Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 15 }}>{act}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{shown ? 'Ocultar texto' : 'Ler'}</Text>
      </Pressable>
      {shown ? (
        <View style={{ gap: 8, paddingLeft: 26, paddingBottom: 12, paddingTop: 2 }}>
          <Text selectable style={{ color: colors.foreground, fontSize: 15, lineHeight: 22 }}>{publication.body}</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>
            Disponibilizada em {dateOnly(publication.madeAvailableOn)}{publication.publishedOn ? ` · publicada em ${dateOnly(publication.publishedOn)}` : ''} · coletada em {dateTime(publication.collectedAt)} · DJEN/CNJ
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** One proceeding: its name, number and court, then each act published for it that day. */
export function ProcessBlock({ group, recent }: { group: ProcessGroup<OabPublication>; recent: boolean }) {
  const colors = useColors();
  const first = group.publications[0];
  if (!first) return null;
  const line = [formatCnj(group.cnjNumber), courtLine(first)].filter(Boolean).join(' · ');
  return (
    <View style={{ gap: 2, paddingHorizontal: 16, paddingVertical: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {recent ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand }} /> : null}
        <Text selectable style={{ flex: 1, color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{processTitle(first)}</Text>
      </View>
      {line ? <Text selectable style={{ color: colors.mutedForeground, fontSize: 13, fontVariant: ['tabular-nums'] }}>{line}</Text> : null}
      <View style={{ marginTop: 4 }}>{group.publications.map(publication => <PublicationItem key={publication.id} publication={publication} />)}</View>
    </View>
  );
}

function TextButton({ label, accessibilityLabel, disabled, onPress }: { label: string; accessibilityLabel: string; disabled: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} hitSlop={4}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, opacity: disabled ? 0.45 : pressed ? 0.6 : 1 })}>
      <Text style={{ color: colors.brandInk, fontSize: 15, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );
}

/** A watched OAB in "Acompanhamento": its situation, the last and next collection, and Pausar or Retomar and Encerrar. */
export function WatchRow({ watch, available, busy, onChange }: {
  watch: OabWatch; available: boolean; busy: boolean; onChange: (watch: OabWatch, status: 'active' | 'paused' | 'cancelled') => void;
}) {
  const colors = useColors();
  const active = watch.status === 'active';
  const when = [
    watch.lastSuccessAt ? `Última coleta ${shortDateTime(watch.lastSuccessAt)}` : 'Nenhuma coleta concluída',
    active ? `próxima ${shortDateTime(watch.nextRunAt)}` : '',
  ].filter(Boolean).join(' · ');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, paddingRight: 6, paddingVertical: 10 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: colors.foreground, fontSize: 16 }}>
          <Text style={{ fontWeight: '500' }}>{registration(watch)}</Text>
          <Text style={{ color: colors.mutedForeground }}> · {watchLabels[watch.status]}</Text>
        </Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{when}</Text>
        {watch.suspendedReason ? <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{watch.suspendedReason}</Text> : null}
      </View>
      <TextButton label={active ? 'Pausar' : 'Retomar'} accessibilityLabel={`${active ? 'Pausar' : 'Retomar'} ${registration(watch)}`}
        disabled={busy || (!available && !active)} onPress={() => onChange(watch, active ? 'paused' : 'active')} />
      <TextButton label="Encerrar" accessibilityLabel={`Encerrar ${registration(watch)}`} disabled={busy} onPress={() => onChange(watch, 'cancelled')} />
    </View>
  );
}
