import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { driveTabs, type DriveTab } from '@k5/contracts/drive';
import { driveTabLabels } from '@k5/contracts/drive-labels';
import { CasesList } from '@/components/cofre/cases-list';
import { ViewToggle } from '@/components/cofre/drive-cards';
import { DriveList } from '@/components/cofre/drive-list';
import { NewButton } from '@/components/new-menu';
import { PageHeader } from '@/components/page-header';
import { useColors } from '@/lib/theme';
import { useViewPreference } from '@/lib/view-preference';

const tabOptions = driveTabs.map(tab => ({ value: tab, label: driveTabLabels[tab] }));

/**
 * The Cofre with the web's header and tabs: the Cofre itself (cases and folders, then files), Casos, what was shared
 * with the person and what changed last. "Procurar aqui" narrows the tab on view; the "+" opens a new case. The grid and
 * list switch beside the search is kept on the phone, as the web keeps it in the browser.
 */
export default function CofreTab() {
  const colors = useColors();
  const [tab, setTab] = useState<DriveTab>('meu-drive');
  const [query, setQuery] = useState('');
  const [view, setView] = useViewPreference('drive', 'grid');
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <PageHeader title="Cofre" create={<NewButton label="Novo caso" onPress={() => router.push('/caso-form')} />}
        search={{ name: `Procurar em ${driveTabLabels[tab]}`, value: query, onChange: setQuery }}
        aside={<ViewToggle view={view} onChange={setView} />}
        tabs={{ label: 'Seções do Cofre', value: tab, options: tabOptions, onChange: setTab }} />
      {/* Each tab keeps its own list, so the key starts a fresh one on a change of tab. */}
      {tab === 'casos' ? <CasesList query={query} view={view} /> : <DriveList key={tab} tab={tab} query={query} view={view} />}
    </View>
  );
}
