import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { referenceAssessmentLine, researchReferencePurposeLabels, type ResearchReferencePurpose } from '@k5/contracts/research/case-references';
import { AlertText } from '@/components/alert-text';
import { ChoiceField } from '@/components/choice-field';
import { QuietButton } from '@/components/portal/portal-kit';
import { TextField } from '@/components/text-field';
import { requestError } from '@/lib/checked-request';
import { listCaseReferences, removeCaseReference, updateCaseReference, useResearchRelease, type Reference } from '@/lib/research';
import { useColors } from '@/lib/theme';

const NOTES_LENGTH = 4000;
const purposes = (Object.keys(researchReferencePurposeLabels) as ResearchReferencePurpose[]).map(value => ({ value, label: researchReferencePurposeLabels[value] }));
const pinnedOn = (value: string) => {
  const date = new Date(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('pt-BR');
};

/** The case's "Referências", only where Pesquisa is released, as the web's module. */
export function CaseReferencesSection({ caseId, revision }: { caseId: string; revision: number }) {
  const released = useResearchRelease();
  return released ? <CaseReferences caseId={caseId} revision={revision} /> : null;
}

/** The judgments pinned to the case, as the web's case references: each opens in the reader; its purpose and note can change, or the link go. */
function CaseReferences({ caseId, revision }: { caseId: string; revision: number }) {
  const colors = useColors();
  const [references, setReferences] = useState<Reference[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    // A request superseded by another case or revision must not overwrite the newer answer.
    let current = true;
    listCaseReferences(caseId)
      .then(found => { if (current) { setReferences(found); setError(''); } })
      .catch(cause => { if (current) setError(requestError(cause)); });
    return () => { current = false; };
  }, [caseId, revision]);

  const replace = (next: Reference) => setReferences(current => current?.map(item => (item.id === next.id ? next : item)) ?? null);
  const drop = (id: string) => setReferences(current => current?.filter(item => item.id !== id) ?? null);
  return (
    <View style={{ gap: 4, paddingTop: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 }}>
        <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13, fontWeight: '600' }}>Referências</Text>
        <QuietButton bare label="Pesquisar julgados" onPress={() => router.navigate('/pesquisas')} />
      </View>
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14, paddingHorizontal: 16 }}>{error}</AlertText> : null}
      {!references && !error ? <ActivityIndicator accessibilityLabel="Carregando referências…" color={colors.brand} style={{ paddingVertical: 12 }} /> : null}
      {references?.length === 0 ? <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingHorizontal: 16, paddingVertical: 8 }}>Nenhum julgado vinculado a este caso.</Text> : null}
      {references?.map((reference, index) => (
        <View key={reference.id}>
          {index ? <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 16 }} /> : null}
          <ReferenceRow reference={reference} onChange={replace} onRemove={drop} />
        </View>
      ))}
    </View>
  );
}

function ReferenceRow({ reference, onChange, onRemove }: { reference: Reference; onChange: (next: Reference) => void; onRemove: (id: string) => void }) {
  const colors = useColors();
  const [editing, setEditing] = useState(false);
  const [purpose, setPurpose] = useState(reference.purpose);
  const [notes, setNotes] = useState(reference.notes);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const material = reference.material;
  const meta = `${material?.tribunal ?? 'Fonte indisponível'}${material?.caseNumber ? ` · ${material.caseNumber}` : ''} · ${material?.kind === 'full_text' ? 'Inteiro teor' : 'Ementa'} · versão fixada em ${pinnedOn(reference.createdAt)}`;
  const small = { color: colors.mutedForeground, fontSize: 13, lineHeight: 18 } as const;

  async function save() {
    setBusy(true); setError('');
    try {
      onChange(await updateCaseReference(reference, { purpose, ...(reference.notesState === 'visible' ? { notes: notes.trim() } : {}) }));
      setEditing(false);
    } catch (cause) {
      setError(requestError(cause));
    } finally {
      setBusy(false);
    }
  }

  // The draft starts from the reference as it is now, so a reload in between never sends older text back.
  function toggleEditing() {
    if (!editing) {
      setPurpose(reference.purpose);
      setNotes(reference.notes);
    }
    setEditing(!editing);
  }

  async function remove() {
    setBusy(true); setError('');
    try {
      await removeCaseReference(reference);
      onRemove(reference.id);
    } catch (cause) {
      setError(requestError(cause));
      setBusy(false);
    }
  }

  const confirmRemove = () => Alert.alert('Remover esta referência?', 'O julgado continua no acervo. A versão já usada em minutas permanece no histórico delas.', [
    { text: 'Cancelar', style: 'cancel' }, { text: 'Remover', style: 'destructive', onPress: () => void remove() },
  ]);

  return (
    <View style={{ paddingVertical: 10, gap: 6 }}>
      <Pressable accessibilityRole="link" accessibilityLabel={`${material?.title ?? 'Material indisponível'}, ${meta}, ${researchReferencePurposeLabels[reference.purpose]}`}
        disabled={!material} onPress={() => material && router.push({ pathname: '/julgado/[id]', params: { id: material.judgmentId } })}
        style={({ pressed }) => ({ paddingHorizontal: 16, paddingVertical: 4, gap: 2, backgroundColor: pressed ? colors.accent : 'transparent' })}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Text style={{ flex: 1, color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{material?.title ?? 'Material indisponível'}</Text>
          <Text style={small}>{researchReferencePurposeLabels[reference.purpose]}</Text>
        </View>
        <Text style={small}>{meta}</Text>
      </Pressable>
      <View style={{ paddingHorizontal: 16, gap: 6 }}>
        <Text style={small}>{referenceAssessmentLine(reference)}</Text>
        {material && !material.localAllowed ? <Text style={small}>A fonte restringiu o acesso a este material.</Text> : null}
        {reference.notes && !editing ? <Text style={{ color: colors.foreground, fontSize: 15, lineHeight: 21 }}>{reference.notes}</Text> : null}
        {reference.notesState === 'withheld' ? <Text style={small}>Anotação restrita. Você pode alterar a finalidade sem substituir o texto.</Text> : null}
        {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          <QuietButton bare label={editing ? 'Fechar edição' : 'Editar anotação e finalidade'} onPress={toggleEditing} />
          <QuietButton bare label="Remover vínculo" disabled={busy} onPress={confirmRemove} />
        </View>
        {editing ? (
          <View style={{ gap: 12 }}>
            <ChoiceField label="Finalidade" value={purpose} options={purposes} onChange={next => setPurpose(next as ResearchReferencePurpose)} />
            <TextField label="Anotação do caso" multiline editable={reference.notesState === 'visible'} value={notes} maxLength={NOTES_LENGTH}
              style={{ minHeight: 80, textAlignVertical: 'top', paddingTop: 12 }} onChangeText={setNotes} />
            <QuietButton label={busy ? 'Salvando…' : 'Salvar referência'} disabled={busy} onPress={() => void save()} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
