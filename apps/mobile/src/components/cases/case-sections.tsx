import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { documentMeta } from '@k5/contracts/case-labels';
import { deadlinePhrase, isUrgent, type CaseTask } from '@k5/contracts/case-task';
import type { CaseArtifact } from '@k5/contracts/documents/artifacts';
import type { VaultFile } from '@k5/contracts/vault-case';
import { useColors } from '@/lib/theme';

/** A titled part of the case screen, with the line shown when it has nothing. */
export function CaseSection({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  const colors = useColors();
  return (
    <View style={{ gap: 4 }}>
      <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13, fontWeight: '600', paddingHorizontal: 16, paddingTop: 16 }}>{title}</Text>
      {children.length ? children : <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingHorizontal: 16, paddingVertical: 8 }}>{empty}</Text>}
    </View>
  );
}

type TaskProps = { task: CaseTask; today: string; busy: boolean; onToggle: (task: CaseTask) => void };

/** A task with the web's checkbox: done ones are struck through, and a deadline says how near it is. */
export function TaskRow({ task, today, busy, onToggle }: TaskProps) {
  const colors = useColors();
  const done = task.status === 'completed';
  const urgent = task.dueOn ? isUrgent(task.dueOn, today) : false;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done, disabled: busy }}
      accessibilityLabel={[task.title, task.dueOn ? deadlinePhrase(task.dueOn, today) : null].filter(Boolean).join(', ')}
      disabled={busy}
      onPress={() => onToggle(task)}
      style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, opacity: busy ? 0.5 : 1, backgroundColor: pressed ? colors.accent : 'transparent' })}
    >
      <Text style={{ color: done ? colors.brandInk : colors.mutedForeground, fontSize: 20 }}>{done ? '☑' : '☐'}</Text>
      <Text numberOfLines={2} style={{ flex: 1, color: done ? colors.mutedForeground : colors.foreground, fontSize: 16, textDecorationLine: done ? 'line-through' : 'none' }}>{task.title}</Text>
      {task.dueOn ? <Text style={{ color: urgent ? colors.brandInk : colors.mutedForeground, fontSize: 13 }}>{deadlinePhrase(task.dueOn, today)}</Text> : null}
    </Pressable>
  );
}

/** A file of the case: its name, then what it is and its size, or how its processing goes. A ready one opens on a tap. */
export function FileRow({ file }: { file: VaultFile }) {
  const colors = useColors();
  const failed = file.status === 'failed';
  const ready = file.status === 'ready';
  return (
    <Pressable
      accessibilityRole={ready ? 'button' : undefined}
      accessibilityLabel={`${file.name}, ${documentMeta(file)}`}
      disabled={!ready}
      onPress={() => router.push({ pathname: '/arquivo/[id]', params: { id: file.id, name: file.name, mimeType: file.mimeType } })}
      style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 2, backgroundColor: pressed ? colors.accent : 'transparent' })}
    >
      <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16 }}>{file.name}</Text>
      <Text style={{ color: failed ? colors.destructive : colors.mutedForeground, fontSize: 13 }}>{documentMeta(file)}</Text>
    </Pressable>
  );
}

const copyLabels: Record<CaseArtifact['place'], string | null> = { private: null, vault: 'Cópia no Cofre', 'case-page': 'Publicado no caso' };

/**
 * A Lume document of the case: its title, then what it is and when it last changed. The person's private original
 * opens in the reader and the copy published to the case in its own, to read; a copy saved in the Cofre opens on the web.
 */
export function DocumentRow({ document, caseId }: { document: CaseArtifact; caseId: string }) {
  const colors = useColors();
  const copy = copyLabels[document.place];
  const webOnly = document.place === 'vault';
  const meta = [copy ?? `Versão ${document.version}`, new Date(document.updatedAt).toLocaleDateString('pt-BR'), webOnly ? 'abre na web' : null].filter(Boolean).join(' · ');
  const open = () => (document.place === 'case-page'
    ? router.push({ pathname: '/pagina/[id]', params: { id: document.id, caso: caseId } })
    : router.push({ pathname: '/documento/[id]', params: { id: document.id } }));
  return (
    <Pressable
      accessibilityRole={webOnly ? undefined : 'button'}
      accessibilityLabel={`${document.title}, ${meta}`}
      disabled={webOnly}
      onPress={open}
      style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 2, backgroundColor: pressed ? colors.accent : 'transparent' })}
    >
      <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16 }}>{document.title}</Text>
      <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{meta}</Text>
    </Pressable>
  );
}
