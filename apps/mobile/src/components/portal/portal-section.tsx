import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import type { PortalManage } from '@k5/contracts/client-portal/contracts';
import type { PortalWork } from '@k5/contracts/client-portal/work-contracts';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { loadPortal } from '@/lib/portal';
import { useColors } from '@/lib/theme';
import { PortalAccess } from './portal-access';
import { PortalDocuments } from './portal-documents';
import { PortalTasks } from './portal-tasks';
import { PortalThread } from './portal-thread';
import { AlertText } from '@/components/alert-text';

/** The web's tabs of the portal, in its order. */
const tabs = [['acesso', 'Acesso'], ['documentos', 'Documentos'], ['mensagens', 'Mensagens'], ['pendencias', 'Pendências']] as const;
type Tab = typeof tabs[number][0];

/** "1 para assinar", "2 abertas", "1 nova": what waits in a tab, as the web counts it. */
function counts(work: PortalWork | null): Record<Tab, string | null> {
  const toSign = work?.signatures.filter(signature => signature.state === 'pending').length ?? 0;
  const open = work?.tasks.filter(task => task.state === 'open').length ?? 0;
  const unread = work?.messages.unread ?? 0;
  return { acesso: null, documentos: toSign ? `${toSign} para assinar` : null, mensagens: unread ? `${unread} ${unread === 1 ? 'nova' : 'novas'}` : null, pendencias: open ? `${open} ${open === 1 ? 'aberta' : 'abertas'}` : null };
}

/**
 * The client's portal, as the web's PortalManager on the client's page: the access, the documents, the conversation and the tasks.
 * `revision` from the screen reads it again on a pull to refresh.
 */
export function PortalSection({ clientId, clientName, initialEmail, revision }: { clientId: string; clientName: string; initialEmail: string; revision: number }) {
  const colors = useColors();
  const [tab, setTab] = useState<Tab>('acesso');
  const [data, setData] = useState<PortalManage | null>(null);
  const [work, setWork] = useState<PortalWork | null>(null);
  const [error, setError] = useState('');
  const [own, setOwn] = useState(0);
  const reload = useCallback(() => setOwn(value => value + 1), []);

  useEffect(() => {
    let live = true;
    loadPortal(clientId).then(next => { if (!live) return; setData(next.manage); setWork(next.work); setError(''); })
      .catch(cause => { if (live) setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar o portal.'); });
    return () => { live = false; };
  }, [clientId, revision, own]);

  const clearUnread = useCallback(() => setWork(current => (current && current.messages.unread ? { ...current, messages: { ...current.messages, unread: 0 } } : current)), []);
  const waiting = counts(work);

  return (
    <View style={{ gap: 12, paddingHorizontal: 16 }}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {tabs.map(([id, label]) => {
          const selected = tab === id;
          return (
            <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={waiting[id] ? `${label}, ${waiting[id]}` : label} onPress={() => setTab(id)} hitSlop={{ top: 2, bottom: 2 }}
              style={({ pressed }) => ({ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1,
                borderColor: selected ? colors.foreground : colors.border, backgroundColor: pressed ? colors.accent : 'transparent' })}>
              <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: selected ? '600' : '400' }}>{label}</Text>
              {waiting[id] ? <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{waiting[id]}</Text> : null}
              {id === 'mensagens' && work?.messages.unread ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand }} /> : null}
            </Pressable>
          );
        })}
      </View>
      {error ? (
        <View style={{ gap: 12 }}>
          <AlertText style={{ color: colors.destructive, fontSize: 15 }}>{error}</AlertText>
          <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={reload} />
        </View>
      ) : !data || !work ? <ActivityIndicator accessibilityLabel="Carregando o portal…" color={colors.brand} style={{ paddingVertical: 12 }} />
        : tab === 'acesso' ? <PortalAccess clientId={clientId} initialEmail={initialEmail} data={data} onData={next => { setData(next); reload(); }} />
        : tab === 'documentos' ? <PortalDocuments clientId={clientId} data={data} work={work} reload={reload} />
        : tab === 'pendencias' ? <PortalTasks clientId={clientId} tasks={work.tasks} reload={reload} />
        : <PortalThread clientId={clientId} clientName={clientName} onRead={clearUnread} />}
    </View>
  );
}
