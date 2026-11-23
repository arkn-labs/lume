import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import {
  currentTemplate, otherTemplateCandidates, templateCandidateLabel, templateStatus,
  type TemplateSettings, type TemplateView,
} from '@k5/contracts/agent-templates';
import { AlertText } from '@/components/alert-text';
import { MenuSheet } from '@/components/choice-field';
import { PrimaryButton } from '@/components/primary-button';
import { QuietButton } from '@/components/portal/portal-kit';
import { EmptyState, SettingsSection } from '@/components/profile/lume-settings-parts';
import { ApiRequestError } from '@/lib/api';
import { chooseTemplate } from '@/lib/templates';
import { useColors } from '@/lib/theme';

/** Personalizar Lume → Modelo de documento: the Word with the letterhead the Lume's documents are exported with. */
export function TemplateSection({ initial }: { initial: TemplateSettings }) {
  const colors = useColors();
  const [state, setState] = useState(initial);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = currentTemplate(state);
  const available = otherTemplateCandidates(state.candidates, current);

  async function choose(documentId: string | null) {
    setBusy(true);
    setError('');
    try {
      const templates = await chooseTemplate(documentId);
      setState(previous => ({ ...previous, ...templates }));
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível salvar o modelo.');
    } finally {
      setBusy(false);
    }
  }

  const emptyLabel = current ? 'Nenhum outro .docx no Cofre' : 'Nenhum .docx no Cofre';
  const pickLabel = available.length ? (current ? 'Trocar por outro do Cofre' : 'Escolher do Cofre') : emptyLabel;
  const pickButton = current
    ? <QuietButton label={busy ? 'Salvando…' : pickLabel} disabled={busy || !available.length} onPress={() => setPicking(true)} />
    : <PrimaryButton label={pickLabel} busyLabel="Salvando…" busy={busy} disabled={!available.length} onPress={() => setPicking(true)} />;

  return (
    <SettingsSection title="Modelo de documento" description="O Word com o timbrado do escritório. Documentos e minutas do Lume saem nele ao exportar, quando nenhum outro modelo foi escolhido."
      meter={<Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{current ? 'Timbrado em uso' : 'Sem timbrado'}</Text>}>
      {current ? (
        <View style={{ gap: 12 }}>
          <TemplateRow template={current} busy={busy} onRemove={() => void choose(null)} />
          {pickButton}
        </View>
      ) : (
        <EmptyState title="Nenhum timbrado definido" action={pickButton}>
          Sem um modelo, os documentos saem em Word sem cabeçalho nem rodapé. Escolha o .docx do escritório no Cofre e minutas e documentos do Lume já saem com o seu timbrado.
        </EmptyState>
      )}
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
      <MenuSheet label="Escolher do Cofre" open={picking} onClose={() => setPicking(false)}
        items={available.map(candidate => ({ label: templateCandidateLabel(candidate), run: () => void choose(candidate.id) }))} />
    </SettingsSection>
  );
}

/** The template in use: its name, its processing state and the way to take it out. */
function TemplateRow({ template, busy, onRemove }: { template: TemplateView; busy: boolean; onRemove: () => void }) {
  const colors = useColors();
  return (
    <View style={{ gap: 10, borderRadius: tokens.radii.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 16 }}>
      <View style={{ gap: 2 }}>
        <Text numberOfLines={2} style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{template.name}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{templateStatus(template)}</Text>
      </View>
      <QuietButton bare label={busy ? 'Aguarde…' : 'Remover'} accessibilityLabel={`Remover ${template.name}`} disabled={busy} onPress={onRemove} />
    </View>
  );
}
