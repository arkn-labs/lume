import { NativeTabs } from 'expo-router/native-tabs';
import { AccessGate } from '@/components/access-gate';
import { useWorkspaceAccess } from '@/lib/workspace-access';

const TABS = [
  { name: 'index', label: 'Lume', sf: 'sparkles', md: 'auto_awesome' },
  { name: 'casos', label: 'Casos', sf: 'folder', md: 'folder' },
  { name: 'notificacoes', label: 'Notificações', sf: 'bell', md: 'notifications' },
  { name: 'perfil', label: 'Perfil', sf: 'person', md: 'person' },
] as const;

export default function TabsLayout() {
  const { access, check } = useWorkspaceAccess();
  if (access.state !== 'open') return <AccessGate access={access} onRetry={check} />;
  return (
    <NativeTabs>
      {TABS.map((tab) => (
        <NativeTabs.Trigger key={tab.name} name={tab.name}>
          <NativeTabs.Trigger.Label>{tab.label}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={tab.sf} md={tab.md} />
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
