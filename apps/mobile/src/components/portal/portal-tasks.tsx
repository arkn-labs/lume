import { useRef, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { Text } from '@/components/text';
import { portalTaskStateWords, type PortalTask } from '@k5/contracts/client-portal/work-contracts';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { openWithAnotherApp } from '@/lib/case-files';
import { civilDate } from '@/lib/dates';
import { createPortalTask, downloadPortalFile, movePortalTask, newPortalKey } from '@/lib/portal';
import { useColors } from '@/lib/theme';
import { ActionResult, dateTime, dayLabel, QuietButton, useAction } from './portal-kit';

/** The task's files carry no type; the extension names the common ones, so the phone offers a fitting app. */
const types: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', heic: 'image/heic', txt: 'text/plain' };
const mimeOf = (name: string) => types[name.split('.').pop()?.toLowerCase() ?? ''] ?? '*/*';

const statusOf = (task: PortalTask) => (task.state === 'open' && task.overdue ? 'Atrasada'
  : task.state === 'done' && task.doneAt ? `${portalTaskStateWords.done} em ${dateTime(task.doneAt)}` : portalTaskStateWords[task.state]);

/** The task's one action, by its state, as the web's buttons under each row. */
const moves = { open: ['cancel-task', 'Cancelar pendência', 'Pendência cancelada.'], done: ['reopen-task', 'Reabrir', 'Pendência reaberta.'], cancelled: ['reopen-task', 'Pedir de novo', 'Pendência reaberta.'] } as const;

function TaskRow({ task, busy, onMove, onFile }: { task: PortalTask; busy: boolean; onMove: () => void; onFile: (file: PortalTask['files'][number]) => void }) {
  const colors = useColors();
  const urgent = task.state === 'open' && task.overdue;
  const detail = task.description ?? (task.wantsFile ? 'Pede um arquivo anexado' : null);
  return (
    <View style={{ gap: 4, paddingVertical: 10 }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'baseline' }}>
        <Text style={{ flex: 1, color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{task.title}</Text>
        {task.dueOn ? <Text style={{ color: urgent ? colors.destructive : colors.mutedForeground, fontSize: 14 }}>{dayLabel(task.dueOn)}</Text> : null}
      </View>
      {detail ? <Text style={{ color: colors.mutedForeground, fontSize: 15, lineHeight: 21 }}>{detail}</Text> : null}
      <Text style={{ color: urgent ? colors.destructive : colors.mutedForeground, fontSize: 14 }}>{statusOf(task)}</Text>
      {task.files.map(file => (
        <Pressable key={file.id} accessibilityRole="link" accessibilityLabel={`Abrir ${file.name}`} onPress={() => onFile(file)} hitSlop={6} style={{ minHeight: 40, justifyContent: 'center', alignSelf: 'flex-start' }}>
          <Text style={{ color: colors.brandInk, fontSize: 15, textDecorationLine: 'underline' }}>{file.name}</Text>
        </Pressable>
      ))}
      <QuietButton bare label={moves[task.state][1]} disabled={busy} onPress={onMove} />
    </View>
  );
}

/** Tasks ("pendências") the lawyer asks of the client, as the web's TasksPanel: a form, then each task with its state and the files attached. */
export function PortalTasks({ clientId, tasks, reload }: { clientId: string; tasks: PortalTask[]; reload: () => void }) {
  const colors = useColors();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [due, setDue] = useState('');
  const [wantsFile, setWantsFile] = useState(false);
  const attempt = useRef(newPortalKey());
  const create = useAction();
  const change = useAction();

  const submit = () => void create.run(async () => {
    const dueOn = due.trim() ? civilDate(due) : null;
    if (due.trim() && !dueOn) throw new ApiRequestError(400, 'Informe o prazo como dd/mm/aaaa.');
    await createPortalTask(clientId, { title: title.trim(), description: description.trim(), dueOn, wantsFile }, attempt.current);
    setTitle(''); setDescription(''); setDue(''); setWantsFile(false);
    attempt.current = newPortalKey();
    reload();
    return 'Pendência enviada ao cliente.';
  });
  const move = (task: PortalTask) => {
    const [operation, , done] = moves[task.state];
    void change.run(async () => { await movePortalTask(operation, clientId, task); reload(); return done; });
  };
  const open = (file: PortalTask['files'][number]) => void change.run(async () => { await openWithAnotherApp(await downloadPortalFile(file), mimeOf(file.name)); });
  const separator = <View style={{ height: 1, backgroundColor: colors.border }} />;

  return (
    <View style={{ gap: 24 }}>
      <View style={{ gap: 12 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 16, fontWeight: '600' }}>Pedir uma providência ao cliente</Text>
        <TextField label="O que o cliente precisa fazer" value={title} onChangeText={setTitle} editable={!create.pending} maxLength={160} placeholder="Ex.: enviar RG e comprovante de endereço" />
        <TextField label="Detalhes (opcional)" value={description} onChangeText={setDescription} editable={!create.pending} maxLength={2000} multiline
          style={{ minHeight: 72, paddingTop: 12, textAlignVertical: 'top' }} />
        <TextField label="Prazo (opcional)" value={due} onChangeText={setDue} editable={!create.pending} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" maxLength={10} />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
          <Text style={{ color: colors.foreground, fontSize: 16 }}>Pedir um arquivo anexado</Text>
          <Switch accessibilityLabel="Pedir um arquivo anexado" value={wantsFile} onValueChange={setWantsFile} disabled={create.pending} />
        </View>
        <PrimaryButton label="Enviar pendência" busyLabel="Enviando…" busy={create.pending} disabled={!title.trim()} onPress={submit} />
        <ActionResult error={create.error} notice={create.notice} />
      </View>
      <View>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 16, fontWeight: '600' }}>Pendências</Text>
        {tasks.length ? tasks.map((task, index) => (
          <View key={task.id}>{index ? separator : null}<TaskRow task={task} busy={change.pending} onMove={() => move(task)} onFile={open} /></View>
        )) : <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingVertical: 8 }}>Nenhuma pendência pedida a este cliente.</Text>}
        <ActionResult error={change.error} notice={change.notice} />
      </View>
    </View>
  );
}
