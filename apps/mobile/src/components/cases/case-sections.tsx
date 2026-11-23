import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { caseConversationNote, type CaseConversationRow } from '@k5/contracts/case-conversations';
import { artifactPlace, type CaseEntry } from '@k5/contracts/case-entries';
import { dayMonth, documentMeta, isImage } from '@k5/contracts/case-labels';
import { deadlinePhrase, isUrgent, type CaseTask } from '@k5/contracts/case-task';
import type { VaultFile } from '@k5/contracts/vault-case';
import { FileCard } from '@/components/cofre/drive-cards';
import { Icon } from '@/components/icon';
import { PersonAvatar } from '@/components/person-avatar';
import type { CasePersonRow } from '@/lib/case-people';
import type { CaseNote } from '@/lib/cases';
import { fileKind } from '@/lib/file-kind';
import { useColors } from '@/lib/theme';

/**
 * A titled part of the case screen, with the line shown when it has nothing; `add` is the web's "+" beside the title and
 * `tools` sit at the title's end (the grid and list switch of Arquivos).
 */
export function CaseSection({ title, empty, add, tools, children }: { title: string; empty: string; add?: { label: string; onPress: () => void }; tools?: ReactNode; children: ReactNode[] }) {
  const colors = useColors();
  const raised = Boolean(add || tools);
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingLeft: 16, paddingRight: tools ? 16 : 8, paddingTop: raised ? 4 : 16 }}>
        <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13, fontWeight: '600', paddingBottom: raised ? 8 : 0 }}>{title}</Text>
        {tools}
        {add ? (
          <Pressable accessibilityRole="button" accessibilityLabel={add.label} onPress={add.onPress}
            style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.accent : 'transparent' })}>
            <Icon name={{ ios: 'plus', android: 'add' }} color={colors.mutedForeground} size={18} />
          </Pressable>
        ) : null}
      </View>
      {children.length ? children : <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingHorizontal: 16, paddingVertical: 8 }}>{empty}</Text>}
    </View>
  );
}

/** The body of one of the case's tabs: its rows, or the line shown when it has nothing. */
export function TabBody({ empty, children }: { empty: string; children: ReactNode[] }) {
  const colors = useColors();
  return (
    <View style={{ paddingTop: 8 }}>
      {children.length ? children : <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingHorizontal: 16, paddingVertical: 8 }}>{empty}</Text>}
    </View>
  );
}

type TaskProps ={ task: CaseTask; today: string; busy: boolean; onToggle: (task: CaseTask) => void };

/** A task with the web's checkbox: done ones are struck through, and a deadline says how near it is, in red once it went by. */
export function TaskRow({ task, today, busy, onToggle }: TaskProps) {
  const colors = useColors();
  const done = task.status === 'completed';
  const urgent = task.dueOn ? isUrgent(task.dueOn, today) : false;
  const late = !done && Boolean(task.dueOn) && task.dueOn! < today;
  const phrase = task.dueOn ? deadlinePhrase(task.dueOn, today) : null;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done, disabled: busy }}
      accessibilityLabel={[task.title, phrase].filter(Boolean).join(', ')}
      disabled={busy}
      onPress={() => onToggle(task)}
      style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, opacity: busy ? 0.5 : 1, backgroundColor: pressed ? colors.accent : 'transparent' })}
    >
      <Text style={{ color: done ? colors.brandInk : colors.mutedForeground, fontSize: 20 }}>{done ? '☑' : '☐'}</Text>
      <Text numberOfLines={2} style={{ flex: 1, color: done ? colors.mutedForeground : colors.foreground, fontSize: 16, textDecorationLine: done ? 'line-through' : 'none' }}>{task.title}</Text>
      {phrase ? <Text style={{ color: late ? colors.destructive : urgent ? colors.brandInk : colors.mutedForeground, fontSize: 13 }}>{phrase.charAt(0).toUpperCase() + phrase.slice(1)}</Text> : null}
    </Pressable>
  );
}

/** A row of the case's Arquivos as the web draws it: an icon, the name, what it is, and the date on the right. */
function EntryLine({ icon, title, detail, at, alert, label, onPress }: { icon: IconName; title: string; detail: string; at: string; alert: boolean; label: string; onPress?: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={label} disabled={!onPress} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <Icon name={icon} color={colors.mutedForeground} size={22} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16 }}>{title}</Text>
        <Text numberOfLines={1} style={{ color: alert ? colors.destructive : colors.mutedForeground, fontSize: 13 }}>{detail}</Text>
      </View>
      <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{dayMonth(at)}</Text>
    </Pressable>
  );
}

type IconName = Parameters<typeof Icon>[0]['name'];
const fileIcon: IconName = { ios: 'doc', android: 'insert_drive_file' };
const imageIcon: IconName = { ios: 'photo', android: 'image' };
const lumeIcon: IconName = { ios: 'doc.text', android: 'description' };

