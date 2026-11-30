import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ProfileView } from '@k5/contracts/research/case-profile';
import { assessmentAllowsBypass, researchReferencePurposeLabels, type ResearchReferencePurpose } from '@k5/contracts/research/case-references';
import type { VaultCase } from '@k5/contracts/vault-case';
import { AlertText } from '@/components/alert-text';
import { ChoiceField, Choices } from '@/components/choice-field';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { AssessmentView } from '@/components/research/assessment-view';
import { FactRows, TextRows } from '@/components/research/profile-entries';
import { ResearchUnreleased } from '@/components/research/research-unreleased';
import { TextField } from '@/components/text-field';
import { listCaseFiles, listCases } from '@/lib/cases';
import { requestError } from '@/lib/checked-request';
import {
  addCaseReference, assessMaterial, getAssessment, getCaseProfile, getJudgment, listCaseReferences, newResearchKey, saveCaseProfile, useResearchRelease,
  type Assessment, type Judgment, type Reference,
} from '@/lib/research';
import { draftOf, emptyDraft, incompleteDraft, profileChange, sameDraft, withheld, type ProfileDraft } from '@/lib/research-profile';
import { useColors } from '@/lib/theme';
import { useOnView } from '@/lib/use-on-view';

/** The web reads a running comparison again every 3.5 s. */
const POLL_MS = 3500;
const NOTES_LENGTH = 4000;
const purposes = (Object.keys(researchReferencePurposeLabels) as ResearchReferencePurpose[]).map(value => ({ value, label: researchReferencePurposeLabels[value] }));

type CaseData = { profile: ProfileView | null; documents: { id: string; name: string }[]; references: Reference[] };

/**
 * "Adicionar ao caso", as the web's sheet over the reader: choose the case, review its factual profile, compare it with
 * the judgment's ementa or inteiro teor, then pin that version to the case with its purpose and a note. A comparison
 * that gives no verdict (off for the office, unavailable, incomplete) still lets the person add it "sem avaliação".
 */
export default function LinkScreen() {
  const released = useResearchRelease();
  const colors = useColors();
  if (released === null) return <ActivityIndicator accessibilityLabel="Abrindo…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} />;
  return released ? <LinkJudgment /> : <ResearchUnreleased />;
}

