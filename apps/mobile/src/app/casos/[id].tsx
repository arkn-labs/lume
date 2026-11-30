import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { caseConversationRows, type CaseConversationRow } from '@k5/contracts/case-conversations';
import { caseEntries } from '@k5/contracts/case-entries';
import { asideTasks, officeToday, type CaseTask } from '@k5/contracts/case-task';
import type { CaseArtifact } from '@k5/contracts/documents/artifacts';
import type { VaultCase, VaultFile } from '@k5/contracts/vault-case';
import { CaseDeadlines } from '@/components/cases/case-deadlines';
import { CaseSection, ConversationRow, EntryCard, EntryRow, NoteRow, PersonRow, TabBody, TaskRow } from '@/components/cases/case-sections';
import { UnderlineTabs } from '@/components/page-header';
import { CardGrid, ViewToggle } from '@/components/cofre/drive-cards';
import { CaseHonorariosSection } from '@/components/honorarios/case-honorarios';
import { CaseReferencesSection } from '@/components/research/case-references';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { uploadCaseFile } from '@/lib/case-files';
import { listCaseDocuments } from '@/lib/documents';
import { casePersonRows, type CasePersonRow } from '@/lib/case-people';
import { casePeople, listCaseConversations, listCaseFiles, listCaseNotes, listCaseTasks, listCases, setCaseTaskDone, type CaseNote } from '@/lib/cases';
import { listConversations } from '@/lib/conversations';
import { pickFiles } from '@/lib/pick-file';
import { useColors } from '@/lib/theme';
import { useViewPreference } from '@/lib/view-preference';
import { AlertText } from '@/components/alert-text';

type Loaded = { vaultCase: VaultCase; tasks: CaseTask[]; files: VaultFile[]; total: number; documents: CaseArtifact[] | null; conversations: CaseConversationRow[] | null; notes: CaseNote[] | null; people: CasePersonRow[] | null };

type CaseTab = 'arquivos' | 'conversas' | 'notas';
/** The web's tabs of a case, in its order. */
const CASE_TABS: readonly { value: CaseTab; label: string }[] = [{ value: 'arquivos', label: 'Arquivos' }, { value: 'conversas', label: 'Conversas' }, { value: 'notas', label: 'Notas' }];

const failure = (cause: unknown, fallback: string) => (cause instanceof ApiRequestError ? cause.message : fallback);