/**
 * One entry of the case's single list of files, as the web's Arquivos tab: a Cofre file opens in the reader once it
 * is ready; a Lume document opens in its own reader, the person's private one in the documents' and the copy published
 * to the case in the case's. A copy saved in the Cofre opens only on the web.
 */
export function EntryRow({ entry, caseId }: { entry: CaseEntry<VaultFile>; caseId: string }) {
  if (entry.kind === 'file') {
    const file = entry.document;
    const detail = documentMeta(file);
    const open = () => router.push({ pathname: '/arquivo/[id]', params: { id: file.id, name: file.name, mimeType: file.mimeType } });
    return <EntryLine icon={isImage(file) ? imageIcon : fileIcon} title={file.name} detail={detail} at={entry.at} alert={file.status === 'failed'}
      label={`${file.name}, ${detail}, ${dayMonth(entry.at)}`} onPress={file.status === 'ready' ? open : undefined} />;
  }
  const document = entry.artifact;
  const webOnly = document.place === 'vault';
  const detail = ['Documento', artifactPlace(document), webOnly ? 'abre na web' : null].filter(Boolean).join(' · ');
  const open = () => (document.place === 'case-page'
    ? router.push({ pathname: '/pagina/[id]', params: { id: document.id, caso: caseId } })
    : router.push({ pathname: '/documento/[id]', params: { id: document.id } }));
  return <EntryLine icon={lumeIcon} title={document.title} detail={detail} at={entry.at} alert={false}
    label={`${document.title}, ${detail}, ${dayMonth(entry.at)}`} onPress={webOnly ? undefined : open} />;
}

/** The same entry as the web's card in the grid of Arquivos: the thumbnail, the name, and its size or where it is read. */
export function EntryCard({ entry, caseId }: { entry: CaseEntry<VaultFile>; caseId: string }) {
  if (entry.kind === 'file') {
    const file = entry.document;
    const detail = documentMeta(file);
    const open = () => router.push({ pathname: '/arquivo/[id]', params: { id: file.id, name: file.name, mimeType: file.mimeType } });
    return <FileCard kind={fileKind(file.name, file.mimeType)} title={file.name} detail={detail} tone={file.status === 'failed' ? 'danger' : 'muted'}
      label={`${file.name}, ${detail}, ${dayMonth(entry.at)}`} onPress={file.status === 'ready' ? open : undefined} />;
  }
  const document = entry.artifact;
  const webOnly = document.place === 'vault';
  const place = artifactPlace(document);
  const detail = [place, webOnly ? 'abre na web' : null].filter(Boolean).join(' · ');
  const open = () => (document.place === 'case-page'
    ? router.push({ pathname: '/pagina/[id]', params: { id: document.id, caso: caseId } })
    : router.push({ pathname: '/documento/[id]', params: { id: document.id } }));
  return <FileCard kind="lume" title={document.title} detail={detail} tone={place === 'Liberado no caso' ? 'success' : 'muted'}
    label={`${document.title}, Documento, ${detail}, ${dayMonth(entry.at)}`} onPress={webOnly ? undefined : open} />;
}

/** A conversation of the case, as the web's Conversas tab: its title, what ties it to the case, and when it last moved. It opens in the Lume. */
export function ConversationRow({ conversation }: { conversation: CaseConversationRow }) {
  const colors = useColors();
  const title = conversation.title || 'Nova conversa';
  const note = caseConversationNote(conversation.documents);
  const day = new Date(conversation.at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${note}, ${day}`}
      onPress={() => router.dismissTo({ pathname: '/', params: { conversa: conversation.id, titulo: title } })}
      style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: pressed ? colors.accent : 'transparent' })}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16 }}>{title}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{note}</Text>
      </View>
      <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{day}</Text>
    </Pressable>
  );
}

/** A shared note of the case; a tap opens it in the reader of published documents. */
export function NoteRow({ note, caseId }: { note: CaseNote; caseId: string }) {
  const colors = useColors();
  const day = new Date(note.updatedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${note.title}, nota, ${day}`}
      onPress={() => router.push({ pathname: '/pagina/[id]', params: { id: note.id, caso: caseId } })}
      style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: pressed ? colors.accent : 'transparent' })}
    >
      <Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 16 }}>{note.title}</Text>
      <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{day}</Text>
    </Pressable>
  );
}

/** Someone who works on the case, with the web's role under the name. */
export function PersonRow({ person }: { person: CasePersonRow }) {
  const colors = useColors();
  return (
    <View accessible accessibilityLabel={`${person.name}, ${person.role}`} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 6 }}>
      <PersonAvatar name={person.name} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16 }}>{person.name}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{person.role}</Text>
      </View>
    </View>
  );
}