function LinkJudgment() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const onView = useOnView();
  const { julgado, busca } = useLocalSearchParams<{ julgado: string; busca?: string }>();
  const [judgment, setJudgment] = useState<Judgment | null>(null);
  const [cases, setCases] = useState<VaultCase[] | null>(null);
  const [caseId, setCaseId] = useState('');
  const [data, setData] = useState<CaseData | null>(null);
  const [draft, setDraft] = useState<ProfileDraft>(emptyDraft);
  const [reviewed, setReviewed] = useState(false);
  const [versionId, setVersionId] = useState('');
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [purpose, setPurpose] = useState<ResearchReferencePurpose>('foundation');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // Answers that arrive after the person chose another case or material are dropped.
  const selection = useRef(0);
  const linkKey = useRef<string | null>(null);
  const openCase = useRef('');

  useEffect(() => {
    Promise.all([getJudgment(julgado, busca), listCases()]).then(([found, list]) => {
      setJudgment(found);
      setVersionId(found.fullTextVersionId ?? found.ementaVersionId ?? '');
      setCases(list);
    }).catch(cause => setError(requestError(cause)));
  }, [julgado, busca]);

  function reset() {
    selection.current += 1;
    setAssessment(null); setReviewed(false); setError(''); setNotice(''); linkKey.current = null;
  }

  async function chooseCase(id: string) {
    if (id === caseId) return;
    reset();
    setCaseId(id); openCase.current = id;
    setData(null);
    const mine = selection.current;
    try {
      const [profile, files, references] = await Promise.all([getCaseProfile(id), listCaseFiles(id), listCaseReferences(id)]);
      if (mine !== selection.current) return;
      setData({ profile, documents: files.documents.filter(file => file.status === 'ready').map(file => ({ id: file.id, name: file.name })), references });
      setDraft(draftOf(profile));
    } catch (cause) {
      if (mine === selection.current) setError(requestError(cause));
    }
  }

  function edit(next: ProfileDraft) {
    selection.current += 1;
    setDraft(next); setReviewed(false); setAssessment(null); setNotice('');
  }

  async function saveProfile() {
    if (!data || busy) return;
    setBusy(true); setSavingProfile(true); setError(''); setNotice('');
    const mine = selection.current;
    try {
      if (data.profile && sameDraft(draft, draftOf(data.profile))) {
        setReviewed(true);
        setNotice('Perfil revisado. Peça a avaliação.');
        return;
      }
      const profile = await saveCaseProfile(caseId, profileChange(data.profile, draft));
      if (mine !== selection.current) return;
      setData(current => (current ? { ...current, profile } : current));
      setDraft(draftOf(profile)); setReviewed(true); setAssessment(null);
      setNotice('Perfil salvo. Revise o material e peça a avaliação.');
    } catch (cause) {
      if (mine === selection.current) setError(requestError(cause));
    } finally {
      setBusy(false);
      setSavingProfile(false);
    }
  }

  async function assess() {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    const mine = selection.current;
    try {
      const next = await assessMaterial(caseId, versionId);
      if (mine === selection.current) { setAssessment(next); linkKey.current = null; }
    } catch (cause) {
      if (mine === selection.current) setError(requestError(cause));
    } finally {
      setBusy(false);
    }
  }

  // A comparison waiting on the worker is read again while the screen is on view.
  const running = assessment && ['queued', 'running'].includes(assessment.status);
  useEffect(() => {
    if (!running || !assessment || !onView) return;
    const mine = selection.current;
    const timer = setInterval(() => {
      getAssessment(assessment.id).then(next => { if (mine === selection.current) setAssessment(next); }).catch(cause => setError(requestError(cause)));
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [running, assessment, onView]);

  async function link(bypassEvaluation: boolean) {
    if (!assessment || busy) return;
    setBusy(true); setError(''); setNotice('');
    linkKey.current ??= newResearchKey();
    // Keyed on the case, not on `selection`: editing the draft meanwhile does not undo a link the server made.
    const target = caseId;
    try {
      const reference = await addCaseReference(target, { materialVersionId: versionId, purpose, notes: notes.trim(), assessmentId: assessment.id, bypassEvaluation }, linkKey.current);
      if (target !== openCase.current) return;
      setData(current => (current ? { ...current, references: [reference, ...current.references.filter(item => item.id !== reference.id)] } : current));
      setNotice('Referência adicionada ao caso.');
    } catch (cause) {
      if (target === openCase.current) setError(requestError(cause));
    } finally {
      setBusy(false);
    }
  }

  const title = <Stack.Screen options={{ title: 'Adicionar ao caso' }} />;
  if (!judgment || !cases) {
    return <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
      {title}
      {error ? <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText> : <ActivityIndicator accessibilityLabel="Carregando…" color={colors.brand} />}
    </View>;
  }

  const profile = data?.profile ?? null;
  const linked = data?.references.find(item => item.materialVersionId === versionId);
  const canAssess = Boolean(caseId && versionId && reviewed && profile?.kind === 'complete');
  const restricted = profile?.kind === 'restricted';
  const materials = [
    ...(judgment.fullTextVersionId ? [{ value: judgment.fullTextVersionId, label: 'Inteiro teor' }] : []),
    ...(judgment.ementaVersionId ? [{ value: judgment.ementaVersionId, label: 'Ementa' }] : []),
  ];
  const muted = { color: colors.mutedForeground, fontSize: 14, lineHeight: 20 } as const;
  // The outcome of the last action, read where the person acted: under the case list, or under the last section once a case is open.
  const messages = <>
    {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, fontSize: 14 }}>{notice}</Text> : null}
  </>;
  const heading = (text: string) => <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 15, fontWeight: '600' }}>{text}</Text>;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.background }}>
      {title}
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: bottom + 32, gap: 16 }}>
        <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{judgment.title}</Text>
        {data ? null : messages}
        {heading('Caso')}
        {cases.length === 0 ? <Text style={muted}>Nenhum caso encontrado no Cofre.</Text> : (
          <View>
            {cases.map(item => {
              const chosen = item.id === caseId;
              return (
                <Pressable key={item.id} accessibilityRole="radio" accessibilityState={{ checked: chosen }} onPress={() => void chooseCase(item.id)}
                  style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: pressed ? colors.accent : 'transparent' })}>
                  <Text style={{ color: chosen ? colors.brandInk : colors.mutedForeground, fontSize: 18 }}>{chosen ? '◉' : '○'}</Text>
                  <Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 16, fontWeight: chosen ? '600' : '400' }}>{item.name}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {caseId && !data && !error ? <ActivityIndicator accessibilityLabel="Carregando o caso…" color={colors.brand} /> : null}
        {data ? <>
          <View style={{ gap: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 16 }}>
            {heading('Perfil para comparação')}
            <Text style={muted}>Revise os fatos deste caso antes de comparar com o julgado. Informações de outro processo não são fatos do cliente.</Text>
            {restricted ? <Text style={muted}>Parte do perfil está restrita. Os trechos ocultos serão preservados ao salvar. A comparação exige acesso ao perfil completo.</Text> : null}
            <TextField label="Questão jurídica" multiline value={draft.legalQuestion} maxLength={1500} editable={!withheld(profile, 'legalQuestion')} style={{ minHeight: 80, textAlignVertical: 'top', paddingTop: 12 }}
              onChangeText={legalQuestion => edit({ ...draft, legalQuestion })} />
            <TextField label="Objetivo do caso" multiline value={draft.objective} maxLength={1500} editable={!withheld(profile, 'objective')} style={{ minHeight: 80, textAlignVertical: 'top', paddingTop: 12 }}
              onChangeText={objective => edit({ ...draft, objective })} />
            <TextField label="Tese (opcional)" multiline value={draft.thesis} maxLength={1500} editable={!withheld(profile, 'thesis')} style={{ minHeight: 80, textAlignVertical: 'top', paddingTop: 12 }}
              onChangeText={thesis => edit({ ...draft, thesis })} />
            <FactRows values={draft.documentedFacts} documents={data.documents} onChange={documentedFacts => edit({ ...draft, documentedFacts })} />
            <TextRows title="Fatos alegados" values={draft.allegedFacts} onChange={allegedFacts => edit({ ...draft, allegedFacts })} />
            <TextRows title="Lacunas" values={draft.gaps} onChange={gaps => edit({ ...draft, gaps })} />
            <QuietButton label={savingProfile ? 'Salvando…' : 'Salvar e revisar perfil'} disabled={busy || (!restricted && (!draft.legalQuestion.trim() || !draft.objective.trim()))} onPress={() => void saveProfile()} />
          </View>
          <View style={{ gap: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 16 }}>
            {heading('Comparação com o julgado')}
            {materials.length > 1 ? <Choices label="Material" value={versionId} options={materials} onChange={next => { if (next !== versionId) { reset(); setVersionId(next); } }} /> : <Text style={muted}>Material: {materials[0]?.label}</Text>}
            {incompleteDraft(draft) ? <Text style={muted}>O perfil precisa de fatos documentados ou alegados para uma comparação factual.</Text> : null}
            {!reviewed ? <Text style={muted}>Salve e revise o perfil para avaliar este material.</Text> : null}
            <QuietButton label="Avaliar pertinência" disabled={!canAssess || busy} onPress={() => void assess()} />
            {assessment ? <AssessmentView assessment={assessment} hasThesis={profile?.kind === 'complete' && Boolean(profile.thesis)} /> : null}
          </View>
          <View style={{ gap: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 16 }}>
            {heading('Finalidade no caso')}
            <ChoiceField label="Usar como" value={purpose} options={purposes} onChange={next => setPurpose(next as ResearchReferencePurpose)} />
            <TextField label="Anotação do caso (opcional)" multiline value={notes} maxLength={NOTES_LENGTH} style={{ minHeight: 80, textAlignVertical: 'top', paddingTop: 12 }} onChangeText={setNotes} />
            {linked ? <>
              <Text style={muted}>Esta versão já está vinculada.</Text>
              <QuietButton label="Ver referências do caso" onPress={() => router.push({ pathname: '/casos/[id]', params: { id: caseId } })} />
            </> : <>
              {assessment?.status === 'evaluated' && assessment.current && reviewed
                ? <PrimaryButton label="Adicionar referência" busyLabel="Adicionando…" busy={busy} onPress={() => void link(false)} /> : null}
              {assessment && reviewed && assessmentAllowsBypass(assessment)
                ? <QuietButton label="Adicionar sem avaliação" disabled={busy} onPress={() => void link(true)} /> : null}
            </>}
          </View>
          {messages}
        </> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