/** A case as the web's page shows it: who and what it is, its deadlines and tasks, its files, its honorários and its references. */
export default function CaseScreen() {
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [tab, setTab] = useState<CaseTab>('arquivos');
  // The web's grid or list of Arquivos, kept on the phone under the web's name for it.
  const [fileView, setFileView] = useViewPreference('case-files', 'grid');

  const load = useCallback(async () => {
    setError('');
    try {
      // There is no route for one case, so the screen finds it in the list, as the web's board does.
      const [cases, tasks, files, documents, cited, live, notes, people] = await Promise.all([listCases(), listCaseTasks(id), listCaseFiles(id), listCaseDocuments(id).catch(() => null),
        // The person's own conversations about the case; when they cannot be read, the rest of the case still shows.
        listCaseConversations(id).catch(() => null), listConversations().catch(() => []),
        // Notas and Pessoas fail on their own too: each section then says it could not load.
        listCaseNotes(id).catch(() => null), casePeople(id).then(casePersonRows).catch(() => null)]);
      const vaultCase = cases.find(item => item.id === id);
      if (!vaultCase) return setError('Este caso não existe mais ou você perdeu o acesso.');
      setLoaded({ vaultCase, tasks, files: files.documents, total: files.total, documents, conversations: cited && caseConversationRows(cited, documents ?? [], live), notes, people });
    } catch (cause) {
      setError(failure(cause, 'Não foi possível abrir o caso.'));
    }
  }, [id]);
  // Read again on coming back from "Editar", so the new name and details show at once.
  useFocusEffect(useCallback(() => { void load(); setRevision(value => value + 1); }, [load]));

  async function refresh() {
    setRefreshing(true);
    setRevision(value => value + 1);
    await load();
    setRefreshing(false);
  }

  async function toggle(task: CaseTask) {
    setSaving(task.id);
    setError('');
    try {
      await setCaseTaskDone(id, task, task.status !== 'completed');
      const tasks = await listCaseTasks(id);
      setLoaded(current => (current ? { ...current, tasks } : current));
    } catch (cause) {
      setError(failure(cause, 'Não foi possível salvar a tarefa.'));
    } finally {
      setSaving(null);
    }
  }

  // Each picked file goes to the case root, as the web's upload; the list reloads once all are sent.
  async function sendFiles() {
    setError('');
    const picked = await pickFiles();
    if (typeof picked === 'string') return setError(picked);
    if (!picked.length) return;
    setSending(true);
    const failed: string[] = [];
    for (const file of picked) {
      try { await uploadCaseFile(id, file); } catch (cause) { failed.push(failure(cause, `Não foi possível enviar ${file.name}.`)); }
    }
    try {
      const files = await listCaseFiles(id);
      setLoaded(current => (current ? { ...current, files: files.documents, total: files.total } : current));
    } catch { /* The files went up; the next refresh shows them. */ }
    setSending(false);
    if (failed.length) setError(failed.join(' '));
  }

  const edit = (
    <Pressable accessibilityRole="button" accessibilityLabel="Editar caso" onPress={() => router.push({ pathname: '/caso-form', params: { id } })} hitSlop={8}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ color: colors.brandInk, fontSize: 16 }}>Editar</Text>
    </Pressable>
  );
  const title = <Stack.Screen options={{ title: loaded?.vaultCase.name ?? 'Caso', headerRight: loaded ? () => edit : undefined }} />;
  if (!loaded && !error) return <>{title}<ActivityIndicator accessibilityLabel="Abrindo o caso…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} /></>;
  if (!loaded) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        {title}
        <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
        <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
      </View>
    );
  }

  const { vaultCase, tasks, files, total, documents, conversations, notes, people } = loaded;
  const newTask = (dated: boolean) => router.push({ pathname: '/caso-tarefa', params: dated ? { caso: id, prazo: '1' } : { caso: id } });
  const today = officeToday();
  const entries = caseEntries(files, documents ?? []);
  const { deadlines, todo } = asideTasks(tasks);
  const taskRow = (task: CaseTask) => <TaskRow key={task.id} task={task} today={today} busy={saving === task.id} onToggle={item => void toggle(item)} />;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: colors.background }} contentContainerStyle={{ paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
      {title}
      <View style={{ paddingHorizontal: 16, paddingTop: 16, gap: 4 }}>
        {vaultCase.client.name ? <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{vaultCase.client.name}</Text> : null}
        {vaultCase.description ? <Text style={{ color: colors.mutedForeground, fontSize: 15, lineHeight: 21 }}>{vaultCase.description}</Text> : null}
        <View style={{ paddingTop: 12 }}>
          {/* A new conversation about this case, in the Lume tab: every message sends the case, as on the web. */}
          <PrimaryButton label="Perguntar ao Lume" busyLabel="Abrindo…" onPress={() => router.dismissTo({ pathname: '/', params: { caso: vaultCase.id, casoNome: vaultCase.name } })} />
        </View>
      </View>
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14, paddingHorizontal: 16, paddingTop: 12 }}>{error}</AlertText> : null}
      <CaseDeadlines deadlines={deadlines} today={today} saving={saving} onToggle={item => void toggle(item)} onAdd={() => newTask(true)} />
      {/* The web's bar over the tabs; here it holds the grid and list switch of Arquivos. */}
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, paddingTop: 16 }}>
        <ViewToggle view={fileView} onChange={setFileView} />
      </View>
      <View style={{ paddingHorizontal: 16 }}>
        <UnderlineTabs label="Seções do caso" value={tab} options={CASE_TABS} onChange={setTab} />
      </View>
      {tab === 'arquivos' ? (
        <>
          {/* The web's Arquivos: the case's files and its Lume documents in one list, newest first. When the Lume's documents
              cannot be read, the files still show, with a line that says so. */}
          <TabBody empty="Nenhum arquivo neste caso ainda.">
            {fileView === 'list' || !entries.length
              ? entries.map(entry => <EntryRow key={entry.key} entry={entry} caseId={id} />)
              : [<View key="grid" style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 }}><CardGrid rowGap={16}>{entries.map(entry => <EntryCard key={entry.key} entry={entry} caseId={id} />)}</CardGrid></View>]}
          </TabBody>
          {documents ? null : <AlertText style={{ color: colors.destructive, fontSize: 14, paddingHorizontal: 16, paddingTop: 4 }}>Não foi possível carregar os documentos do Lume.</AlertText>}
          {total > files.length ? <Text style={{ color: colors.mutedForeground, fontSize: 13, paddingHorizontal: 16, paddingTop: 8 }}>Mostrando os {files.length} arquivos mais recentes.</Text> : null}
          <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
            <PrimaryButton label="Enviar arquivo" busyLabel="Enviando…" busy={sending} onPress={() => void sendFiles()} />
          </View>
        </>
      ) : null}
      {/* The web's Conversas tab: only the person's own conversations, even on a shared case. */}
      {tab === 'conversas' ? (
        <TabBody empty={conversations ? 'As conversas que citarem este caso aparecem aqui.' : 'Não foi possível carregar as conversas.'}>
          {(conversations ?? []).map(item => <ConversationRow key={item.id} conversation={item} />)}
        </TabBody>
      ) : null}
      {/* The web's Notas tab; a note is written on the web and read here. */}
      {tab === 'notas' ? (
        <TabBody empty={notes ? 'Nenhuma nota neste caso ainda.' : 'Não foi possível carregar as notas.'}>
          {(notes ?? []).map(item => <NoteRow key={item.id} note={item} caseId={id} />)}
        </TabBody>
      ) : null}
      {/* The web's aside follows the tabs on a phone: Tarefas, then who works on the case and its honorários. */}
      <CaseSection title="Tarefas" empty={deadlines.length ? 'As tarefas com data estão em Prazos.' : 'Nenhuma tarefa neste caso ainda.'} add={{ label: 'Nova tarefa', onPress: () => newTask(false) }}>{todo.map(taskRow)}</CaseSection>
      <CaseSection title="Pessoas" empty={people ? 'Ninguém neste caso ainda.' : 'Não foi possível carregar as pessoas.'}
        add={{ label: 'Adicionar pessoa ao caso', onPress: () => router.push({ pathname: '/caso-pessoas', params: { caso: id, nome: vaultCase.name } }) }}>
        {(people ?? []).map(item => <PersonRow key={item.id} person={item} />)}
      </CaseSection>
      <CaseHonorariosSection caseId={id} revision={revision} />
      {/* The judgments pinned from Pesquisa, only where the module is released. */}
      <CaseReferencesSection caseId={id} revision={revision} />
    </ScrollView>
  );
}
