import { useState } from 'react';
import { View } from 'react-native';
import {
  KNOWLEDGE_OVER_BUDGET, alwaysReadChars, defaultKnowledgeMode, knowledgeEntries, knowledgeUsage,
  type Knowledge, type KnowledgeCandidate, type KnowledgeScope, type KnowledgeSettings,
} from '@k5/contracts/agent-knowledge';
import { AlertText } from '@/components/alert-text';
import { MenuSheet } from '@/components/choice-field';
import { PrimaryButton } from '@/components/primary-button';
import { QuietButton } from '@/components/portal/portal-kit';
import { KnowledgeRow } from '@/components/profile/knowledge-row';
import { EmptyState, SettingsSection, UsageBar } from '@/components/profile/lume-settings-parts';
import { ApiRequestError } from '@/lib/api';
import { addKnowledge } from '@/lib/knowledge';
import { useColors } from '@/lib/theme';

const candidateLabel = (candidate: KnowledgeCandidate) => candidate.caseName ? `${candidate.name} · ${candidate.caseName}` : candidate.name;

/** Personalizar Lume → Conhecimento: the Cofre documents the Lume consults; a document added here is the person's. */
export function KnowledgeSection({ initial }: { initial: KnowledgeSettings }) {
  const colors = useColors();
  const [state, setState] = useState(initial);
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const entries = knowledgeEntries(state);
  const used = alwaysReadChars(entries);
  const available = state.candidates.filter(candidate => !entries.some(({ item }) => item.documentId === candidate.id));
  const replace = (scope: KnowledgeScope, update: (items: Knowledge[]) => Knowledge[]) =>
    setState(current => ({ ...current, [scope]: update(current[scope]) }));

  async function add(candidate: KnowledgeCandidate) {
    setAdding(true);
    setError('');
    try {
      const knowledge = await addKnowledge(candidate.id, defaultKnowledgeMode(candidate.characters));
      replace('personal', list => [...list, knowledge]);
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível adicionar o documento.');
    } finally {
      setAdding(false);
    }
  }

  const addLabel = available.length ? 'Adicionar do Cofre' : 'Nenhum outro documento no Cofre';
  const addButton = entries.length
    ? <QuietButton label={adding ? 'Adicionando…' : addLabel} disabled={adding || !available.length} onPress={() => setPicking(true)} />
    : <PrimaryButton label={addLabel} busyLabel="Adicionando…" busy={adding} disabled={!available.length} onPress={() => setPicking(true)} />;

  return (
    <SettingsSection title="Conhecimento" description="Documentos do Cofre que o Lume consulta. Para cada um, escolha se ele é lido em toda conversa ou só consultado quando o assunto pede."
      meter={<UsageBar label="Leitura fixa" used={used} limit={state.budget} valueText={knowledgeUsage(used, state.budget)} caption={used > state.budget ? KNOWLEDGE_OVER_BUDGET : undefined} />}>
      {entries.length === 0 ? (
        <EmptyState title="Nenhum documento ainda" action={addButton}>
          Adicione manuais de redação, modelos ou contratos do escritório. O Lume passa a consultá-los para responder e redigir no seu padrão, sem que você precise anexar de novo a cada conversa.
        </EmptyState>
      ) : (
        <View style={{ gap: 12 }}>
          {entries.map(entry => (
            <KnowledgeRow key={entry.item.documentId} entry={entry}
              onSaved={(scope, next) => replace(scope, list => list.map(item => item.id === next.id ? next : item))}
              onRemoved={(scope, id) => replace(scope, list => list.filter(item => item.id !== id))} />
          ))}
          {addButton}
        </View>
      )}
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
      <MenuSheet label="Adicionar do Cofre" open={picking} onClose={() => setPicking(false)}
        items={available.map(candidate => ({ label: candidateLabel(candidate), run: () => void add(candidate) }))} />
    </SettingsSection>
  );
}
